# 스키마 초안 — 규칙과 제약조건 대응표

2026-11-28 · DDL: [server/src/schema.sql](../server/src/schema.sql) (1단계에서 docs/에서 옮김, 서버가 이 파일을 직접 읽음) · 기준: [plan.md](plan.md) 8장·9장 · 가정: [stage0-survey.md](stage0-survey.md) 4장

## 1. 검사 위치를 나누는 기준

| 위치 | 맡는 규칙 | 실패 시 응답 |
| --- | --- | --- |
| **DB 제약** (UNIQUE · CHECK · FK) | 한 행 안에서 항상 참이어야 하는 값, 행 사이의 존재 관계 | 서비스가 먼저 거르므로 정상 경로에서는 발생하지 않음. 발생하면 500 |
| **보조 트리거** | 다른 행을 세어야 하는 불변식(정원, 승인 테스터, 종료 후 재개방) | 위와 같음. 서비스 검사가 빠졌을 때의 최종 방어 |
| **서비스** | 누가(권한), 현재 시각과의 비교(마감), 상태 전이 순서, 트랜잭션 경계 | 400/401/403/404/409와 사유 |

CHECK는 같은 행의 현재 값만 볼 수 있다. 그래서 “이전 상태 → 새 상태” 순서, “현재 시각 이후”, “누가 요청했는가”는 서비스에서 검사한다. 예외로 마감 잠금(#29)은 트리거에서 `strftime('now')`로 현재 시각을 비교한다. 서버 검사 순서는 계획서 8장대로 인증 → 권한 → 상태·조건 → 저장이다.

## 2. 규칙 → 제약조건 대응

“검증” 열은 node:sqlite(Node v24.15.0) 메모리 DB에서 DDL을 실행하고 위반 값을 넣어 본 결과다. 2026-11-28에 34개, 2026-12-03에 결정 #29·#30 반영분 9개를 더 확인했고(기존 34개도 다시 실행), 43개 경우 모두 의도대로 막히거나 통과했다. 검증 스크립트는 저장소 밖 임시 파일이며 정식 테스트는 4단계에서 `node:test`로 작성한다.

### 회원·모집글

| 계획서 규칙 | 근거 | DB 제약 | 서비스 검사 | 검증 |
| --- | --- | --- | --- | --- |
| 역할 컬럼 없음 | 4장 | `users`에 role 컬럼 없음 | 권한은 소유권·승인 여부로 판단 | — |
| 이메일 중복 가입 불가 | 2장 회원가입 | `users.email UNIQUE`, `CHECK(email = lower(trim(email)))` | 소문자로 정규화 후 409 | 막힘 |
| 비밀번호 해시 저장 | 2장 | `password_salt`·`password_hash` 길이 CHECK (평문이 들어갈 자리 없음) | scrypt 해시 | — |
| 필수값: 제목·게임명·장르·설명·정원·마감 | 9장 #7 | 6개 컬럼 `NOT NULL` + 공백·길이 CHECK | 필드별 400 사유 | 제목 공백 막힘 |
| 정원은 1 이상 정수 | 5장 | `CHECK(typeof(capacity)='integer' AND capacity BETWEEN 1 AND 1000)` | — | 0, 1.5 막힘 |
| 마감은 날짜+시각 | 9장 #6·#26 | `apply_deadline` 형식 GLOB CHECK (UTC ISO) | KST 입력 → UTC 변환 | 날짜만 막힘 |
| 상태: 진행 중 / 종료 | 4장 | `CHECK(status IN ('OPEN','CLOSED'))`, `CHECK((status='CLOSED') = (closed_at IS NOT NULL))` | — | closed_at 누락 막힘 |
| 종료한 글은 다시 열 수 없음 | 9장 #17 | 트리거 `trg_recruitment_no_reopen` | 409 `RECRUITMENT_CLOSED` | 막힘 |
| 수정·종료·삭제는 작성자만 | 8장 | `author_id FK → users` | `assertOwner` 403 | — |
| 정원은 승인 인원 이상으로만 수정 | 9장 #13 | 트리거 `trg_recruitment_capacity_floor` | 409 | 막힘 |
| 마감은 현재 시각 이후 값으로만 수정 (오늘이라도 현재 시각보다 뒤면 허용) | 9장 #13·#26·#28 | — | 서비스에서 `새 마감 > now` 비교 | — |
| 마감 시각이 지나면 마감 일시 잠금 (연장으로 신청 재개방 금지) | 9장 #29 | 트리거 `trg_recruitment_deadline_lock` (`OLD.apply_deadline <= now`이면 변경 거절) | 409 `DEADLINE_LOCKED` | 마감 지난 글 연장 막힘, 마감 전 연장·다른 항목 수정은 허용 |
| 신청 기록이 있으면 삭제 불가 (취소·거절 포함) | 9장 #24 | `applications.recruitment_id FK ON DELETE RESTRICT` | 409 `HAS_APPLICATIONS` | 막힘, 신청 없는 글은 삭제됨 |
| 종료 시 대기 신청 일괄 거절, 한 트랜잭션 | 9장 #21 | 이력 `reason` 컬럼 | `BEGIN IMMEDIATE`로 글 상태·신청 상태·이력 함께 처리 | — |

### 참가 신청

| 계획서 규칙 | 근거 | DB 제약 | 서비스 검사 | 검증 |
| --- | --- | --- | --- | --- |
| 회원·모집글 쌍당 1행 | 8장 | `UNIQUE(recruitment_id, user_id)` | 409 `ALREADY_APPLIED` | 중복 막힘 |
| 상태 4개 | 8장 | `CHECK(status IN ('PENDING','APPROVED','REJECTED','CANCELLED'))` | — | `REVOKED` 막힘 |
| 작성자는 자기 글에 신청 불가 | 9장 #12 | 트리거 `trg_application_not_author` | 403 | 막힘 |
| 진행 중·마감 전·정원 남음일 때만 신청 | 8장 | 넣지 않음 (현재 시각, 집계) | 409 `RECRUITMENT_CLOSED / DEADLINE_PASSED / CAPACITY_FULL` | — |
| 취소 후 재신청 허용, 행 1개 유지 | 9장 #2 | `UNIQUE`가 새 행을 막아 같은 행 갱신을 강제함 | `CANCELLED → PENDING`만 허용 | — |
| 재신청 때 신청 조건 재검사 | 9장 #31 | 넣지 않음 (현재 시각, 집계) | 처음 신청과 같은 검사 함수 사용, 실패하면 ‘취소’ 유지 | — |
| 거절 시 사유 필수, 신청자에게 표시 | 9장 #30 | `reject_reason` 컬럼, `CHECK((status='REJECTED') = (reject_reason IS NOT NULL))`, 공백·길이(1~200) CHECK | 사유 누락 400, 본인 신청 조회 응답에 `rejectReason` 포함, 이력 `reason`에도 같은 값 | 사유 없음·공백·대기 상태 사유 막힘 |
| 글 종료 일괄 거절은 사유 ‘모집 종료’ | 9장 #21·#30 | 위 CHECK가 사유 누락을 막음 | 종료 트랜잭션에서 자동 기록 | 저장됨 |
| 거절 후 재신청 불가 | 9장 #2 | — | `REJECTED`면 409 | — |
| 승인은 정원 안에서만 | 5장 | 트리거 `trg_application_capacity` | `BEGIN IMMEDIATE` 안에서 승인 수 확인 후 409 | 정원 초과 막힘 |
| 승인은 마감 시각 전까지 | 9장 #20 | 넣을 수 없음 (현재 시각) | 409 `DEADLINE_PASSED` | — |
| 승인은 끝 상태 (취소·이탈 불가) | 5장, 9장 #11 | 트리거 `trg_application_approved_final` | 409 `INVALID_STATE` | 막힘 |
| 승인·거절은 모집자, 취소는 본인 | 8장 | — | 403 | — |

### 피드백

| 계획서 규칙 | 근거 | DB 제약 | 서비스 검사 | 검증 |
| --- | --- | --- | --- | --- |
| 한 테스터가 여러 건 제출 | 9장 #3 | `feedbacks`에 UNIQUE 없음 | — | 2건 저장됨 |
| 같은 모집글의 승인 테스터만 제출 | 8장 | 복합 FK `(recruitment_id, author_id) → applications(recruitment_id, user_id)` + 트리거 `trg_feedback_approved_tester` | 403 | 대기 중 신청자·신청 없는 회원 모두 막힘 (트리거가 FK보다 먼저 동작) |
| 종료된 글에는 제출 불가 | 9장 #18 | 트리거 `trg_feedback_open_recruitment` | 409 `RECRUITMENT_CLOSED` | 막힘 |
| 상태 5개, 삭제는 행 보존 | 4장, 8장 | `CHECK(status IN (... ,'DELETED'))`, 삭제 API는 `UPDATE` | 목록·상세에서 `DELETED` 제외 | — |
| 본문 수정·삭제는 작성자가 접수 상태·글 종료 전에만 | 8장 | — (이전 상태 필요) | 403 / 409 | — |
| 처리 상태 변경은 모집자만, 종료 후에도 가능 | 9장 #22 | 종료 후 갱신을 막는 제약을 두지 않음 | 403 | 종료 후 `APPLIED` 처리됨 |
| 검토 중 → 접수 되돌리기 불가, 보류 → 검토 중 허용 | 9장 #9·#10 | — (전이 순서) | 허용 전이표로 검사 | — |
| 메모는 검토 중에서만 작성·수정 | 9장 #27 | `CHECK(status <> 'RECEIVED' OR recruiter_memo IS NULL)` (접수 단계 메모 금지만 DB에서) | 반영 완료·보류에서 수정 거절 | 접수 메모 막힘 |
| 조회는 작성자와 모집자만 | 9장 #14 | — | 403 | — |

### 상태 이력

| 계획서 규칙 | 근거 | DB 제약 | 서비스 검사 | 검증 |
| --- | --- | --- | --- | --- |
| 신청 또는 피드백 1 : 이력 N | 8장 | `application_id FK`, `feedback_id FK`, `CHECK((application_id IS NULL) <> (feedback_id IS NULL))` | — | 둘 다 / 둘 다 없음 막힘 |
| 누가·언제·이전 → 새 상태 | 8장 | `actor_id FK NOT NULL`, `created_at`, `from_status`(최초 NULL), `to_status NOT NULL` | — | 정상 이력 저장됨 |
| 대상에 맞는 상태값만 | — (일관성) | 대상별 상태 집합 CHECK, `from_status <> to_status` | — | 신청에 `REVIEWING` 막힘 |
| 상태 변경과 같은 트랜잭션 | 9장 #5 | — | `BEGIN IMMEDIATE … COMMIT/ROLLBACK` | 4단계 트리거 실패 주입으로 확인 |

## 3. 충돌 12개 — 계획서 정책 변경이 필요한가

[stage0-survey.md 3장](stage0-survey.md)의 C1~C12를 스키마 기준으로 다시 확인했다. 표시: **유지**는 계획서대로 기존 코드를 바꾸면 되는 것, **⚠ 정책 확인 필요**는 계획서 내용을 바꾸거나 사용자가 정해야 할 수 있는 것.

| # | 충돌 | 판정 | 스키마 반영 |
| --- | --- | --- | --- |
| C1 | 과제 2 role 컬럼 | 유지 | users에 role 없음 |
| C2 | 취소 후 재신청 | 유지 | UNIQUE 유지, 같은 행 갱신 |
| C3 | 정원 검사 위치 | 유지 | 트리거 + 서비스 `BEGIN IMMEDIATE` |
| C4 | 승인 취소·자동 승급 | 유지 | `REVOKED` 상태와 `cause_history_id` 없음 |
| C5 | 상태 이름 | 유지 | `REJECTED` 추가 |
| C6 | 회원가입 없음 | 유지 | users에 email·nickname |
| C7 | sql.js vs node:sqlite | **⚠ 조건부** | node:sqlite 기준 작성. JCloud에서 Node 22.13 이상(가정 A3은 24)을 쓸 수 없으면 계획서 2장의 기술 결정(node:sqlite)을 바꿔야 한다. 5단계 전이 아니라 **1단계 전에 JCloud Node 버전을 확인**하는 것을 권장 |
| C8 | 연관 데이터 있는 글 삭제 | 유지 | `ON DELETE RESTRICT` |
| C9 | 이력 테이블 범위 | 유지 (가정 A6 수정) | 단일 테이블에 `target_type` 대신 FK 두 개 + “정확히 하나” CHECK로 바꿈. 실제 FK 검사가 가능해짐 |
| C10 | 127.0.0.1 바인딩 | 유지 | 스키마 무관 |
| C11 | 과제 2 public/ 누락 | 유지 | 스키마 무관 |
| C12 | 검색·정렬 대상 | 유지 | 마감 임박순·신청 가능 필터용 인덱스 |

**결론:** 12개 중 계획서 정책을 바꿔야 하는 것은 없다. C7 하나만 JCloud 환경에 따라 기술 결정이 바뀔 수 있다.

## 4. 스키마를 쓰다 발견한 계획서 문구 — 2026-12-03 해결

충돌 12개에는 없지만 DDL을 쓰면서 해석이 갈린 문구다. Q1~Q4는 사용자가 정했고 계획서 9장 #28~#31로 옮겼다.

| # | 계획서 문구 | 사용자 결정 | 계획서 | 스키마 반영 |
| --- | --- | --- | --- | --- |
| Q1 | “현재 시각 이후로만 변경(오늘 포함)” | 오늘 날짜라도 현재 시각보다 뒤면 허용 | #28 | 서비스 검사 |
| Q2 | 마감이 지난 뒤 마감 수정 | 마감 시각이 지나면 마감 일시를 잠근다. 마감 전에는 연장 포함 자유 (처음 가정 ‘허용’에서 바뀜) | #29 | 트리거 `trg_recruitment_deadline_lock` |
| Q3 | “거절된 요청은 이유 표시” | 모집자가 거절할 때 사유를 붙여 신청자에게 보여 줌 (처음 가정 ‘서버 거절 사유’에서 바뀜) | #30 | `applications.reject_reason` + CHECK |
| Q4 | 취소 후 재신청 시 정원이 찬 경우 | 신청 조건을 다시 검사해 거절 | #31 | 서비스 검사 |
| Q5 | 9장 #25 “작성자 화면에서도 숨김(가정)” | 계획서 가정 그대로 | #25 | — |

**새 가정 A15:** 거절 사유는 앞뒤 공백 제거 후 1~200자, 필수. 신청 행의 `reject_reason`과 이력의 `reason`에 같은 값을 기록한다. 과제 2의 승인 취소 사유는 5~200자였지만 “중복” 같은 짧은 사유도 허용하려고 하한을 1로 정했다.

## 5. 스키마에 넣지 않은 것

- 모집글 상태 변경 이력: 계획서 8장의 이력 대상은 신청·피드백뿐이다. 모집글은 `closed_at`으로 종료 시각만 남긴다.
- 회원 탈퇴·수정: 계획서 범위 밖. 모든 FK가 `RESTRICT`라 회원 행을 지울 수 없다. 보고서 01의 “구현하지 않은 기능”에 적는다.
- 트리거는 서비스 검사를 대신하지 않는다. 트리거 오류는 500으로 나가므로, 서비스가 같은 조건을 먼저 검사해 409와 사유를 돌려줘야 한다.
