// 4단계: 모집글 검색·정렬·필터·페이지(9장 #15, 가정 A11), 내 활동(#16), 계획서 11장 정상 처리 시나리오 전체
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, inMs, HOUR, DAY } from './helpers.js';

const expect = (r, status, code) => {
  assert.equal(r.status, status, JSON.stringify(r.data));
  if (code) assert.equal(r.data.code, code);
};
const list = (f, query = '') => f.request(`/api/recruitments${query}`);
const titles = (r) => r.data.items.map((x) => x.title);

test('검색: 제목 또는 게임명에 포함, 대소문자 무시, 앞뒤 공백 무시', async (t) => {
  const f = await fixture(t);
  await f.create('a', { title: '알파 테스트', gameName: 'Dungeon Runner' });
  await f.create('a', { title: '던전 보스 밸런스', gameName: '스타 팜' });
  await f.create('a', { title: '퍼즐 UI 테스트', gameName: '블록 정원' });

  assert.deepEqual(titles(await list(f, `?search=${encodeURIComponent('던전')}`)), ['던전 보스 밸런스']);          // 제목
  assert.deepEqual(titles(await list(f, `?search=${encodeURIComponent('  dungeon ')}`)), ['알파 테스트']);       // 게임명, 대소문자·공백
  assert.deepEqual(titles(await list(f, `?search=${encodeURIComponent('테스트')}`)), ['퍼즐 UI 테스트', '알파 테스트']);
  const r = await list(f, '?search=');
  assert.equal(r.data.meta.totalCount, 3);                                                                      // 빈 검색어는 전체
});

test('검색: 결과 없음은 빈 목록과 1페이지, %·_는 글자 그대로 찾음', async (t) => {
  const f = await fixture(t);
  await f.create('a', { title: '할인 50% 이벤트 테스트' });
  await f.create('a', { title: '일반 테스트' });
  await f.create('a', { title: 'snake_case 게임' });

  const none = await list(f, `?search=${encodeURIComponent('없는 게임')}`);
  expect(none, 200);
  assert.deepEqual(none.data.items, []);
  assert.deepEqual([none.data.meta.totalCount, none.data.meta.totalPages, none.data.meta.page, none.data.meta.hasNext], [0, 1, 1, false]);
  assert.deepEqual(titles(await list(f, `?search=${encodeURIComponent('%')}`)), ['할인 50% 이벤트 테스트']);
  assert.deepEqual(titles(await list(f, '?search=_')), ['snake_case 게임']);
});

test('검색어가 100자를 넘으면 400', async (t) => {
  const f = await fixture(t);
  expect(await list(f, `?search=${'가'.repeat(101)}`), 400, 'BAD_INPUT');
  expect(await list(f, `?search=${'가'.repeat(100)}`), 200);
});

test('정렬: 마감 임박순은 신청받는 글을 마감 가까운 순으로 먼저, 마감 지난 글·종료 글은 뒤로. 잘못된 값은 최신순', async (t) => {
  const f = await fixture(t);
  await f.create('a', { title: '7일 뒤', applyDeadline: inMs(7 * DAY) });
  await f.create('a', { title: '1일 뒤', applyDeadline: inMs(DAY) });
  const passed = await f.create('a', { title: '마감 지남', applyDeadline: inMs(2 * DAY) });
  f.db.prepare('UPDATE recruitments SET apply_deadline = ? WHERE id = ?').run(inMs(-HOUR), passed.id);
  const closed = await f.create('a', { title: '종료됨', applyDeadline: inMs(2 * HOUR) });
  expect(await f.request(`/api/recruitments/${closed.id}/close`, { token: f.users.a.token, method: 'POST' }), 200);
  await f.create('a', { title: '3일 뒤', applyDeadline: inMs(3 * DAY) });

  const deadline = await list(f, '?sort=deadline');
  assert.deepEqual(titles(deadline).slice(0, 3), ['1일 뒤', '3일 뒤', '7일 뒤']);
  assert.deepEqual(titles(deadline).slice(3).sort(), ['마감 지남', '종료됨'].sort());
  assert.equal(deadline.data.meta.sort, 'deadline');

  const fallback = await list(f, '?sort=views');
  assert.equal(fallback.data.meta.sort, 'latest');
  assert.deepEqual(titles(fallback), ['3일 뒤', '종료됨', '마감 지남', '1일 뒤', '7일 뒤']);
});

test('필터: ‘신청 가능한 글만’은 종료·마감 지남·정원 찬 글을 뺀다 (#15)', async (t) => {
  const f = await fixture(t);
  await f.create('a', { title: '신청 가능' });
  const closed = await f.create('a', { title: '종료' });
  expect(await f.request(`/api/recruitments/${closed.id}/close`, { token: f.users.a.token, method: 'POST' }), 200);
  const passed = await f.create('a', { title: '마감 지남' });
  f.db.prepare('UPDATE recruitments SET apply_deadline = ? WHERE id = ?').run(inMs(-HOUR), passed.id);
  const full = await f.create('a', { title: '정원 마감', capacity: 1 });
  const aid = (await f.request(`/api/recruitments/${full.id}/applications`, { token: f.users.b.token, method: 'POST' })).data.id;
  expect(await f.request(`/api/applications/${aid}/approve`, { token: f.users.a.token, method: 'POST' }), 200);
  const pendingOnly = await f.create('a', { title: '대기만 있음', capacity: 1 });
  expect(await f.request(`/api/recruitments/${pendingOnly.id}/applications`, { token: f.users.c.token, method: 'POST' }), 201);

  const r = await list(f, '?available=true');
  assert.deepEqual(titles(r), ['대기만 있음', '신청 가능']);         // 승인 대기는 정원을 차지하지 않는다
  assert.ok(r.data.items.every((x) => x.isAcceptingApplications));
  assert.equal(r.data.meta.available, true);
  assert.equal((await list(f, '?available=false')).data.meta.totalCount, 5);
});

test('검색 + 필터 + 마감 임박순 + 페이지를 함께 쓰고, 범위를 넘은 page는 마지막 페이지', async (t) => {
  const f = await fixture(t);
  for (let i = 1; i <= 5; i++) await f.create('a', { title: `로그라이크 ${i}`, applyDeadline: inMs(i * DAY) });
  await f.create('a', { title: '퍼즐 1', applyDeadline: inMs(HOUR * 2) });
  const r = await list(f, `?search=${encodeURIComponent('로그라이크')}&available=1&sort=deadline&limit=2&page=99`);
  expect(r, 200);
  assert.deepEqual([r.data.meta.page, r.data.meta.totalPages, r.data.meta.totalCount, r.data.meta.hasNext], [3, 3, 5, false]);
  assert.deepEqual(titles(r), ['로그라이크 5']);
  const first = await list(f, `?search=${encodeURIComponent('로그라이크')}&sort=deadline&limit=2`);
  assert.deepEqual(titles(first), ['로그라이크 1', '로그라이크 2']);
});

test('내 활동: 내가 올린 글·내 신청·내 피드백, 다른 사람 것은 섞이지 않고 삭제한 피드백은 빠짐 (#16)', async (t) => {
  const f = await fixture(t);
  const mine = await f.create('a', { title: 'A의 글' });
  await f.create('c', { title: 'C의 글' });
  const aid = (await f.request(`/api/recruitments/${mine.id}/applications`, { token: f.users.b.token, method: 'POST' })).data.id;
  expect(await f.request(`/api/applications/${aid}/approve`, { token: f.users.a.token, method: 'POST' }), 200);
  const submit = (content) => f.request(`/api/recruitments/${mine.id}/feedbacks`, { token: f.users.b.token, method: 'POST', body: { content } });
  expect(await submit('남길 피드백'), 201);
  const gone = (await submit('지울 피드백')).data.id;
  expect(await f.request(`/api/feedbacks/${gone}`, { token: f.users.b.token, method: 'DELETE' }), 204);

  for (const path of ['/api/me/recruitments', '/api/me/applications', '/api/me/feedbacks']) expect(await f.request(path), 401, 'TOKEN_REQUIRED');
  assert.deepEqual((await f.request('/api/me/recruitments', { token: f.users.a.token })).data.map((r) => r.title), ['A의 글']);
  assert.deepEqual((await f.request('/api/me/applications', { token: f.users.b.token })).data.map((a) => [a.recruitmentTitle, a.status]), [['A의 글', 'APPROVED']]);
  const feedbacks = (await f.request('/api/me/feedbacks', { token: f.users.b.token })).data;
  assert.deepEqual(feedbacks.map((fb) => [fb.recruitmentTitle, fb.content, fb.status]), [['A의 글', '남길 피드백', 'RECEIVED']]);
  assert.deepEqual((await f.request('/api/me/feedbacks', { token: f.users.c.token })).data, []);
});

test('11장 정상 처리: A 글에 B 신청 → A 승인 → B 피드백 → A 검토 → 반영 완료, 화면 재조회와 DB가 일치', async (t) => {
  const f = await fixture(t);
  const a = f.users.a.token;
  const b = f.users.b.token;
  const r = await f.create('a', { capacity: 2 });
  const aid = (await f.request(`/api/recruitments/${r.id}/applications`, { token: b, method: 'POST' })).data.id;
  expect(await f.request(`/api/applications/${aid}/approve`, { token: a, method: 'POST' }), 200);
  const fid = (await f.request(`/api/recruitments/${r.id}/feedbacks`, { token: b, method: 'POST', body: { content: '점프 키 입력이 늦습니다.' } })).data.id;
  expect(await f.request(`/api/feedbacks/${fid}/status`, { token: a, method: 'POST', body: { status: 'REVIEWING' } }), 200);
  expect(await f.request(`/api/feedbacks/${fid}/memo`, { token: a, method: 'PUT', body: { memo: '입력 버퍼를 늘렸습니다.' } }), 200);
  expect(await f.request(`/api/feedbacks/${fid}/status`, { token: a, method: 'POST', body: { status: 'APPLIED' } }), 200);

  // 화면이 다시 불러오는 API 응답
  const detail = (await f.request(`/api/recruitments/${r.id}`)).data;
  const myApp = (await f.request(`/api/recruitments/${r.id}/my-application`, { token: b })).data.application;
  const myFb = (await f.request(`/api/feedbacks/${fid}`, { token: b })).data;
  // DB 직접 조회
  const s = f.snapshot();
  assert.deepEqual([detail.approvedCount, myApp.status], [1, 'APPROVED']);
  assert.deepEqual([s.applications[0].status, s.feedbacks[0].status, s.feedbacks[0].recruiter_memo], ['APPROVED', 'APPLIED', '입력 버퍼를 늘렸습니다.']);
  assert.deepEqual([myFb.status, myFb.recruiterMemo], [s.feedbacks[0].status, s.feedbacks[0].recruiter_memo]);
  // 상태전이도 순서대로 이력이 남음: 신청 2행 + 피드백 3행
  assert.deepEqual(s.status_history.map((h) => [h.application_id ? '신청' : '피드백', h.from_status, h.to_status]), [
    ['신청', null, 'PENDING'], ['신청', 'PENDING', 'APPROVED'],
    ['피드백', null, 'RECEIVED'], ['피드백', 'RECEIVED', 'REVIEWING'], ['피드백', 'REVIEWING', 'APPLIED'],
  ]);
});
