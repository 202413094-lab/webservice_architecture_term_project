// 모집글 업무 규칙. 새로 작성 (과제 1의 작성자 검사 assertOwner 개념만 가져옴)
// 검사 순서(계획서 8장): 인증(미들웨어) → 대상 존재 → 권한 → 입력 → 상태·조건 → 저장
import { badInput, conflict, forbidden, missing } from './errors.js';
import { inTransaction, nowIso } from './db.js';
import { readFields, text, integer, dateTime } from './validate.js';
import { SORT_KEYS } from './recruitment-repository.js';

export const CLOSE_REJECT_REASON = '모집 종료';

const recruitmentRules = {
  title: text('제목', 100),
  gameName: text('게임명', 100),
  genre: text('장르', 30),
  description: text('테스트 설명', 5000),
  capacity: integer('정원', 1, 1000),
  applyDeadline: dateTime('신청 마감 일시'),
};

export function createRecruitmentService(db, repo, { now = nowIso } = {}) {
  function load(id, at) {
    const r = repo.get(id, at);
    if (!r) throw missing('모집글');
    return r;
  }
  function assertAuthor(actor, r) {
    if (r.authorId !== actor.id) throw forbidden('모집글 작성자만 할 수 있습니다.');
  }
  function assertOpen(r) {
    if (r.status !== 'OPEN') throw conflict('RECRUITMENT_CLOSED', '종료된 모집글은 바꿀 수 없습니다.');
  }

  return {
    // 검색(제목+게임명)·정렬(최신순, 마감 임박순)·‘신청 가능한 글만’ 필터·페이지 (9장 #15, 가정 A11)
    list({ page = 1, limit = 10, search = '', sort = 'latest', available = false } = {}) {
      const at = now();
      const size = Math.min(Math.max(1, limit), 50);
      const term = typeof search === 'string' ? search.trim() : '';
      if ([...term].length > 100) throw badInput('검색어는 100자 이하여야 합니다.');
      const filter = { search: term, sort: SORT_KEYS.includes(sort) ? sort : 'latest', available: Boolean(available) };
      const totalCount = repo.count(filter, at);
      const totalPages = Math.max(1, Math.ceil(totalCount / size));
      const safePage = Math.min(Math.max(1, page), totalPages); // 실습 2: 범위를 넘은 page는 마지막 페이지로
      const items = repo.page(filter, size, (safePage - 1) * size, at);
      return {
        items,
        meta: { page: safePage, limit: size, totalCount, totalPages, hasNext: safePage < totalPages, hasPrev: safePage > 1, ...filter },
      };
    },

    listMine: (actor) => repo.byAuthor(actor.id, now()),

    get: (id) => load(id, now()),

    create(actor, body) {
      const v = readFields(body, recruitmentRules);
      const at = now();
      if (v.applyDeadline <= at) throw badInput('신청 마감 일시는 현재 시각 이후여야 합니다.');
      return load(repo.insert(actor.id, v), at);
    },

    update(actor, id, body) {
      return inTransaction(db, () => {
        const at = now();
        const r = load(id, at);
        assertAuthor(actor, r);
        const v = readFields(body, recruitmentRules);
        assertOpen(r);
        if (v.applyDeadline !== r.applyDeadline) {
          // 9장 #29: 마감 시각이 지나면 마감 일시를 잠근다
          if (r.applyDeadline <= at) throw conflict('DEADLINE_LOCKED', '신청 마감 시각이 지나 마감 일시를 바꿀 수 없습니다.');
          // 9장 #28: 오늘이라도 현재 시각보다 뒤면 허용
          if (v.applyDeadline <= at) throw badInput('신청 마감 일시는 현재 시각 이후여야 합니다.');
        }
        // 9장 #13: 정원은 현재 승인 인원 이상으로만
        if (v.capacity < r.approvedCount) {
          throw conflict('CAPACITY_BELOW_APPROVED', `이미 ${r.approvedCount}명을 승인해 정원을 그보다 줄일 수 없습니다.`);
        }
        repo.update(id, v);
        return load(id, at);
      });
    },

    // 종료: 글 상태 + 대기 신청 일괄 거절 + 이력을 한 트랜잭션으로 (9장 #21·#30)
    close(actor, id) {
      return inTransaction(db, () => {
        const at = now();
        const r = load(id, at);
        assertAuthor(actor, r);
        assertOpen(r);
        repo.close(id, at);
        const pending = repo.pendingApplicationIds(id);
        for (const applicationId of pending) repo.rejectApplication(applicationId, actor.id, CLOSE_REJECT_REASON);
        return { recruitment: load(id, at), rejectedCount: pending.length };
      });
    },

    // 삭제: 신청 기록이 한 건도 없는 진행 중 글만 (9장 #24, 그림 3)
    remove(actor, id) {
      inTransaction(db, () => {
        const r = load(id, now());
        assertAuthor(actor, r);
        assertOpen(r);
        if (r.applicationCount > 0) {
          throw conflict('HAS_APPLICATIONS', '신청 기록이 있는 모집글은 삭제할 수 없습니다. 대신 종료하세요.');
        }
        repo.remove(id);
      });
    },
  };
}
