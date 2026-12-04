// 출처: 과제 2 src/repository.js (application(), existing(), setStatus(), addHistory(), approvedCount 집계)
// 변경: 행사(event) → 모집글(recruitment), 신청 행을 회원·모집글 쌍당 1행으로 재사용(재신청), 거절 사유 컬럼 추가
// 이 파일의 함수는 권한·상태를 검사하지 않는다. 검사는 application-service.js에서 한다.
const columns = `
  a.id, a.recruitment_id AS recruitmentId, a.user_id AS userId, u.nickname AS applicantNickname,
  a.status, a.reject_reason AS rejectReason, a.created_at AS createdAt, a.updated_at AS updatedAt,
  r.title AS recruitmentTitle, r.game_name AS gameName, r.status AS recruitmentStatus, r.author_id AS recruiterId`;
const from = `FROM applications a
  JOIN users u ON u.id = a.user_id
  JOIN recruitments r ON r.id = a.recruitment_id`;

export function createApplicationRepository(db) {
  const q = {
    get: db.prepare(`SELECT ${columns} ${from} WHERE a.id = ?`),
    find: db.prepare(`SELECT ${columns} ${from} WHERE a.recruitment_id = ? AND a.user_id = ?`),
    byRecruitment: db.prepare(`SELECT ${columns} ${from} WHERE a.recruitment_id = ?
      ORDER BY CASE a.status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END, a.created_at, a.id`),
    byUser: db.prepare(`SELECT ${columns} ${from} WHERE a.user_id = ? ORDER BY a.updated_at DESC, a.id DESC`),
    insert: db.prepare('INSERT INTO applications (recruitment_id, user_id, status) VALUES (?, ?, \'PENDING\')'),
    setStatus: db.prepare(`UPDATE applications SET status = ?, reject_reason = ?,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`),
    addHistory: db.prepare(`INSERT INTO status_history (application_id, actor_id, from_status, to_status, reason)
      VALUES (?, ?, ?, ?, ?)`),
    history: db.prepare(`SELECT h.id, h.from_status AS fromStatus, h.to_status AS toStatus, h.reason,
      h.created_at AS createdAt, h.actor_id AS actorId, u.nickname AS actorNickname
      FROM status_history h JOIN users u ON u.id = h.actor_id WHERE h.application_id = ? ORDER BY h.id`),
  };

  return {
    get: (id) => q.get.get(id),
    find: (recruitmentId, userId) => q.find.get(recruitmentId, userId),
    byRecruitment: (recruitmentId) => q.byRecruitment.all(recruitmentId),
    byUser: (userId) => q.byUser.all(userId),
    history: (id) => q.history.all(id),
    insert: (recruitmentId, userId) => Number(q.insert.run(recruitmentId, userId).lastInsertRowid),
    // 상태 변경과 이력 기록은 항상 함께 한다. 호출하는 쪽이 트랜잭션으로 감싼다.
    changeStatus(id, actorId, fromStatus, toStatus, reason = null) {
      q.setStatus.run(toStatus, toStatus === 'REJECTED' ? reason : null, id);
      q.addHistory.run(id, actorId, fromStatus, toStatus, reason);
    },
    addHistory: (id, actorId, fromStatus, toStatus, reason = null) => q.addHistory.run(id, actorId, fromStatus, toStatus, reason),
  };
}
