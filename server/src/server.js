// 출처: 과제 2 src/server.js (비밀키 파일 생성·검증, PORT 검증, 종료 시 DB 닫기)
// 변경: HOST 환경변수(외부 접속, 충돌 C10), 시연 데이터 옵션
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb, defaultDbPath } from './db.js';
import { createApp } from './app.js';
import { seedDemo } from './seed.js';

const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
mkdirSync(dataDir, { recursive: true });

let secret = process.env.JWT_SECRET;
if (!secret) {
  const keyPath = fileURLToPath(new URL('../data/jwt-secret.txt', import.meta.url));
  try { secret = readFileSync(keyPath, 'utf8').trim(); }
  catch (e) {
    if (e.code !== 'ENOENT') throw e;
    secret = randomBytes(48).toString('hex');
    writeFileSync(keyPath, secret, { mode: 0o600, flag: 'wx' });
  }
}
if (secret.length < 32) throw new Error('JWT_SECRET은 32자 이상이어야 합니다.');

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT는 1~65535 정수여야 합니다.');
const host = process.env.HOST || '127.0.0.1';

const db = openDb(process.env.DB_PATH || defaultDbPath);
if (process.env.SEED_DEMO !== 'false' && seedDemo(db)) console.log('시연용 계정과 모집글을 넣었습니다.');

const server = createApp({ db, secret }).listen(port, host, () => {
  console.log(`게임 테스트 모집 서비스: http://${host}:${port}`);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => { db.close(); process.exit(0); }));
