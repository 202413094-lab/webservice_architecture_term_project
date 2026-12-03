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

export function createRecruitmentRepository(db) {
  const q = {
    get: db.prepare(`SELECT ${columns} ${from} WHERE r.id = ?`),
    count: db.prepare('SELECT COUNT(*) AS n FROM recruitments'),
    page: db.prepare(`SELECT ${columns} ${from} ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?`),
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
    count: () => q.count.get().n,
    page: (limit, offset, now) => q.page.all(limit, offset).map((row) => shape(row, now)),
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
