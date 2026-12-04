// 2단계: 참가 신청·승인·거절·취소·재신청, 정원 트랜잭션 (계획서 7장 그림 1, 9장, 11장)
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, inMs, HOUR } from './helpers.js';

const expect = (r, status, code) => {
  assert.equal(r.status, status, JSON.stringify(r.data));
  if (code) assert.equal(r.data.code, code);
};

// 반복되는 요청을 짧게 쓰기 위한 도우미
function actions(f) {
  const as = (name) => f.users[name]?.token;
  return {
    apply: (rid, name) => f.request(`/api/recruitments/${rid}/applications`, { token: as(name), method: 'POST' }),
    approve: (aid, name) => f.request(`/api/applications/${aid}/approve`, { token: as(name), method: 'POST' }),
    reject: (aid, name, body) => f.request(`/api/applications/${aid}/reject`, { token: as(name), method: 'POST', body }),
    cancel: (aid, name) => f.request(`/api/applications/${aid}/cancel`, { token: as(name), method: 'POST' }),
    mine: (rid, name) => f.request(`/api/recruitments/${rid}/my-application`, { token: as(name) }),
    list: (rid, name) => f.request(`/api/recruitments/${rid}/applications`, { token: as(name) }),
    history: (aid, name) => f.request(`/api/applications/${aid}/history`, { token: as(name) }),
  };
}

// 서버 오류 로그를 잠시 숨긴다 (실패 주입 테스트에서 의도한 500)
async function quietly(work) {
  const original = console.error;
  console.error = () => {};
  try { return await work(); } finally { console.error = original; }
}

test('정상 처리: 신청 → 모집자 목록 → 승인, 이력 2행, 승인 수 반영', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a');

  const applied = await x.apply(r.id, 'b');
  expect(applied, 201);
  assert.equal(applied.data.status, 'PENDING');
  assert.equal(applied.location, `/api/applications/${applied.data.id}`);

  const list = await x.list(r.id, 'a');
  expect(list, 200);
  assert.deepEqual(list.data.map((a) => [a.applicantNickname, a.status]), [['B', 'PENDING']]);

  expect(await x.approve(applied.data.id, 'a'), 200);
  const mine = await x.mine(r.id, 'b');
  assert.equal(mine.data.application.status, 'APPROVED');
  assert.equal((await f.request(`/api/recruitments/${r.id}`)).data.approvedCount, 1);

  const history = await x.history(applied.data.id, 'b');
  expect(history, 200);
  assert.deepEqual(history.data.map((h) => [h.fromStatus, h.toStatus, h.actorNickname]), [[null, 'PENDING', 'B'], ['PENDING', 'APPROVED', 'A']]);
  assert.ok(history.data.every((h) => h.createdAt));

  const my = await f.request('/api/me/applications', { token: f.users.b.token });
  assert.deepEqual(my.data.map((a) => [a.recruitmentTitle, a.status]), [['알파 테스터 모집', 'APPROVED']]);
});

test('인증·권한 위반: 미로그인·제3자·신청자 본인의 승인, 타인 취소는 거절되고 데이터 유지', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a');
  const aid = (await x.apply(r.id, 'b')).data.id;
  const before = f.snapshot();

  expect(await f.request(`/api/recruitments/${r.id}/applications`, { method: 'POST' }), 401, 'TOKEN_REQUIRED');
  expect(await f.request(`/api/applications/${aid}/approve`, { method: 'POST' }), 401, 'TOKEN_REQUIRED');
  expect(await x.approve(aid, 'c'), 403, 'FORBIDDEN');           // 글 작성자가 아닌 C가 승인
  expect(await x.approve(aid, 'b'), 403, 'FORBIDDEN');           // 신청자가 자기 신청 승인
  expect(await x.reject(aid, 'c', { reason: '마음대로' }), 403, 'FORBIDDEN');
  expect(await x.cancel(aid, 'c'), 403, 'FORBIDDEN');            // C가 B의 신청 취소
  expect(await x.cancel(aid, 'a'), 403, 'FORBIDDEN');            // 모집자도 남의 신청은 취소 못 함
  expect(await x.list(r.id, 'c'), 403, 'FORBIDDEN');             // 신청 목록은 모집자만
  expect(await x.history(aid, 'c'), 403, 'FORBIDDEN');           // 이력은 신청자·모집자만
  assert.deepEqual(f.snapshot(), before);
});

test('입력·상태 오류: 자기 글 신청, 종료된 글 신청, 없는 대상, 잘못된 ID·본문', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a');
  const closed = await f.create('a');
  expect(await f.request(`/api/recruitments/${closed.id}/close`, { token: f.users.a.token, method: 'POST' }), 200);
  const before = f.snapshot();

  expect(await x.apply(r.id, 'a'), 403, 'FORBIDDEN');
  expect(await x.apply(closed.id, 'b'), 409, 'RECRUITMENT_CLOSED');
  expect(await x.apply(9999, 'b'), 404, 'NOT_FOUND');
  expect(await x.approve(9999, 'a'), 404, 'NOT_FOUND');
  expect(await x.approve('abc', 'a'), 400, 'BAD_INPUT');
  expect(await f.request(`/api/recruitments/${r.id}/applications`, { token: f.users.b.token, method: 'POST', body: { status: 'APPROVED' } }), 400, 'BAD_INPUT');
  assert.deepEqual(f.snapshot(), before);
});

test('중복 요청: 같은 신청을 연속 두 번 보내면 두 번째는 409, 행은 1개', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a');
  expect(await x.apply(r.id, 'b'), 201);
  expect(await x.apply(r.id, 'b'), 409, 'ALREADY_APPLIED');
  assert.equal(f.snapshot().applications.length, 1);
  assert.equal(f.snapshot().status_history.length, 1);
});

test('중복 요청: 정원 1자리에 대기 2건을 연속 승인하면 하나만 승인 (순차 요청)', async (t) => {
  const f = await fixture(t, { accounts: ['a', 'b', 'c', 'd'] });
  const x = actions(f);
  const r = await f.create('a', { capacity: 1 });
  const b = (await x.apply(r.id, 'b')).data.id;
  const c = (await x.apply(r.id, 'c')).data.id;

  expect(await x.approve(b, 'a'), 200);
  const before = f.snapshot();
  expect(await x.approve(c, 'a'), 409, 'CAPACITY_FULL');
  assert.deepEqual(f.snapshot(), before);
  expect(await x.apply(r.id, 'd'), 409, 'CAPACITY_FULL');       // 정원이 찬 글에 신규 신청
  const detail = await f.request(`/api/recruitments/${r.id}`);
  assert.equal(detail.data.approvedCount, 1);
  assert.equal(detail.data.isFull, true);
  assert.equal(detail.data.isAcceptingApplications, false);
});

test('신청 마감 시각이 지나면 신규 신청과 대기 신청 승인 모두 거절 (9장 #6·#20)', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a');
  const aid = (await x.apply(r.id, 'b')).data.id;
  f.db.prepare('UPDATE recruitments SET apply_deadline = ? WHERE id = ?').run(inMs(-HOUR), r.id);
  const before = f.snapshot();
  expect(await x.apply(r.id, 'c'), 409, 'DEADLINE_PASSED');
  expect(await x.approve(aid, 'a'), 409, 'DEADLINE_PASSED');
  assert.deepEqual(f.snapshot(), before);
});

test('거절: 사유가 없거나 공백이면 400, 대기 유지 (9장 #30)', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a');
  const aid = (await x.apply(r.id, 'b')).data.id;
  const before = f.snapshot();
  for (const body of [undefined, {}, { reason: '' }, { reason: '   ' }, { reason: 3 }, { reason: 'x'.repeat(201) }]) {
    expect(await x.reject(aid, 'a', body), 400, 'BAD_INPUT');
  }
  assert.deepEqual(f.snapshot(), before);
});

test('거절: 사유를 넣으면 신청자가 같은 사유를 보고, 이력에도 남고, 재신청은 거절 (9장 #2·#30)', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a');
  const aid = (await x.apply(r.id, 'b')).data.id;

  const rejected = await x.reject(aid, 'a', { reason: '  PC 사양이 맞지 않습니다.  ' });
  expect(rejected, 200);
  const mine = (await x.mine(r.id, 'b')).data.application;
  assert.equal(mine.status, 'REJECTED');
  assert.equal(mine.rejectReason, 'PC 사양이 맞지 않습니다.');
  const last = (await x.history(aid, 'b')).data.at(-1);
  assert.deepEqual([last.fromStatus, last.toStatus, last.reason], ['PENDING', 'REJECTED', 'PC 사양이 맞지 않습니다.']);

  const before = f.snapshot();
  expect(await x.apply(r.id, 'b'), 409, 'INVALID_STATE');
  expect(await x.approve(aid, 'a'), 409, 'INVALID_STATE');      // 거절은 끝 상태
  assert.deepEqual(f.snapshot(), before);
});

test('취소 후 재신청: 승인 대기로 돌아가고 행은 1개 유지, 이력 3행 (9장 #2)', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a');
  const aid = (await x.apply(r.id, 'b')).data.id;
  expect(await x.cancel(aid, 'b'), 200);
  expect(await x.approve(aid, 'a'), 409, 'INVALID_STATE');      // 취소된 신청 승인 시도

  const again = await x.apply(r.id, 'b');
  expect(again, 200);
  assert.equal(again.data.id, aid);
  assert.equal(again.data.status, 'PENDING');
  const s = f.snapshot();
  assert.equal(s.applications.length, 1);
  assert.deepEqual(s.status_history.map((h) => [h.from_status, h.to_status]), [[null, 'PENDING'], ['PENDING', 'CANCELLED'], ['CANCELLED', 'PENDING']]);
});

test('취소 후 정원이 찬 글에 재신청하면 거절, 신청은 취소 유지 (9장 #31)', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a', { capacity: 1 });
  const b = (await x.apply(r.id, 'b')).data.id;
  expect(await x.cancel(b, 'b'), 200);
  const c = (await x.apply(r.id, 'c')).data.id;
  expect(await x.approve(c, 'a'), 200);

  const before = f.snapshot();
  expect(await x.apply(r.id, 'b'), 409, 'CAPACITY_FULL');
  assert.deepEqual(f.snapshot(), before);
  assert.equal((await x.mine(r.id, 'b')).data.application.status, 'CANCELLED');
});

test('승인된 테스터는 취소(이탈)할 수 없다 (9장 #11)', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a');
  const aid = (await x.apply(r.id, 'b')).data.id;
  expect(await x.approve(aid, 'a'), 200);
  const before = f.snapshot();
  expect(await x.cancel(aid, 'b'), 409, 'INVALID_STATE');
  expect(await x.reject(aid, 'a', { reason: '변심' }), 409, 'INVALID_STATE');
  assert.deepEqual(f.snapshot(), before);
});

test('글 종료 후 신청자는 본인 신청에서 사유 ‘모집 종료’를 본다 (9장 #30)', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a');
  const aid = (await x.apply(r.id, 'b')).data.id;
  expect(await f.request(`/api/recruitments/${r.id}/close`, { token: f.users.a.token, method: 'POST' }), 200);
  const mine = (await x.mine(r.id, 'b')).data.application;
  assert.deepEqual([mine.status, mine.rejectReason], ['REJECTED', '모집 종료']);
  expect(await x.cancel(aid, 'b'), 409, 'INVALID_STATE');
});

test('처리 도중 오류: 승인 중 이력 저장이 실패하면 신청 상태·승인 수·이력 모두 원래대로', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a');
  const aid = (await x.apply(r.id, 'b')).data.id;
  const before = f.snapshot();
  f.db.exec(`CREATE TRIGGER inject_fail BEFORE INSERT ON status_history
    BEGIN SELECT RAISE(ABORT, 'TEST_INJECTED_FAILURE'); END`);
  await quietly(async () => {
    expect(await x.approve(aid, 'a'), 500, 'INTERNAL_ERROR');
    expect(await x.apply(r.id, 'c'), 500, 'INTERNAL_ERROR');      // 신규 신청 행도 남지 않아야 한다
  });
  assert.deepEqual(f.snapshot(), before);
  assert.equal((await f.request(`/api/recruitments/${r.id}`)).data.approvedCount, 0);
  f.db.exec('DROP TRIGGER inject_fail');
  expect(await x.approve(aid, 'a'), 200);
});

test('이 글에 신청한 적이 없으면 내 신청은 null', async (t) => {
  const f = await fixture(t);
  const x = actions(f);
  const r = await f.create('a');
  const mine = await x.mine(r.id, 'b');
  expect(mine, 200);
  assert.equal(mine.data.application, null);
  expect(await x.mine(9999, 'b'), 404, 'NOT_FOUND');
});
