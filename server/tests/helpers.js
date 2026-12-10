// 출처: 과제 2 tests/helpers.js (임시 DB 파일, 포트 0 서버, request 헬퍼, snapshot 비교, t.after 정리)
// 변경: 회원가입으로 계정 준비(role 없음), 다섯 테이블 snapshot, 신청 행 직접 삽입(신청 API는 2단계),
//       fetch가 막는 포트를 받으면 서버를 다시 띄움(12/10)
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';

export const PASSWORD = 'Password!123';
export const inMs = (ms) => new Date(Date.now() + ms).toISOString();
export const HOUR = 3600 * 1000;
export const DAY = 24 * HOUR;

export const validRecruitment = (over = {}) => ({
  title: '알파 테스터 모집', gameName: '던전 런너', genre: '로그라이크',
  description: '첫 3층까지 플레이해 주세요.', capacity: 2, applyDeadline: inMs(7 * DAY), ...over,
});

// Node의 fetch는 보안상 일부 포트로는 요청을 보내지 않고 ‘bad port’로 실패한다 (Fetch 표준의 차단 포트 중 1024 이상).
// Windows의 임시 포트 범위가 1024부터인 PC에서는 listen(0)이 이 포트를 줄 수 있어, 그때는 서버를 닫고 다시 띄운다.
export const FETCH_BLOCKED_PORTS = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080,
]);

export async function listenOnFetchablePort(app, attempts = 20) {
  for (let i = 0; i < attempts; i += 1) {
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    if (!FETCH_BLOCKED_PORTS.has(server.address().port)) return server;
    await new Promise((resolve) => server.close(resolve));
  }
  throw new Error(`fetch로 접근할 수 있는 포트를 ${attempts}번 안에 받지 못했습니다.`);
}

export async function fixture(t, { accounts = ['a', 'b', 'c'] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'termproject-test-'));
  const path = join(dir, 'test.sqlite');
  const secret = randomBytes(48).toString('hex');
  const db = openDb(path);
  const server = await listenOnFetchablePort(createApp({ db, secret, clientDir: join(dir, 'no-client') }));
  const base = `http://127.0.0.1:${server.address().port}`;
  let closed = false;
  async function stop() {
    if (closed) return;
    closed = true;
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });

  async function request(path, { token, method = 'GET', body, rawBody } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined || rawBody !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(base + path, { method, headers, body: rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined) });
    const text = await r.text();
    return { status: r.status, data: text ? JSON.parse(text) : null, location: r.headers.get('location') };
  }

  const users = {};
  for (const name of accounts) {
    const r = await request('/api/auth/signup', { method: 'POST', body: { email: `${name}@test.test`, nickname: name.toUpperCase(), password: PASSWORD } });
    users[name] = { id: r.data.user.id, token: r.data.accessToken };
  }

  const tables = ['users', 'recruitments', 'applications', 'feedbacks', 'status_history'];
  return {
    db, path, base, secret, stop, request, users,
    snapshot: () => Object.fromEntries(tables.map((name) => [name, db.prepare(`SELECT * FROM ${name} ORDER BY id`).all()])),
    async create(name = 'a', over = {}) {
      const r = await request('/api/recruitments', { token: users[name].token, method: 'POST', body: validRecruitment(over) });
      if (r.status !== 201) throw new Error(`모집글 생성 실패: ${JSON.stringify(r.data)}`);
      return r.data;
    },
    // 신청 API는 2단계에서 만든다. 1단계 테스트는 신청 행을 DB에 직접 넣는다.
    addApplication(recruitmentId, name, status = 'PENDING') {
      const reason = status === 'REJECTED' ? '테스트 거절' : null;
      const r = db.prepare('INSERT INTO applications (recruitment_id, user_id, status, reject_reason) VALUES (?, ?, ?, ?)')
        .run(recruitmentId, users[name].id, status, reason);
      return Number(r.lastInsertRowid);
    },
  };
}
