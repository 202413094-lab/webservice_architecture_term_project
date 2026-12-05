// 출처: 과제 2 src/app.js (createApp 구조, emptyBody, Cache-Control, 오류 응답 형식), 과제 1 app.js (201 + Location, 204 삭제)
// 변경: 회원가입·모집글·참가 신청·피드백 라우트 새로 작성, Vue 빌드 결과를 같은 서버에서 제공 (가정 A1)
import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAuth } from './auth.js';
import { createRecruitmentRepository } from './recruitment-repository.js';
import { createRecruitmentService } from './recruitment-service.js';
import { createApplicationRepository } from './application-repository.js';
import { createApplicationService } from './application-service.js';
import { createFeedbackRepository } from './feedback-repository.js';
import { createFeedbackService } from './feedback-service.js';
import { AppError, badInput, missing } from './errors.js';
import { positiveId } from './validate.js';

const defaultClientDir = fileURLToPath(new URL('../../client/dist', import.meta.url));

function emptyBody(req) {
  const b = req.body;
  if (b !== undefined && (!b || Array.isArray(b) || typeof b !== 'object' || Object.keys(b).length)) {
    throw badInput('이 요청은 본문을 받지 않습니다.');
  }
}

// 실습 2의 방어적 파싱: 숫자가 아니거나 0 이하면 기본값
const queryInt = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export function createApp({ db, secret, clientDir = defaultClientDir, now }) {
  const app = express();
  const auth = createAuth(db, secret);
  const clock = now ? { now } : undefined;
  const recruitmentRepo = createRecruitmentRepository(db);
  const recruitments = createRecruitmentService(db, recruitmentRepo, clock);
  const applicationRepo = createApplicationRepository(db);
  const applications = createApplicationService(db, applicationRepo, recruitmentRepo, clock);
  const feedbacks = createFeedbackService(db, createFeedbackRepository(db), applicationRepo, recruitmentRepo, clock);
  const requireLogin = auth.middleware;

  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

  app.post('/api/auth/signup', (req, res) => res.status(201).json(auth.signup(req.body)));
  app.post('/api/auth/login', (req, res) => res.json(auth.login(req.body)));
  app.get('/api/me', requireLogin, (req, res) => res.json(req.user));

  app.get('/api/recruitments', (req, res) => {
    const { search, sort, available } = req.query;
    res.json(recruitments.list({
      page: queryInt(req.query.page, 1),
      limit: queryInt(req.query.limit, 10),
      search: typeof search === 'string' ? search : '',
      sort: typeof sort === 'string' ? sort : 'latest',
      available: available === 'true' || available === '1',
    }));
  });
  // 내 활동 (4단계, 9장 #16): 내가 올린 모집글, 내 신청(2단계), 내 피드백
  app.get('/api/me/recruitments', requireLogin, (req, res) => res.json(recruitments.listMine(req.user)));
  app.get('/api/me/feedbacks', requireLogin, (req, res) => res.json(feedbacks.listMine(req.user)));
  app.get('/api/recruitments/:id', (req, res) => res.json(recruitments.get(positiveId(req.params.id))));
  app.post('/api/recruitments', requireLogin, (req, res) => {
    const r = recruitments.create(req.user, req.body);
    res.status(201).location(`/api/recruitments/${r.id}`).json(r);
  });
  app.put('/api/recruitments/:id', requireLogin, (req, res) => {
    res.json(recruitments.update(req.user, positiveId(req.params.id), req.body));
  });
  app.post('/api/recruitments/:id/close', requireLogin, (req, res) => {
    const id = positiveId(req.params.id);
    emptyBody(req);
    res.json(recruitments.close(req.user, id));
  });
  app.delete('/api/recruitments/:id', requireLogin, (req, res) => {
    recruitments.remove(req.user, positiveId(req.params.id));
    res.status(204).end();
  });

  // 참가 신청 (2단계)
  app.post('/api/recruitments/:id/applications', requireLogin, (req, res) => {
    const id = positiveId(req.params.id);
    emptyBody(req);
    const { application, reapplied } = applications.apply(req.user, id);
    res.status(reapplied ? 200 : 201).location(`/api/applications/${application.id}`).json(application);
  });
  app.get('/api/recruitments/:id/applications', requireLogin, (req, res) => {
    res.json(applications.listForRecruitment(req.user, positiveId(req.params.id)));
  });
  app.get('/api/recruitments/:id/my-application', requireLogin, (req, res) => {
    res.json(applications.mine(req.user, positiveId(req.params.id)));
  });
  app.get('/api/me/applications', requireLogin, (req, res) => res.json(applications.listMine(req.user)));
  for (const action of ['approve', 'cancel']) {
    app.post(`/api/applications/:id/${action}`, requireLogin, (req, res) => {
      const id = positiveId(req.params.id);
      emptyBody(req);
      res.json(applications[action](req.user, id));
    });
  }
  app.post('/api/applications/:id/reject', requireLogin, (req, res) => {
    res.json(applications.reject(req.user, positiveId(req.params.id), req.body));
  });
  app.get('/api/applications/:id/history', requireLogin, (req, res) => {
    res.json(applications.history(req.user, positiveId(req.params.id)));
  });

  // 피드백 (3단계)
  app.post('/api/recruitments/:id/feedbacks', requireLogin, (req, res) => {
    const f = feedbacks.submit(req.user, positiveId(req.params.id), req.body);
    res.status(201).location(`/api/feedbacks/${f.id}`).json(f);
  });
  app.get('/api/recruitments/:id/feedbacks', requireLogin, (req, res) => {
    res.json(feedbacks.list(req.user, positiveId(req.params.id)));
  });
  app.get('/api/feedbacks/:id', requireLogin, (req, res) => res.json(feedbacks.get(req.user, positiveId(req.params.id))));
  app.put('/api/feedbacks/:id', requireLogin, (req, res) => {
    res.json(feedbacks.edit(req.user, positiveId(req.params.id), req.body));
  });
  app.delete('/api/feedbacks/:id', requireLogin, (req, res) => {
    feedbacks.remove(req.user, positiveId(req.params.id));
    res.status(204).end();
  });
  app.post('/api/feedbacks/:id/status', requireLogin, (req, res) => {
    res.json(feedbacks.changeStatus(req.user, positiveId(req.params.id), req.body));
  });
  app.put('/api/feedbacks/:id/memo', requireLogin, (req, res) => {
    res.json(feedbacks.setMemo(req.user, positiveId(req.params.id), req.body));
  });
  app.get('/api/feedbacks/:id/history', requireLogin, (req, res) => {
    res.json(feedbacks.history(req.user, positiveId(req.params.id)));
  });

  app.use('/api', (_req, _res, next) => next(missing('API')));

  // 화면: client/dist가 있으면 같은 서버에서 제공하고, 새로고침해도 Vue 라우터가 처리하도록 index.html로 돌려준다
  if (existsSync(clientDir)) {
    app.use(express.static(clientDir));
    app.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: clientDir }));
  }

  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') err = badInput('JSON 형식을 확인하세요.');
    const status = err instanceof AppError ? err.status : 500;
    if (status === 401) res.set('WWW-Authenticate', 'Bearer');
    if (status === 500) console.error(err);
    res.status(status).json({
      code: status === 500 ? 'INTERNAL_ERROR' : err.code,
      message: status === 500 ? '서버에서 처리하지 못했습니다. 잠시 후 다시 시도하세요.' : err.message,
    });
  });
  return app;
}
