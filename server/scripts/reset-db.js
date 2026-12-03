// 출처: 과제 2 scripts/reset-db.js (확인 문구 입력 후 SQLite 파일만 삭제)
// 변경: 시연 데이터 다시 넣기
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { rmSync, existsSync, statSync } from 'node:fs';
import { defaultDbPath, openDb } from '../src/db.js';
import { seedDemo } from '../src/seed.js';

const dbPath = process.env.DB_PATH || defaultDbPath;
const prompt = createInterface({ input: stdin, output: stdout });
console.log('서버를 먼저 종료하세요. 아래 DB의 모든 회원·모집글·신청·피드백을 지우고 시연 데이터를 다시 넣습니다.');
console.log(dbPath);
const answer = await prompt.question('계속하려면 RESET 입력: ');
prompt.close();
if (answer !== 'RESET') { console.log('취소했습니다.'); process.exit(0); }
if (existsSync(dbPath) && !statSync(dbPath).isFile()) throw new Error('DB_PATH는 파일이어야 합니다.');
for (const suffix of ['', '-wal', '-shm']) rmSync(dbPath + suffix, { force: true });
const db = openDb(dbPath);
if (process.env.SEED_DEMO !== 'false') seedDemo(db);
db.close();
console.log('초기화 완료. npm start로 실행하세요.');
