// 출처: 과제 2 src/repository.js (SQL과 업무 규칙 분리, snake_case → camelCase 매핑, approvedCount 집계)
// 변경: 모집글 테이블용으로 새로 작성. 이 파일의 함수는 권한·상태를 검사하지 않는다. 검사는 recruitment-service.js에서 한다.
const columns = `
  r.id, r.author_id AS authorId, u.nickname AS authorNickname,
  r.title, r.game_name AS gameName, r.genre, r.description, r.capacity,
  r.apply_deadline AS applyDeadline, r.status, r.closed_at AS closedAt,
  r.created_at AS createdAt, r.updated_at AS updatedAt,
  (SELECT COUNT(*) FROM applications a WHERE a.recruitment_id = r.id AND a.status = 'APPROVED') AS approvedCount,
  (SELECT COUNT(*) FROM applications a WHERE a.recruitment_id = r.id AND a.status = 'PENDING') AS pendingCount,
  (SELECT COUNT(*) FROM applications a WHERE a.recruitment_id = r.id) AS applicationCount`;
const from = 'FROM recruitments r JOIN users u ON u.id = r.author_id';

// 신청 가능 여부(진행 중·마감 전·정원 남음)는 화면 표시용으로 계산해 붙인다. 실제 신청 검사는 2단계 서비스에서 다시 한다.
function shape(row, now) {
  if (!row) return undefined;
  const isFull = row.approvedCount >= row.capacity;
  const isDeadlinePassed = row.applyDeadline <= now;
  return { ...row, isFull, isDeadlinePassed, isAcceptingApplications: row.status === 'OPEN' && !isDeadlinePassed && !isFull };
}

// 정렬 화이트리스트 (실습 2의 Object.hasOwn 화이트리스트, 동점이면 id로 결합). 사용자 입력은 SQL에 직접 넣지 않는다.
// deadline(마감 임박순): 아직 신청받는 글을 마감이 가까운 순으로 먼저, 마감이 지났거나 종료된 글은 뒤로
const ORDER_BY = {
  latest: 'r.created_at DESC, r.id DESC',
  deadline: `CASE WHEN r.status = 'OPEN' AND r.apply_deadline > :now THEN 0 ELSE 1 END,
    CASE WHEN r.status = 'OPEN' AND r.apply_deadline > :now THEN r.apply_deadline END ASC,
    r.apply_deadline DESC, r.id DESC`,
};
export const SORT_KEYS = Object.keys(ORDER_BY);

// LIKE 와일드카드(%, _)와 이스케이프 문자를 글자 그대로 찾게 한다 (C12)
const likePattern = (text) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// 검색(제목+게임명)과 ‘신청 가능한 글만’ 필터 조건 (9장 #15)
function whereClause({ search, available }) {
  const parts = [];
  if (search) parts.push(`(r.title LIKE :pattern ESCAPE '\\' OR r.game_name LIKE :pattern ESCAPE '\\')`);
  if (available) {
    parts.push(`r.status = 'OPEN' AND r.apply_deadline > :now
      AND (SELECT COUNT(*) FROM applications a WHERE a.recruitment_id = r.id AND a.status = 'APPROVED') < r.capacity`);
  }
  return parts.length ? `WHERE ${parts.join(' AND ')}` : '';
}

export function createRecruitmentRepository(db) {
  const cache = new Map();
  // 조건 조합(검색 유무 × 필터 유무 × 정렬)마다 SQL이 달라 준비한 문장을 재사용한다
  function statement(kind, filter) {
    const key = `${kind}:${Boolean(filter.search)}:${Boolean(filter.available)}:${filter.sort}`;
    if (!cache.has(key)) {
      const where = whereClause(filter);
      const sql = kind === 'count'
        ? `SELECT COUNT(*) AS n FROM recruitments r ${where}`
        : `SELECT ${columns} ${from} ${where} ORDER BY ${ORDER_BY[filter.sort]} LIMIT :limit OFFSET :offset`;
      cache.set(key, db.prepare(sql));
    }
    return cache.get(key);
  }
  // 문장에 실제로 쓰인 이름 있는 매개변수만 넘긴다
  function params(filter, now, extra = {}) {
    const p = { ...extra };
    if (filter.search) p.pattern = likePattern(filter.search);
    if (filter.available || filter.sort === 'deadline') p.now = now;
    return p;
  }

  const q = {
    get: db.prepare(`SELECT ${columns} ${from} WHERE r.id = ?`),
    byAuthor: db.prepare(`SELECT ${columns} ${from} WHERE r.author_id = ? ORDER BY r.created_at DESC, r.id DESC`),
    insert: db.prepare(`INSERT INTO recruitments (author_id, title, game_name, genre, description, capacity, apply_deadline)
      VALUES (?, ?, ?, ?, ?, ?, ?)`),
    update: db.prepare(`UPDATE recruitments SET title = ?, game_name = ?, genre = ?, description = ?, capacity = ?,
      apply_deadline = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`),
    close: db.prepare(`UPDATE recruitments SET status = 'CLOSED', closed_at = ?, updated_at = ? WHERE id = ?`),
    remove: db.prepare('DELETE FROM recruitments WHERE id = ?'),
    pendingApplications: db.prepare(`SELECT id FROM applications WHERE recruitment_id = ? AND status = 'PENDING' ORDER BY id`),
    rejectApplication: db.prepare(`UPDATE applications SET status = 'REJECTED', reject_reason = ?,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`),
    addApplicationHistory: db.prepare(`INSERT INTO status_history (application_id, actor_id, from_status, to_status, reason)
      VALUES (?, ?, ?, ?, ?)`),
  };

  return {
    get: (id, now) => shape(q.get.get(id), now),
    byAuthor: (authorId, now) => q.byAuthor.all(authorId).map((row) => shape(row, now)),
    count: (filter, now) => {
      const countFilter = { ...filter, sort: 'latest' };   // 개수는 정렬과 무관
      return statement('count', countFilter).get(params(countFilter, now)).n;
    },
    page: (filter, limit, offset, now) =>
      statement('page', filter).all(params(filter, now, { limit, offset })).map((row) => shape(row, now)),
    insert(authorId, v) {
      const r = q.insert.run(authorId, v.title, v.gameName, v.genre, v.description, v.capacity, v.applyDeadline);
      return Number(r.lastInsertRowid);
    },
    update: (id, v) => q.update.run(v.title, v.gameName, v.genre, v.description, v.capacity, v.applyDeadline, id),
    close: (id, now) => q.close.run(now, now, id),
    remove: (id) => q.remove.run(id),
    pendingApplicationIds: (id) => q.pendingApplications.all(id).map((row) => row.id),
    rejectApplication(applicationId, actorId, reason) {
      q.rejectApplication.run(reason, applicationId);
      q.addApplicationHistory.run(applicationId, actorId, 'PENDING', 'REJECTED', reason);
    },
  };
}
