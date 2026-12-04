// 1단계: 회원가입·로그인·보호 API 인증 (계획서 2장 필수 요구사항, 11장 인증 위반)
import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { fixture, PASSWORD } from './helpers.js';

const expect = (r, status, code) => {
  assert.equal(r.status, status, JSON.stringify(r.data));
  if (code) assert.equal(r.data.code, code);
};

test('회원가입: 토큰과 공개 정보만 응답, 비밀번호는 해시로 저장', async (t) => {
  const f = await fixture(t, { accounts: [] });
  const r = await f.request('/api/auth/signup', { method: 'POST', body: { email: 'New@Test.test', nickname: ' 새 회원 ', password: PASSWORD } });
  expect(r, 201);
  assert.ok(r.data.accessToken);
  assert.deepEqual(Object.keys(r.data.user).sort(), ['email', 'id', 'nickname']);
  assert.equal(r.data.user.email, 'new@test.test');
  assert.equal(r.data.user.nickname, '새 회원');
  const row = f.db.prepare('SELECT * FROM users').get();
  assert.notEqual(row.password_hash, PASSWORD);
  assert.equal(row.password_hash.length, 128);
});

test('회원가입: 같은 이메일(대소문자 무관)은 409, 행 추가 없음', async (t) => {
  const f = await fixture(t);
  const before = f.snapshot();
  expect(await f.request('/api/auth/signup', { method: 'POST', body: { email: 'A@test.test', nickname: 'x', password: PASSWORD } }), 409, 'EMAIL_TAKEN');
  assert.deepEqual(f.snapshot(), before);
});

test('회원가입: 잘못된 입력은 400, 저장 안 됨', async (t) => {
  const f = await fixture(t, { accounts: [] });
  const bodies = [
    { email: 'bad', nickname: 'x', password: PASSWORD },
    { email: 'x@test.test', nickname: '', password: PASSWORD },
    { email: 'x@test.test', nickname: 'x', password: 'short' },
    { email: 'x@test.test', nickname: 'x', password: PASSWORD, id: 1 },
  ];
  for (const body of bodies) expect(await f.request('/api/auth/signup', { method: 'POST', body }), 400, 'BAD_INPUT');
  expect(await f.request('/api/auth/signup', { method: 'POST', rawBody: '{bad json' }), 400, 'BAD_INPUT');
  assert.equal(f.snapshot().users.length, 0);
});

test('로그인: 정상, 틀린 비밀번호·없는 이메일은 같은 401', async (t) => {
  const f = await fixture(t);
  const ok = await f.request('/api/auth/login', { method: 'POST', body: { email: 'a@test.test', password: PASSWORD } });
  expect(ok, 200);
  assert.equal(ok.data.user.id, f.users.a.id);
  expect(await f.request('/api/auth/login', { method: 'POST', body: { email: 'a@test.test', password: 'wrong-password' } }), 401, 'INVALID_CREDENTIALS');
  expect(await f.request('/api/auth/login', { method: 'POST', body: { email: 'none@test.test', password: PASSWORD } }), 401, 'INVALID_CREDENTIALS');
});

test('보호 API: 토큰 없음·형식 오류·변조·만료·다른 키는 401', async (t) => {
  const f = await fixture(t);
  expect(await f.request('/api/me', { token: f.users.a.token }), 200);
  expect(await f.request('/api/me'), 401, 'TOKEN_REQUIRED');
  expect(await f.request('/api/me', { token: 'not-a-jwt' }), 401, 'INVALID_TOKEN');
  const tampered = f.users.a.token.slice(0, -2) + (f.users.a.token.endsWith('aa') ? 'bb' : 'aa');
  expect(await f.request('/api/me', { token: tampered }), 401, 'INVALID_TOKEN');
  const opts = { algorithm: 'HS256', subject: String(f.users.a.id), issuer: 'game-test-feedback', audience: 'game-test-feedback-api' };
  const expired = jwt.sign({ exp: Math.floor(Date.now() / 1000) - 10 }, f.secret, { ...opts });
  expect(await f.request('/api/me', { token: expired }), 401, 'TOKEN_EXPIRED');
  expect(await f.request('/api/me', { token: jwt.sign({}, 'x'.repeat(64), opts) }), 401, 'INVALID_TOKEN');
  const ghost = jwt.sign({}, f.secret, { ...opts, subject: '9999' });
  expect(await f.request('/api/me', { token: ghost }), 401, 'INVALID_TOKEN');
});
