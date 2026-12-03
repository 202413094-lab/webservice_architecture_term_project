// 출처: 과제 2 src/auth.js·db.js의 scrypt 해시와 timingSafeEqual 비교
// 변경: 회원가입에서도 쓰도록 함수로 분리 (가정 A14: salt 16바이트, 키 64바이트)
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

// 없는 계정이어도 같은 시간이 걸리도록 가짜 해시와 비교한다 (과제 1 users.js 방식)
const dummy = hashPassword('dummy-password-for-timing');

export function verifyPassword(password, salt, hash) {
  const target = salt && hash ? { salt, hash } : dummy;
  const ok = timingSafeEqual(scryptSync(password, target.salt, 64), Buffer.from(target.hash, 'hex'));
  return Boolean(salt && hash) && ok;
}
