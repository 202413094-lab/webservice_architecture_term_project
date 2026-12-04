// 시연용 데이터. 회원이 한 명도 없을 때만 넣는다 (계획서 12장: 역할별 테스트 계정, 시연용 데이터)
// 시연 계정 비밀번호는 README에 적는 공개 테스트 값이다. 실제 비밀번호로 쓰지 않는다.
import { hashPassword } from './passwords.js';
import { inTransaction } from './db.js';

export const DEMO_PASSWORD = 'Demo!2026';
export const DEMO_ACCOUNTS = [
  { email: 'maker@demo.test', nickname: '모집자 민지' },
  { email: 'tester1@demo.test', nickname: '테스터 준호' },
  { email: 'tester2@demo.test', nickname: '테스터 서연' },
];

export function seedDemo(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0) return false;
  inTransaction(db, () => {
    const insertUser = db.prepare('INSERT INTO users (email, nickname, password_salt, password_hash) VALUES (?, ?, ?, ?)');
    const ids = DEMO_ACCOUNTS.map(({ email, nickname }) => {
      const { salt, hash } = hashPassword(DEMO_PASSWORD);
      return Number(insertUser.run(email, nickname, salt, hash).lastInsertRowid);
    });
    const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();
    const insertRecruitment = db.prepare(`INSERT INTO recruitments (author_id, title, game_name, genre, description, capacity, apply_deadline)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    insertRecruitment.run(ids[0], '로그라이크 신작 알파 테스터 모집', '던전 런너', '로그라이크',
      '첫 3층까지 플레이하고 조작감과 난이도 의견을 남겨 주세요. 플레이 시간은 약 30분입니다.', 3, inDays(7));
    insertRecruitment.run(ids[0], '퍼즐 게임 UI 사용성 테스트', '블록 정원', '퍼즐',
      '메뉴와 튜토리얼 화면을 보고 헷갈린 부분을 알려 주세요.', 2, inDays(3));
  });
  return true;
}
