// 3단계: 피드백 제출·수정·삭제와 모집자의 검토·반영·보류·재검토, 메모 (계획서 7장 그림 2, 9장, 11장)
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers.js';

const expect = (r, status, code) => {
  assert.equal(r.status, status, JSON.stringify(r.data));
  if (code) assert.equal(r.data.code, code);
};

function actions(f) {
  const as = (name) => f.users[name]?.token;
  return {
    apply: (rid, name) => f.request(`/api/recruitments/${rid}/applications`, { token: as(name), method: 'POST' }),
    approve: (aid, name) => f.request(`/api/applications/${aid}/approve`, { token: as(name), method: 'POST' }),
    close: (rid, name) => f.request(`/api/recruitments/${rid}/close`, { token: as(name), method: 'POST' }),
    submit: (rid, name, content = '3층 보스 공격 판정이 보이는 것보다 넓습니다.') =>
      f.request(`/api/recruitments/${rid}/feedbacks`, { token: as(name), method: 'POST', body: { content } }),
    list: (rid, name) => f.request(`/api/recruitments/${rid}/feedbacks`, { token: as(name) }),
    get: (fid, name) => f.request(`/api/feedbacks/${fid}`, { token: as(name) }),
    edit: (fid, name, content) => f.request(`/api/feedbacks/${fid}`, { token: as(name), method: 'PUT', body: { content } }),
    remove: (fid, name) => f.request(`/api/feedbacks/${fid}`, { token: as(name), method: 'DELETE' }),
    status: (fid, name, status) => f.request(`/api/feedbacks/${fid}/status`, { token: as(name), method: 'POST', body: { status } }),
    memo: (fid, name, memo) => f.request(`/api/feedbacks/${fid}/memo`, { token: as(name), method: 'PUT', body: { memo } }),
    history: (fid, name) => f.request(`/api/feedbacks/${fid}/history`, { token: as(name) }),
  };
}

// A의 모집글에 승인된 테스터들을 준비한다
async function setup(t, { approved = ['b'], accounts } = {}) {
  const f = await fixture(t, accounts ? { accounts } : undefined);
  const x = actions(f);
  const r = await f.create('a', { capacity: 5 });
  for (const name of approved) {
    const aid = (await x.apply(r.id, name)).data.id;
    expect(await x.approve(aid, 'a'), 200);
  }
  return { f, x, r };
}

async function quietly(work) {
  const original = console.error;
  console.error = () => {};
  try { return await work(); } finally { console.error = original; }
}

test('정상 처리: 승인 테스터 제출 → 모집자 검토 시작 → 메모 → 반영 완료, 이력 3행', async (t) => {
  const { f, x, r } = await setup(t);
  const submitted = await x.submit(r.id, 'b');
  expect(submitted, 201);
  assert.equal(submitted.data.status, 'RECEIVED');
  assert.equal(submitted.location, `/api/feedbacks/${submitted.data.id}`);
  const id = submitted.data.id;

  assert.deepEqual((await x.list(r.id, 'a')).data.map((fb) => [fb.authorNickname, fb.status]), [['B', 'RECEIVED']]);
  expect(await x.status(id, 'a', 'REVIEWING'), 200);
  expect(await x.memo(id, 'a', '  다음 패치에서 판정 범위를 줄이겠습니다.  '), 200);
  const applied = await x.status(id, 'a', 'APPLIED');
  expect(applied, 200);
  assert.equal(applied.data.status, 'APPLIED');

  // 피드백 작성자도 처리 상태와 메모를 본다 (#4)
  const seen = (await x.get(id, 'b')).data;
  assert.deepEqual([seen.status, seen.recruiterMemo], ['APPLIED', '다음 패치에서 판정 범위를 줄이겠습니다.']);
  const history = (await x.history(id, 'b')).data;
  assert.deepEqual(history.map((h) => [h.fromStatus, h.toStatus, h.actorNickname]),
    [[null, 'RECEIVED', 'B'], ['RECEIVED', 'REVIEWING', 'A'], ['REVIEWING', 'APPLIED', 'A']]);
  assert.ok(history.every((h) => h.createdAt));
});

test('한 테스터가 같은 글에 여러 건 제출할 수 있다 (#3)', async (t) => {
  const { f, x, r } = await setup(t);
  expect(await x.submit(r.id, 'b', '첫 번째 의견'), 201);
  expect(await x.submit(r.id, 'b', '두 번째 의견'), 201);
  assert.equal((await x.list(r.id, 'b')).data.length, 2);
  assert.equal(f.snapshot().feedbacks.length, 2);
});

test('인증·권한 위반: 승인되지 않은 회원·모집자·비로그인은 제출 불가, 데이터 유지', async (t) => {
  const { f, x, r } = await setup(t, { approved: [], accounts: ['a', 'b', 'c', 'd'] });
  expect(await x.apply(r.id, 'b'), 201);                              // B: 승인 대기
  const rejected = (await x.apply(r.id, 'c')).data.id;                // C: 거절
  expect(await f.request(`/api/applications/${rejected}/reject`, { token: f.users.a.token, method: 'POST', body: { reason: '사양 미달' } }), 200);
  const before = f.snapshot();
  expect(await f.request(`/api/recruitments/${r.id}/feedbacks`, { method: 'POST', body: { content: 'x' } }), 401, 'TOKEN_REQUIRED');
  expect(await x.submit(r.id, 'b'), 403, 'FORBIDDEN');                // 승인 대기
  expect(await x.submit(r.id, 'c'), 403, 'FORBIDDEN');                // 거절
  expect(await x.submit(r.id, 'd'), 403, 'FORBIDDEN');                // 신청 기록 없음
  expect(await x.submit(r.id, 'a'), 403, 'FORBIDDEN');                // 모집자 본인
  assert.deepEqual(f.snapshot(), before);
});

test('인증·권한 위반: 첫 번째 글에서만 승인된 B가 두 번째 글에 제출하면 거절 (11장)', async (t) => {
  const { f, x } = await setup(t);
  const second = await f.create('a');
  const before = f.snapshot();
  expect(await x.submit(second.id, 'b'), 403, 'FORBIDDEN');
  assert.deepEqual(f.snapshot(), before);
});

test('인증·권한 위반: 테스터가 직접 반영 완료 처리·메모 작성 시도는 403 (11장)', async (t) => {
  const { f, x, r } = await setup(t);
  const id = (await x.submit(r.id, 'b')).data.id;
  expect(await x.status(id, 'a', 'REVIEWING'), 200);
  const before = f.snapshot();
  expect(await x.status(id, 'b', 'APPLIED'), 403, 'FORBIDDEN');
  expect(await x.memo(id, 'b', '내가 씀'), 403, 'FORBIDDEN');
  assert.deepEqual(f.snapshot(), before);
});

test('인증·권한 위반: 제3자 C는 피드백 조회·이력·수정·삭제 불가, 목록에는 자기 것만 (#14)', async (t) => {
  const { f, x, r } = await setup(t, { approved: ['b', 'c'] });
  const id = (await x.submit(r.id, 'b')).data.id;
  expect(await x.submit(r.id, 'c', 'C의 의견'), 201);
  const before = f.snapshot();
  expect(await x.get(id, 'c'), 403, 'FORBIDDEN');
  expect(await x.history(id, 'c'), 403, 'FORBIDDEN');
  expect(await x.edit(id, 'c', '바꿔치기'), 403, 'FORBIDDEN');
  expect(await x.remove(id, 'c'), 403, 'FORBIDDEN');
  expect(await x.edit(id, 'a', '모집자가 고침'), 403, 'FORBIDDEN');  // 본문 수정은 작성자만
  assert.deepEqual(f.snapshot(), before);
  assert.deepEqual((await x.list(r.id, 'c')).data.map((fb) => fb.content), ['C의 의견']);
  assert.equal((await x.list(r.id, 'a')).data.length, 2);
});

test('입력 오류: 빈 내용·공백·5001자·위조 필드·잘못된 상태 값은 400, 저장 안 됨', async (t) => {
  const { f, x, r } = await setup(t);
  const id = (await x.submit(r.id, 'b')).data.id;
  const before = f.snapshot();
  for (const content of ['', '   ', 'x'.repeat(5001), 12]) expect(await x.submit(r.id, 'b', content), 400, 'BAD_INPUT');
  expect(await f.request(`/api/recruitments/${r.id}/feedbacks`, { token: f.users.b.token, method: 'POST', body: { content: '정상', status: 'APPLIED' } }), 400, 'BAD_INPUT');
  expect(await x.edit(id, 'b', '  '), 400, 'BAD_INPUT');
  for (const status of ['RECEIVED', 'DELETED', 'DONE', undefined]) expect(await x.status(id, 'a', status), 400, 'BAD_INPUT');
  expect(await x.memo(id, 'a', 'x'.repeat(1001)), 400, 'BAD_INPUT');
  assert.deepEqual(f.snapshot(), before);
});

test('작성자 수정·삭제는 ‘접수’에서만. 삭제는 행을 남기고 목록·조회에서 숨김 (그림 2, #25)', async (t) => {
  const { f, x, r } = await setup(t);
  const id = (await x.submit(r.id, 'b', '처음 내용')).data.id;
  const edited = await x.edit(id, 'b', '고친 내용');
  expect(edited, 200);
  assert.equal(edited.data.content, '고친 내용');

  expect(await x.remove(id, 'b'), 204);
  assert.equal(f.snapshot().feedbacks[0].status, 'DELETED');        // DB에는 남음
  assert.equal((await x.list(r.id, 'a')).data.length, 0);            // 모집자 목록에서 숨김
  assert.equal((await x.list(r.id, 'b')).data.length, 0);            // 작성자 목록에서도 숨김
  expect(await x.get(id, 'a'), 404, 'NOT_FOUND');
  expect(await x.status(id, 'a', 'REVIEWING'), 404, 'NOT_FOUND');    // 삭제된 피드백은 처리 불가
  expect(await x.remove(id, 'b'), 404, 'NOT_FOUND');

  const other = (await x.submit(r.id, 'b')).data.id;
  expect(await x.status(other, 'a', 'REVIEWING'), 200);
  const before = f.snapshot();
  expect(await x.edit(other, 'b', '검토 중에 고침'), 409, 'INVALID_STATE');   // 11장: 검토 중 본문 수정
  expect(await x.remove(other, 'b'), 409, 'INVALID_STATE');
  assert.deepEqual(f.snapshot(), before);
});

test('허용되지 않은 상태 전이는 409: 검토 중 → 접수 없음, 반영 완료는 끝 상태 (#10)', async (t) => {
  const { f, x, r } = await setup(t);
  const id = (await x.submit(r.id, 'b')).data.id;
  expect(await x.status(id, 'a', 'APPLIED'), 409, 'INVALID_STATE');   // 접수 → 반영 완료 건너뛰기
  expect(await x.status(id, 'a', 'ON_HOLD'), 409, 'INVALID_STATE');
  expect(await x.status(id, 'a', 'REVIEWING'), 200);
  expect(await x.status(id, 'a', 'REVIEWING'), 409, 'INVALID_STATE'); // 같은 상태로 다시
  expect(await x.status(id, 'a', 'APPLIED'), 200);
  const before = f.snapshot();
  for (const status of ['REVIEWING', 'ON_HOLD']) expect(await x.status(id, 'a', status), 409, 'INVALID_STATE');
  assert.deepEqual(f.snapshot(), before);
});

test('반영 보류 → 재검토 → 반영 완료, 메모는 검토 중에만 수정 (#9·#27)', async (t) => {
  const { f, x, r } = await setup(t);
  const id = (await x.submit(r.id, 'b')).data.id;
  expect(await x.memo(id, 'a', '접수 상태 메모'), 409, 'INVALID_STATE');   // 접수에서는 메모 불가
  expect(await x.status(id, 'a', 'REVIEWING'), 200);
  expect(await x.memo(id, 'a', '우선순위 낮음'), 200);
  expect(await x.status(id, 'a', 'ON_HOLD'), 200);
  expect(await x.memo(id, 'a', '보류 중 수정'), 409, 'INVALID_STATE');      // 결정 후 고정
  expect(await x.status(id, 'a', 'REVIEWING'), 200);                       // 재검토
  expect(await x.memo(id, 'a', '다음 버전에서 반영'), 200);                 // 다시 수정 가능
  expect(await x.status(id, 'a', 'APPLIED'), 200);
  const before = f.snapshot();
  expect(await x.memo(id, 'a', '반영 후 수정'), 409, 'INVALID_STATE');      // 11장: 반영 완료 메모 수정
  assert.deepEqual(f.snapshot(), before);
  assert.equal((await x.get(id, 'b')).data.recruiterMemo, '다음 버전에서 반영');
  assert.deepEqual((await x.history(id, 'a')).data.map((h) => h.toStatus),
    ['RECEIVED', 'REVIEWING', 'ON_HOLD', 'REVIEWING', 'APPLIED']);
});

test('메모를 빈 문자열로 보내면 지운다', async (t) => {
  const { x, r } = await setup(t);
  const id = (await x.submit(r.id, 'b')).data.id;
  expect(await x.status(id, 'a', 'REVIEWING'), 200);
  expect(await x.memo(id, 'a', '임시 메모'), 200);
  const cleared = await x.memo(id, 'a', '');
  expect(cleared, 200);
  assert.equal(cleared.data.recruiterMemo, null);
});

test('글 종료 후: 새 제출과 테스터 수정·삭제는 거절, 모집자 처리는 허용 (#18·#22, 11장)', async (t) => {
  const { f, x, r } = await setup(t);
  const id = (await x.submit(r.id, 'b')).data.id;
  expect(await x.close(r.id, 'a'), 200);
  const before = f.snapshot();
  expect(await x.submit(r.id, 'b'), 409, 'RECRUITMENT_CLOSED');
  expect(await x.edit(id, 'b', '종료 후 수정'), 409, 'RECRUITMENT_CLOSED');
  expect(await x.remove(id, 'b'), 409, 'RECRUITMENT_CLOSED');
  assert.deepEqual(f.snapshot(), before);
  expect(await x.status(id, 'a', 'REVIEWING'), 200);
  expect(await x.memo(id, 'a', '종료 후에도 검토'), 200);
  expect(await x.status(id, 'a', 'ON_HOLD'), 200);
  expect(await x.status(id, 'a', 'REVIEWING'), 200);
  expect(await x.status(id, 'a', 'APPLIED'), 200);
});

test('없는 대상 404, 잘못된 ID 400', async (t) => {
  const { x } = await setup(t);
  expect(await x.submit(9999, 'b'), 404, 'NOT_FOUND');
  expect(await x.list(9999, 'b'), 404, 'NOT_FOUND');
  expect(await x.get(9999, 'b'), 404, 'NOT_FOUND');
  expect(await x.get('abc', 'b'), 400, 'BAD_INPUT');
});

test('처리 도중 오류: 상태 변경 중 이력 저장이 실패하면 피드백 상태·이력 모두 원래대로', async (t) => {
  const { f, x, r } = await setup(t);
  const id = (await x.submit(r.id, 'b')).data.id;
  const before = f.snapshot();
  f.db.exec(`CREATE TRIGGER inject_fail BEFORE INSERT ON status_history
    WHEN NEW.feedback_id IS NOT NULL BEGIN SELECT RAISE(ABORT, 'TEST_INJECTED_FAILURE'); END`);
  await quietly(async () => {
    expect(await x.status(id, 'a', 'REVIEWING'), 500, 'INTERNAL_ERROR');
    expect(await x.remove(id, 'b'), 500, 'INTERNAL_ERROR');
    expect(await x.submit(r.id, 'b', '새 피드백'), 500, 'INTERNAL_ERROR');  // 피드백 행도 남지 않아야 한다
  });
  assert.deepEqual(f.snapshot(), before);
  f.db.exec('DROP TRIGGER inject_fail');
  expect(await x.status(id, 'a', 'REVIEWING'), 200);
});
