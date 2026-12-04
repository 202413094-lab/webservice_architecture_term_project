// 피드백 저장소. 새로 작성 (과제 2 repository.js의 SQL·정책 분리와 camelCase 매핑 방식만 따름)
// 이 파일의 함수는 권한·상태를 검사하지 않는다. 검사는 feedback-service.js에서 한다.
const columns = `
  f.id, f.recruitment_id AS recruitmentId, f.author_id AS authorId, u.nickname AS authorNickname,
  f.content, f.status, f.recruiter_memo AS recruiterMemo, f.created_at AS createdAt, f.updated_at AS updatedAt,
  r.author_id AS recruiterId, r.status AS recruitmentStatus, r.title AS recruitmentTitle`;
const from = `FROM feedbacks f
  JOIN users u ON u.id = f.author_id
  JOIN recruitments r ON r.id = f.recruitment_id`;

export function createFeedbackRepository(db) {
  const q = {
    get: db.prepare(`SELECT ${columns} ${from} WHERE f.id = ?`),
    // ‘삭제’ 상태는 목록에서 뺀다 (9장 #25)
    byRecruitment: db.prepare(`SELECT ${columns} ${from} WHERE f.recruitment_id = ? AND f.status <> 'DELETED' ORDER BY f.id DESC`),
    byRecruitmentAndAuthor: db.prepare(`SELECT ${columns} ${from}
      WHERE f.recruitment_id = ? AND f.author_id = ? AND f.status <> 'DELETED' ORDER BY f.id DESC`),
    byAuthor: db.prepare(`SELECT ${columns} ${from} WHERE f.author_id = ? AND f.status <> 'DELETED' ORDER BY f.updated_at DESC, f.id DESC`),
    insert: db.prepare('INSERT INTO feedbacks (recruitment_id, author_id, content) VALUES (?, ?, ?)'),
    setContent: db.prepare(`UPDATE feedbacks SET content = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`),
    setStatus: db.prepare(`UPDATE feedbacks SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`),
    setMemo: db.prepare(`UPDATE feedbacks SET recruiter_memo = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`),
    addHistory: db.prepare(`INSERT INTO status_history (feedback_id, actor_id, from_status, to_status) VALUES (?, ?, ?, ?)`),
    history: db.prepare(`SELECT h.id, h.from_status AS fromStatus, h.to_status AS toStatus, h.created_at AS createdAt,
      h.actor_id AS actorId, u.nickname AS actorNickname
      FROM status_history h JOIN users u ON u.id = h.actor_id WHERE h.feedback_id = ? ORDER BY h.id`),
  };

  return {
    get: (id) => q.get.get(id),
    byRecruitment: (recruitmentId) => q.byRecruitment.all(recruitmentId),
    byRecruitmentAndAuthor: (recruitmentId, authorId) => q.byRecruitmentAndAuthor.all(recruitmentId, authorId),
    byAuthor: (authorId) => q.byAuthor.all(authorId),
    history: (id) => q.history.all(id),
    insert(recruitmentId, authorId, content) {
      const id = Number(q.insert.run(recruitmentId, authorId, content).lastInsertRowid);
      q.addHistory.run(id, authorId, null, 'RECEIVED');
      return id;
    },
    setContent: (id, content) => q.setContent.run(content, id),
    setMemo: (id, memo) => q.setMemo.run(memo, id),
    // 상태 변경과 이력 기록은 항상 함께 한다. 호출하는 쪽이 트랜잭션으로 감싼다.
    changeStatus(id, actorId, fromStatus, toStatus) {
      q.setStatus.run(toStatus, id);
      q.addHistory.run(id, actorId, fromStatus, toStatus);
    },
  };
}
