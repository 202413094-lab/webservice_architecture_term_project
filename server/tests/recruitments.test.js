// 1단계: 모집글 CRUD·종료 (계획서 7장 그림 3, 8장 Recruitments, 9장 #13·#17·#21·#24·#28·#29·#30, 11장)
import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { fixture, validRecruitment, inMs, HOUR, DAY } from './helpers.js';

const expect = (r, status, code) => {
  assert.equal(r.status, status, JSON.stringify(r.data));
  if (code) assert.equal(r.data.code, code);
};

test('작성: A가 쓴 글을 비로그인·B가 목록과 상세에서 조회', async (t) => {
  const f = await fixture(t);
  const r = await f.request('/api/recruitments', { token: f.users.a.token, method: 'POST', body: validRecruitment() });
  expect(r, 201);
  assert.equal(r.location, `/api/recruitments/${r.data.id}`);
  assert.equal(r.data.authorId, f.users.a.id);
  assert.equal(r.data.status, 'OPEN');
  assert.equal(r.data.isAcceptingApplications, true);
  const list = await f.request('/api/recruitments');
  expect(list, 200);
  assert.equal(list.data.items[0].id, r.data.id);
  assert.equal(list.data.meta.totalCount, 1);
  const detail = await f.request(`/api/recruitments/${r.data.id}`, { token: f.users.b.token });
  expect(detail, 200);
  assert.equal(detail.data.authorNickname, 'A');
});

test('작성: 비로그인 401, 저장 안 됨', async (t) => {
  const f = await fixture(t);
  expect(await f.request('/api/recruitments', { method: 'POST', body: validRecruitment() }), 401, 'TOKEN_REQUIRED');
  assert.equal(f.snapshot().recruitments.length, 0);
});

test('작성: 필수값 누락·잘못된 값·위조 필드는 400, 저장 안 됨', async (t) => {
  const f = await fixture(t);
  const bad = [
    ...['title', 'gameName', 'genre', 'description', 'capacity', 'applyDeadline'].map((key) => { const b = validRecruitment(); delete b[key]; return b; }),
    validRecruitment({ title: '   ' }),
    validRecruitment({ capacity: 0 }),
    validRecruitment({ capacity: 1.5 }),
    validRecruitment({ capacity: '2' }),
    validRecruitment({ applyDeadline: '2026-12-31' }),
    validRecruitment({ applyDeadline: '2026-12-31T10:00' }),
    validRecruitment({ applyDeadline: inMs(-HOUR) }),
    validRecruitment({ authorId: 2 }),
    validRecruitment({ status: 'CLOSED' }),
  ];
  for (const body of bad) expect(await f.request('/api/recruitments', { token: f.users.a.token, method: 'POST', body }), 400, 'BAD_INPUT');
  assert.equal(f.snapshot().recruitments.length, 0);
});

test('조회: 없는 글 404, 잘못된 ID 400', async (t) => {
  const f = await fixture(t);
  expect(await f.request('/api/recruitments/999'), 404, 'NOT_FOUND');
  expect(await f.request('/api/recruitments/abc'), 400, 'BAD_INPUT');
});

test('목록: 최신순, 범위를 넘은 page는 마지막 페이지', async (t) => {
  const f = await fixture(t);
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push((await f.create('a', { title: `글 ${i}` })).id);
  const r = await f.request('/api/recruitments?page=99&limit=2');
  expect(r, 200);
  assert.deepEqual(r.data.meta, { page: 2, limit: 2, totalCount: 3, totalPages: 2, hasNext: false, hasPrev: true, search: '', sort: 'latest', available: false });
  assert.deepEqual(r.data.items.map((x) => x.id), [ids[0]]);
  const first = await f.request('/api/recruitments?page=abc&limit=-1');
  assert.equal(first.data.meta.page, 1);
  assert.deepEqual(first.data.items.slice(0, 3).map((x) => x.id), [ids[2], ids[1], ids[0]]);
});

test('수정: 작성자만, 다른 회원 403·비로그인 401이면 기존 값 유지', async (t) => {
  const f = await fixture(t);
  const r = await f.create('a');
  const before = f.snapshot();
  expect(await f.request(`/api/recruitments/${r.id}`, { token: f.users.b.token, method: 'PUT', body: validRecruitment({ title: '탈취' }) }), 403, 'FORBIDDEN');
  expect(await f.request(`/api/recruitments/${r.id}`, { method: 'PUT', body: validRecruitment({ title: '탈취' }) }), 401);
  assert.deepEqual(f.snapshot(), before);
  const ok = await f.request(`/api/recruitments/${r.id}`, { token: f.users.a.token, method: 'PUT', body: validRecruitment({ title: '수정됨', applyDeadline: r.applyDeadline }) });
  expect(ok, 200);
  assert.equal(ok.data.title, '수정됨');
});

test('수정: 정원은 승인 인원 이상으로만 (#13)', async (t) => {
  const f = await fixture(t);
  const r = await f.create('a', { capacity: 3 });
  f.addApplication(r.id, 'b', 'APPROVED');
  f.addApplication(r.id, 'c', 'APPROVED');
  const before = f.snapshot();
  expect(await f.request(`/api/recruitments/${r.id}`, { token: f.users.a.token, method: 'PUT', body: validRecruitment({ capacity: 1, applyDeadline: r.applyDeadline }) }), 409, 'CAPACITY_BELOW_APPROVED');
  assert.deepEqual(f.snapshot(), before);
  expect(await f.request(`/api/recruitments/${r.id}`, { token: f.users.a.token, method: 'PUT', body: validRecruitment({ capacity: 2, applyDeadline: r.applyDeadline }) }), 200);
});

test('수정: 마감은 현재 시각 이후로만, 오늘이라도 뒤면 허용 (#28)', async (t) => {
  const f = await fixture(t);
  const r = await f.create('a', { applyDeadline: inMs(DAY) });
  const later = await f.request(`/api/recruitments/${r.id}`, { token: f.users.a.token, method: 'PUT', body: validRecruitment({ applyDeadline: inMs(HOUR) }) });
  expect(later, 200);
  const before = f.snapshot();
  expect(await f.request(`/api/recruitments/${r.id}`, { token: f.users.a.token, method: 'PUT', body: validRecruitment({ applyDeadline: inMs(-60 * 1000) }) }), 400, 'BAD_INPUT');
  assert.deepEqual(f.snapshot(), before);
});

test('수정: 마감이 지난 글은 마감 일시 잠금, 다른 항목은 수정 가능 (#29)', async (t) => {
  const f = await fixture(t);
  const r = await f.create('a');
  const past = inMs(-HOUR);
  f.db.prepare('UPDATE recruitments SET apply_deadline = ? WHERE id = ?').run(past, r.id);
  const before = f.snapshot();
  expect(await f.request(`/api/recruitments/${r.id}`, { token: f.users.a.token, method: 'PUT', body: validRecruitment({ applyDeadline: inMs(DAY) }) }), 409, 'DEADLINE_LOCKED');
  assert.deepEqual(f.snapshot(), before);
  const ok = await f.request(`/api/recruitments/${r.id}`, { token: f.users.a.token, method: 'PUT', body: validRecruitment({ title: '제목만 수정', applyDeadline: past }) });
  expect(ok, 200);
  assert.equal(ok.data.applyDeadline, past);
  assert.equal(ok.data.isAcceptingApplications, false);
});

test('종료: 대기 신청은 사유 ‘모집 종료’로 일괄 거절, 승인·취소는 유지, 이력 기록 (#21·#30)', async (t) => {
  const f = await fixture(t, { accounts: ['a', 'b', 'c', 'd'] });
  const r = await f.create('a', { capacity: 3 });
  const pendingB = f.addApplication(r.id, 'b', 'PENDING');
  const pendingC = f.addApplication(r.id, 'c', 'PENDING');
  const approvedD = f.addApplication(r.id, 'd', 'APPROVED');
  const res = await f.request(`/api/recruitments/${r.id}/close`, { token: f.users.a.token, method: 'POST' });
  expect(res, 200);
  assert.equal(res.data.rejectedCount, 2);
  assert.equal(res.data.recruitment.status, 'CLOSED');
  assert.ok(res.data.recruitment.closedAt);
  const apps = Object.fromEntries(f.db.prepare('SELECT id, status, reject_reason FROM applications').all().map((a) => [a.id, a]));
  for (const id of [pendingB, pendingC]) assert.deepEqual({ ...apps[id] }, { id, status: 'REJECTED', reject_reason: '모집 종료' });
  assert.equal(apps[approvedD].status, 'APPROVED');
  const history = f.db.prepare('SELECT application_id, actor_id, from_status, to_status, reason FROM status_history ORDER BY id').all().map((h) => ({ ...h }));
  assert.deepEqual(history, [pendingB, pendingC].map((id) => ({ application_id: id, actor_id: f.users.a.id, from_status: 'PENDING', to_status: 'REJECTED', reason: '모집 종료' })));
});

test('종료: 작성자만, 종료된 글은 다시 종료·수정·삭제 불가 (#17, 그림 3)', async (t) => {
  const f = await fixture(t);
  const r = await f.create('a');
  expect(await f.request(`/api/recruitments/${r.id}/close`, { token: f.users.b.token, method: 'POST' }), 403, 'FORBIDDEN');
  expect(await f.request(`/api/recruitments/${r.id}/close`, { token: f.users.a.token, method: 'POST', body: { status: 'OPEN' } }), 400, 'BAD_INPUT');
  expect(await f.request(`/api/recruitments/${r.id}/close`, { token: f.users.a.token, method: 'POST' }), 200);
  const before = f.snapshot();
  expect(await f.request(`/api/recruitments/${r.id}/close`, { token: f.users.a.token, method: 'POST' }), 409, 'RECRUITMENT_CLOSED');
  expect(await f.request(`/api/recruitments/${r.id}`, { token: f.users.a.token, method: 'PUT', body: validRecruitment({ applyDeadline: r.applyDeadline }) }), 409, 'RECRUITMENT_CLOSED');
  expect(await f.request(`/api/recruitments/${r.id}`, { token: f.users.a.token, method: 'DELETE' }), 409, 'RECRUITMENT_CLOSED');
  assert.deepEqual(f.snapshot(), before);
});

test('종료: 이력 저장 중 실패하면 글 상태·신청 상태·이력 모두 원래대로 (처리 도중 오류)', async (t) => {
  const f = await fixture(t);
  const r = await f.create('a');
  f.addApplication(r.id, 'b', 'PENDING');
  f.addApplication(r.id, 'c', 'PENDING');
  const before = f.snapshot();
  // 두 번째 이력 저장에서 실패를 주입한다: 앞의 변경까지 모두 되돌아가야 한다
  f.db.exec(`CREATE TRIGGER inject_fail BEFORE INSERT ON status_history
    WHEN (SELECT COUNT(*) FROM status_history) >= 1 BEGIN SELECT RAISE(ABORT, 'TEST_INJECTED_FAILURE'); END`);
  const originalError = console.error;
  console.error = () => {};
  try {
    expect(await f.request(`/api/recruitments/${r.id}/close`, { token: f.users.a.token, method: 'POST' }), 500, 'INTERNAL_ERROR');
  } finally {
    console.error = originalError;
  }
  assert.deepEqual(f.snapshot(), before);
  f.db.exec('DROP TRIGGER inject_fail');
  expect(await f.request(`/api/recruitments/${r.id}/close`, { token: f.users.a.token, method: 'POST' }), 200);
});

test('삭제: 신청 기록이 없을 때만, 취소·거절 기록도 있으면 409 (#24)', async (t) => {
  const f = await fixture(t);
  const empty = await f.create('a');
  const withCancelled = await f.create('a');
  f.addApplication(withCancelled.id, 'b', 'CANCELLED');
  expect(await f.request(`/api/recruitments/${empty.id}`, { token: f.users.b.token, method: 'DELETE' }), 403, 'FORBIDDEN');
  const before = f.snapshot();
  expect(await f.request(`/api/recruitments/${withCancelled.id}`, { token: f.users.a.token, method: 'DELETE' }), 409, 'HAS_APPLICATIONS');
  assert.deepEqual(f.snapshot(), before);
  expect(await f.request(`/api/recruitments/${empty.id}`, { token: f.users.a.token, method: 'DELETE' }), 204);
  expect(await f.request(`/api/recruitments/${empty.id}`), 404);
});

test('유지: 서버를 내리고 DB를 다시 열어도 글과 종료 상태가 남음', async (t) => {
  const f = await fixture(t);
  const r = await f.create('a');
  expect(await f.request(`/api/recruitments/${r.id}/close`, { token: f.users.a.token, method: 'POST' }), 200);
  await f.stop();
  const db = openDb(f.path);
  try {
    const row = db.prepare('SELECT author_id, title, status FROM recruitments WHERE id = ?').get(r.id);
    assert.deepEqual({ ...row }, { author_id: f.users.a.id, title: r.title, status: 'CLOSED' });
  } finally {
    db.close();
  }
});
