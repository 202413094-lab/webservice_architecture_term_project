// 출처: 과제 2 src/db.js (openDb, PRAGMA, 파일 경로 처리)
// 변경: 스키마를 schema.sql에서 읽음, role 없는 5개 테이블, 트랜잭션 헬퍼 추가, 시연 데이터는 seed.js로 분리
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const defaultDbPath = fileURLToPath(new URL('../data/app.sqlite', import.meta.url));
const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export function openDb(path = defaultDbPath) {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(schema);
  return db;
}

export const nowIso = () => new Date().toISOString();

// 여러 행을 함께 바꾸는 작업을 한 트랜잭션으로 묶는다.
// BEGIN IMMEDIATE: 검사와 갱신 사이에 다른 연결의 쓰기가 끼지 못하게 시작부터 쓰기 잠금을 잡는다 (계획서 5장)
export function inTransaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
