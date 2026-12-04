-- 게임 테스트 모집·피드백 관리 서비스 — 스키마 초안 (0단계)
-- 2026-11-28 · 기준: docs/plan.md 8장·9장, 가정: docs/stage0-survey.md 4장
-- 대상: SQLite (node:sqlite). 연결마다 PRAGMA foreign_keys=ON 필요.
-- 시각은 모두 ISO 8601 UTC 문자열 'YYYY-MM-DDTHH:MM:SS.sssZ' (가정 A12).
-- 현재 시각과 비교하는 규칙(신청 마감 등)은 CHECK에 넣을 수 없어 서비스에서 검사한다.

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------
-- 1. users 회원 — 역할 컬럼 없음 (계획서 4장)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT    NOT NULL UNIQUE
                CHECK (email = lower(trim(email)) AND length(email) BETWEEN 3 AND 254 AND email LIKE '%_@_%'),
  nickname      TEXT    NOT NULL
                CHECK (nickname = trim(nickname) AND length(nickname) BETWEEN 1 AND 30),
  password_salt TEXT    NOT NULL CHECK (length(password_salt) = 32),   -- 16바이트 hex
  password_hash TEXT    NOT NULL CHECK (length(password_hash) = 128),  -- scrypt 64바이트 hex
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------------------------------------------------------------
-- 2. recruitments 모집글 — 진행 중(OPEN) / 종료(CLOSED)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS recruitments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title          TEXT    NOT NULL CHECK (title = trim(title) AND length(title) BETWEEN 1 AND 100),
  game_name      TEXT    NOT NULL CHECK (game_name = trim(game_name) AND length(game_name) BETWEEN 1 AND 100),
  genre          TEXT    NOT NULL CHECK (genre = trim(genre) AND length(genre) BETWEEN 1 AND 30),
  description    TEXT    NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 5000),
  capacity       INTEGER NOT NULL CHECK (typeof(capacity) = 'integer' AND capacity BETWEEN 1 AND 1000),
  apply_deadline TEXT    NOT NULL CHECK (apply_deadline GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
  status         TEXT    NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
  closed_at      TEXT,
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_recruitments_created  ON recruitments(created_at DESC, id DESC);  -- 최신순
CREATE INDEX IF NOT EXISTS idx_recruitments_deadline ON recruitments(status, apply_deadline, id); -- 마감 임박순·신청 가능 필터
CREATE INDEX IF NOT EXISTS idx_recruitments_author   ON recruitments(author_id);

-- ---------------------------------------------------------------
-- 3. applications 참가 신청 — 회원·모집글 쌍당 1행
--    승인 대기(PENDING) / 승인(APPROVED) / 거절(REJECTED) / 취소(CANCELLED)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS applications (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  recruitment_id INTEGER NOT NULL REFERENCES recruitments(id) ON DELETE RESTRICT,  -- 신청 기록이 있으면 모집글 삭제 불가
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status         TEXT    NOT NULL DEFAULT 'PENDING'
                 CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
  -- 거절 사유: 모집자가 입력(필수), 글 종료 일괄 거절은 '모집 종료' (9장 #30)
  -- 거절은 끝 상태(재신청 불가)라 신청 행에 두고, 같은 값을 이력 reason에도 기록한다
  reject_reason  TEXT    CHECK (reject_reason IS NULL OR (reject_reason = trim(reject_reason) AND length(reject_reason) BETWEEN 1 AND 200)),
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (recruitment_id, user_id),  -- 중복 신청 방지, 재신청은 같은 행을 PENDING으로 되돌림
  CHECK ((status = 'REJECTED') = (reject_reason IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_applications_user   ON applications(user_id, id DESC);         -- 내 활동
CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(recruitment_id, status);   -- 승인 수 집계

-- ---------------------------------------------------------------
-- 4. feedbacks 피드백 — 한 테스터가 한 모집글에 여러 건 (9장 #3)
--    접수(RECEIVED) / 검토 중(REVIEWING) / 반영 완료(APPLIED) / 반영 보류(ON_HOLD) / 삭제(DELETED, 행 보존)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS feedbacks (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  recruitment_id INTEGER NOT NULL REFERENCES recruitments(id) ON DELETE RESTRICT,
  author_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  content        TEXT    NOT NULL CHECK (length(trim(content)) BETWEEN 1 AND 5000),
  status         TEXT    NOT NULL DEFAULT 'RECEIVED'
                 CHECK (status IN ('RECEIVED','REVIEWING','APPLIED','ON_HOLD','DELETED')),
  recruiter_memo TEXT    CHECK (recruiter_memo IS NULL OR length(recruiter_memo) <= 1000),
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  -- 신청 기록이 있는 회원만 피드백 가능 (승인 여부는 아래 트리거와 서비스에서 검사)
  FOREIGN KEY (recruitment_id, author_id) REFERENCES applications(recruitment_id, user_id) ON DELETE RESTRICT,
  -- 접수 상태에는 메모가 없다 (메모는 검토 중부터, 9장 #27)
  CHECK (status <> 'RECEIVED' OR recruiter_memo IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_feedbacks_recruitment ON feedbacks(recruitment_id, status, id);
CREATE INDEX IF NOT EXISTS idx_feedbacks_author      ON feedbacks(author_id, id DESC);

-- ---------------------------------------------------------------
-- 5. status_history 상태 이력 — 신청 또는 피드백 1 : 이력 N
--    대상 FK 두 개 중 정확히 하나만 채운다 (가정 A6 수정)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS status_history (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER REFERENCES applications(id) ON DELETE RESTRICT,
  feedback_id    INTEGER REFERENCES feedbacks(id)    ON DELETE RESTRICT,
  actor_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  from_status    TEXT,                -- 최초 생성(신청·제출)은 NULL
  to_status      TEXT    NOT NULL,
  reason         TEXT    CHECK (reason IS NULL OR length(reason) <= 200),  -- 예: 모집 종료로 일괄 거절
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((application_id IS NULL) <> (feedback_id IS NULL)),
  CHECK (from_status IS NULL OR from_status <> to_status),
  CHECK (application_id IS NULL OR (
           to_status IN ('PENDING','APPROVED','REJECTED','CANCELLED') AND
           (from_status IS NULL OR from_status IN ('PENDING','APPROVED','REJECTED','CANCELLED')))),
  CHECK (feedback_id IS NULL OR (
           to_status IN ('RECEIVED','REVIEWING','APPLIED','ON_HOLD','DELETED') AND
           (from_status IS NULL OR from_status IN ('RECEIVED','REVIEWING','APPLIED','ON_HOLD','DELETED'))))
);

CREATE INDEX IF NOT EXISTS idx_history_application ON status_history(application_id, id) WHERE application_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_history_feedback    ON status_history(feedback_id, id)    WHERE feedback_id IS NOT NULL;

-- ---------------------------------------------------------------
-- 6. 보조 트리거 — 서비스 검사가 빠졌을 때의 최종 방어
--    서비스는 먼저 같은 조건을 검사해 409와 사유를 응답한다. 트리거까지 오면 500이 된다.
--    현재 시각 비교(신청 마감)와 상태 전이 순서는 서비스에서만 검사한다.
-- ---------------------------------------------------------------

-- 종료된 모집글은 다시 열 수 없다 (9장 #17)
CREATE TRIGGER IF NOT EXISTS trg_recruitment_no_reopen
BEFORE UPDATE OF status ON recruitments
WHEN OLD.status = 'CLOSED' AND NEW.status <> 'CLOSED'
BEGIN SELECT RAISE(ABORT, 'RECRUITMENT_CLOSED'); END;

-- 정원은 현재 승인 인원보다 작게 줄일 수 없다 (9장 #13)
CREATE TRIGGER IF NOT EXISTS trg_recruitment_capacity_floor
BEFORE UPDATE OF capacity ON recruitments
WHEN NEW.capacity < (SELECT COUNT(*) FROM applications WHERE recruitment_id = NEW.id AND status = 'APPROVED')
BEGIN SELECT RAISE(ABORT, 'CAPACITY_BELOW_APPROVED'); END;

-- 신청 마감 시각이 지나면 마감 일시를 바꿀 수 없다 (9장 #29)
-- 새 값이 현재 시각 이후인지(#28)는 서비스에서 검사한다
CREATE TRIGGER IF NOT EXISTS trg_recruitment_deadline_lock
BEFORE UPDATE OF apply_deadline ON recruitments
WHEN NEW.apply_deadline <> OLD.apply_deadline
 AND OLD.apply_deadline <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
BEGIN SELECT RAISE(ABORT, 'DEADLINE_LOCKED'); END;

-- 작성자는 자기 글에 신청할 수 없다 (9장 #12)
CREATE TRIGGER IF NOT EXISTS trg_application_not_author
BEFORE INSERT ON applications
WHEN NEW.user_id = (SELECT author_id FROM recruitments WHERE id = NEW.recruitment_id)
BEGIN SELECT RAISE(ABORT, 'SELF_APPLICATION'); END;

-- 승인 시 정원 초과 금지 (5장 정원 권장안)
CREATE TRIGGER IF NOT EXISTS trg_application_capacity
BEFORE UPDATE OF status ON applications
WHEN NEW.status = 'APPROVED' AND OLD.status <> 'APPROVED'
 AND (SELECT COUNT(*) FROM applications WHERE recruitment_id = NEW.recruitment_id AND status = 'APPROVED')
     >= (SELECT capacity FROM recruitments WHERE id = NEW.recruitment_id)
BEGIN SELECT RAISE(ABORT, 'CAPACITY_FULL'); END;

-- 승인은 끝 상태다 (5장, 9장 #11)
CREATE TRIGGER IF NOT EXISTS trg_application_approved_final
BEFORE UPDATE OF status ON applications
WHEN OLD.status = 'APPROVED' AND NEW.status <> 'APPROVED'
BEGIN SELECT RAISE(ABORT, 'APPROVED_IS_FINAL'); END;

-- 피드백 제출은 승인된 테스터만 (8장 Feedbacks)
CREATE TRIGGER IF NOT EXISTS trg_feedback_approved_tester
BEFORE INSERT ON feedbacks
WHEN (SELECT status FROM applications WHERE recruitment_id = NEW.recruitment_id AND user_id = NEW.author_id) IS NOT 'APPROVED'
BEGIN SELECT RAISE(ABORT, 'NOT_APPROVED_TESTER'); END;

-- 종료된 모집글에는 피드백을 제출할 수 없다 (9장 #18)
CREATE TRIGGER IF NOT EXISTS trg_feedback_open_recruitment
BEFORE INSERT ON feedbacks
WHEN (SELECT status FROM recruitments WHERE id = NEW.recruitment_id) = 'CLOSED'
BEGIN SELECT RAISE(ABORT, 'RECRUITMENT_CLOSED'); END;
