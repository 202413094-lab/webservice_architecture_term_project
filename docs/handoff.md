# 인계서 — 게임 테스트 모집·피드백 관리 웹서비스 (0단계 완료 시점)

작성: 2026-12-03 · 작업 기간: 2026-11-28 · 작성자: Claude (Claude Code)
읽는 사람: 프로젝트 소유자(장환희), 이후 작업을 이어받을 다른 AI(GPT 등)

> **이어받는 AI에게:** 이 문서만으로 지금까지의 맥락을 알 수 있게 썼다. 다만 원본은 저장소의 `docs/` 파일들이다. 내용이 다르면 **`docs/plan.md` > 이 인계서 > 그 외** 순서로 따른다. 계획서가 교수님 안내문과 충돌하면 안내문을 따른다는 것도 계획서 1장에 적혀 있다.

---

## 1. 프로젝트 한눈에 보기

| 항목 | 내용 |
| --- | --- |
| 서비스 | 게임 개발자가 테스트 모집글을 올리고 참가자를 승인하면, 승인된 테스터가 피드백을 내고 개발자가 검토·반영 결과를 기록 |
| 핵심 흐름 | 모집글 작성 → 참가 신청 → 승인 → 피드백 작성 → 처리 상태 변경 |
| 기술 | Vue 3 + Vite / Node.js + Express 5 / SQLite(`node:sqlite`) / JWT |
| 테스트 도구 | `node:test` (추가 의존성 없음) |
| 배포 | JCloud (다른 컴퓨터에서 접속 가능해야 함) |
| 마감 | 2026-12-18 23:59 KST |
| 배점 | 문제 정의·설계 20 · 핵심 기능 30 · 예외 처리·테스트 20 · 배포·문서화 10 · 시연·코드 이해 20 |
| 금지 | 기존 과제의 이름·화면만 바꾼 결과물. 피드백 흐름이 새로 설계한 부분임을 보고서에서 보여야 함 |

## 2. 현재 위치

- **저장소:** `C:\Users\user\OneDrive\바탕 화면\웹서비스 설계 텀프로젝트`, 원격 https://github.com/202413094-lab/webservice_architecture_term_project
- **브랜치:** `main`(3단계까지 합쳐짐, PR #3), `stage4-search-activity`(4단계 작업)
- **진행 단계 (2026-12-05):** 1~3단계 완료·`main`에 합침. **4단계(검색·정렬·필터, 내 활동, 11장 검증) 구현과 확인 완료** — 서버 자동화 테스트 55개 통과, 계획서 11장 ‘실제 결과’ 전부 작성. 결과는 [stage4-result.md](stage4-result.md). **구현 단계는 모두 끝났고** 5단계(배포)는 시작 전.
- **커밋하지 않은 파일:** `docs/diagrams/`(보고서용 상태전이도 3개·ERD). 사용자가 커밋을 미뤘다.

커밋 이력은 `git log --oneline --all`로 확인한다.

## 3. 파일 지도

| 경로 | 내용 | 언제 읽나 |
| --- | --- | --- |
| `docs/plan.md` | **기준 문서.** 요구사항, 확정 정책 31개, 상태전이도 3개, 데이터 설계, 검증 시나리오, 보고서·제출 체크리스트 | 항상 먼저 |
| `docs/stage0-survey.md` | 기존 과제·실습 코드 조사 결과, 충돌 12개(C1~C12), 가정 14개(A1~A14), 재사용 파일 경로표 | 기존 코드를 가져올 때, API·컬럼 이름을 정할 때 |
| `server/src/schema.sql` | 5개 테이블 DDL + 인덱스 + 보조 트리거 8개. 서버가 시작할 때 읽어 적용 (1단계에서 `docs/`에서 옮김) | 스키마를 바꿀 때 |
| `server/`, `client/` | 1단계 구현 코드. 실행 방법은 루트 `README.md` | 구현을 이어갈 때 |
| `docs/stage1-result.md` ~ `docs/stage4-result.md` | 단계별 구현 내용, 재사용 구분, 검증 결과, 새 가정 | 보고서 03·04장 쓸 때 |
| `docs/ai-log.md` | AI 활용 기록 (계획서 10장) | 보고서 05장 쓸 때 |
| `docs/schema.md` | 계획서 규칙 → DB 제약/서비스 검사 대응표, 충돌 재판정, 계획서 문구 해석 질문 Q1~Q5 | 서비스 검사 코드를 쓸 때 |
| `.gitignore` | node_modules, .env, SQLite 파일, dist, 기존 과제 사본 3개 폴더 제외 | — |
| `Jang_homeWork01_…-main/`, `homeWork02_…-main/`, `homeWork_…_week09-main/` | 참고용 기존 과제 사본. **git에서 제외됨** | 코드를 가져올 때만 |

## 4. 지금까지 한 일 (시간 순)

1. **기존 코드 위치 찾기.** 사용자 PC에서 과제·실습 저장소 4개를 찾았다 (5장 표).
2. **코드 읽기.** 인증, CRUD, 신청·승인, 검색·페이지, 테스트 코드를 모두 읽었다.
3. **과제 2 테스트 실행.** `OneDrive/Documents/GitHub/homeWork02_Web_service_architecture`에서 `npm test` 4/4, `npm run test:assignment` 32/32 통과 (Node v24.15.0). 바탕화면 사본과 GitHub 클론은 줄바꿈만 다르고 내용 동일.
4. **세션을 프로젝트 폴더로 이동**하고 `docs/plan.md`(사용자 Downloads에서 복사), `docs/stage0-survey.md` 작성.
5. **git 초기화**와 첫 커밋 (사용자 지시).
6. **스키마 DDL 초안** `docs/schema.sql` 작성.
7. **DDL 검증.** 메모리 SQLite에서 DDL을 실행하고 위반 값 34개 경우를 넣어 봄 → 모두 의도대로 막히거나 통과. 검증 스크립트는 저장소 밖 임시 파일이라 남아 있지 않다. 정식 테스트는 4단계에서 `node:test`로 새로 쓴다.
8. **대응표** `docs/schema.md` 작성, `stage0-survey.md`의 가정 A2·A6 수정.

## 5. 기존 코드 조사 요약

| 계획서 이름 | 위치 | 기술 | 무엇을 가져오나 |
| --- | --- | --- | --- |
| 실습 1 · CRUD | `OneDrive/Documents/GitHub/202413094_Jang_homework_Web Service Architecture` | Spring Boot(Java) | **코드는 안 가져옴.** 상태 코드 설계 개념만 참고 |
| 과제 1 | 프로젝트 폴더 `Jang_homeWork01_…-main/…` | Vue+Vite, Express, sql.js, JWT | Vue 화면 구조, `api.js`(Bearer·401 처리), JWT 검증(만료/변조 구분), `assertOwner`, 입력 필드 화이트리스트 |
| 실습 2 (9주차) | 프로젝트 폴더 `homeWork_…_week09-main/…` | Express, 메모리 배열 | 정렬 키 화이트리스트, page 보정, `{items, meta}` 응답 형식, 디바운스·AbortController. SQL로 다시 작성 |
| 과제 2 | 프로젝트 폴더 `homeWork02_…-main/…` | Express, **node:sqlite**, JWT, **node:test** | **가장 많이 가져옴.** `db.js`, `errors.js`, `repository.js`(SQL·정책 분리), 신청·승인 서비스 골격, 테스트 `fixture`(임시 DB·snapshot 비교·트리거로 실패 주입) |

파일 단위 재사용 경로는 `docs/stage0-survey.md` 5장에 있다.

## 6. 계획서와 기존 코드의 충돌 (계획서를 따름)

| # | 기존 코드 | 처리 |
| --- | --- | --- |
| C1 | 과제 2 `role` 컬럼 | 제거. 권한은 모집글 작성자 여부·승인 여부로 판단 |
| C2 | 과제 2는 취소 후 재신청 불가 | 취소한 사람만 재신청 허용, 같은 행을 PENDING으로 되돌림 |
| C3 | 과제 2 승인은 정원 검사를 트랜잭션 밖에서 함 | `BEGIN IMMEDIATE` 안에서 검사 |
| C4 | 과제 2 승인 취소·자동 승급 | 가져오지 않음 |
| C5 | 상태 `REVOKED` | 제거, `REJECTED` 추가 |
| C6 | 회원가입 없음 | 새로 작성 |
| C7 | 과제 1 sql.js | node:sqlite 사용. **⚠ JCloud에서 Node 22.13 이상을 못 쓰면 기술 결정을 바꿔야 함** |
| C8 | 과제 1은 무조건 행 삭제 | 신청 기록이 있으면 삭제 거절, 종료로 비활성화 |
| C9 | 과제 2 이력은 신청 전용 | 신청·피드백 공용 이력 테이블 |
| C10 | `127.0.0.1`에만 바인딩 | `HOST` 환경변수 추가 |
| C11 | 과제 2 `public/` 폴더 누락(화면 JS 없음) | 과제 2 화면은 안 씀, 과제 1 Vue에서 출발 |
| C12 | 실습 2 검색 대상·정렬 키가 다름 | 계획서대로: 검색 제목+게임명, 정렬 최신순·마감 임박순, ‘신청 가능한 글만’ 필터 |

**판정:** 계획서 정책을 바꿔야 하는 충돌은 없음. C7만 JCloud 환경에 따라 조건부.

## 7. Claude가 정한 가정 (계획서 9장 #8에서 위임받은 범위)

모두 가정이며, 바꾸면 `docs/stage0-survey.md` 4장을 함께 고친다.

| # | 항목 | 가정 |
| --- | --- | --- |
| A1 | 구조 | `server/`(Express) + `client/`(Vue) + `docs/`. 배포 시 Express가 `client/dist`를 서빙해 **같은 서버·포트**. 화면은 상대경로 `/api`만 호출 |
| A2 | 저장소 위치 | 프로젝트 폴더 자체가 저장소 최상위. 기존 과제 사본은 `.gitignore`로 제외 |
| A3 | Node | 24.x (과제 2의 버전 검사 스크립트 재사용) |
| A4 | 로그인 | 이메일 로그인 + 닉네임 표시 |
| A5 | JWT | HS256, iss/aud 검사, 만료 2시간, 프론트는 sessionStorage에 보관 |
| A6 | 이력 테이블 | `status_history` 하나. `application_id`·`feedback_id` FK 중 정확히 하나만 채움 |
| A7 | 상태값 | 모집글 `OPEN/CLOSED` · 신청 `PENDING/APPROVED/REJECTED/CANCELLED` · 피드백 `RECEIVED/REVIEWING/APPLIED/ON_HOLD/DELETED` |
| A8 | 이름 규칙 | 테이블 `users, recruitments, applications, feedbacks, status_history`, 컬럼 snake_case, API 응답 camelCase |
| A9 | 오류 응답 | `{code, message}`. 400 `BAD_INPUT` / 401 `TOKEN_REQUIRED·INVALID_TOKEN·TOKEN_EXPIRED` / 403 `FORBIDDEN` / 404 `NOT_FOUND` / 409 `INVALID_STATE·ALREADY_APPLIED·CAPACITY_FULL·DEADLINE_PASSED·HAS_APPLICATIONS·RECRUITMENT_CLOSED` / 500 `INTERNAL_ERROR` |
| A10 | API 경로 | 상태 변경은 `POST /api/<대상>/:id/<동작>` 형식. 전체 목록은 `stage0-survey.md` A10 |
| A11 | 목록 쿼리 | `GET /api/recruitments?search=&sort=latest|deadline&available=true&page=&limit=` → `{items, meta}` |
| A12 | 시각 | ISO 8601 UTC 문자열로 저장, 화면은 KST |
| A13 | 테스트 | `node:test` + 과제 2 fixture 방식 |
| A14 | 비밀번호 | 8~72자, scrypt(salt 16B, key 64B) |
| A15 | 거절 사유 | 공백 제거 후 1~200자, 필수. `applications.reject_reason`과 이력 `reason`에 같은 값 기록 |

A9의 409 코드에 `DEADLINE_LOCKED`(마감 지난 글의 마감 수정, #29)를 추가한다.

## 8. 스키마 요약 (`server/src/schema.sql`)

| 테이블 | 핵심 제약 |
| --- | --- |
| `users` | `email UNIQUE`, 소문자 CHECK, role 없음 |
| `recruitments` | 필수 6개 NOT NULL+길이 CHECK, `capacity` 정수 1~1000, 마감 UTC 형식 CHECK, `status IN (OPEN,CLOSED)`, `closed_at`과 status 일치 CHECK |
| `applications` | `UNIQUE(recruitment_id,user_id)`, 상태 CHECK, `recruitment_id FK ON DELETE RESTRICT` (신청이 있으면 글 삭제 불가), `reject_reason`은 거절 상태일 때만 필수 (#30) |
| `feedbacks` | 복합 FK `(recruitment_id, author_id) → applications`, 상태 CHECK, 접수 상태엔 메모 금지 CHECK, 여러 건 허용(UNIQUE 없음) |
| `status_history` | FK 두 개 중 정확히 하나 CHECK, 대상별 상태값 CHECK, `from ≠ to` |

**보조 트리거 8개** (서비스가 먼저 409로 거르고, 빠졌을 때만 동작 → 500): 종료 글 재개방 금지, 정원 < 승인 수로 수정 금지, 마감 지난 글의 마감 일시 변경 금지(#29), 본인 글 신청 금지, 정원 초과 승인 금지, 승인 되돌리기 금지, 승인 테스터만 피드백, 종료 글 피드백 금지.

**DB에 넣을 수 없어 서비스에서 검사할 것:** 현재 시각 비교(신청·승인 마감, 마감 수정), 요청자 권한, 상태 전이 순서(예: 검토 중→접수 금지, 보류→검토 중 허용), 메모 고정, 트랜잭션 경계.

## 9. 사용자 결정 (2026-12-03)과 남은 확인 사항

스키마 작성 중 나온 Q1~Q4를 사용자가 정했고, 계획서 9장 #28~#31과 11장 검증 항목 6개로 옮겼다.

| # | 결정 | 계획서 |
| --- | --- | --- |
| Q1 | 마감 수정은 오늘 날짜라도 현재 시각보다 뒤면 허용 | #28 |
| Q2 | 마감 시각이 지나면 마감 일시를 잠금(연장으로 신청 재개방 금지). 마감 전에는 연장 포함 자유 | #29 |
| Q3 | 모집자가 신청을 거절할 때 사유를 입력(필수)하고 신청자에게 보여 줌. 글 종료 일괄 거절은 사유 ‘모집 종료’ | #30 |
| Q4 | 취소 후 재신청 때 신청 조건을 다시 검사해 어긋나면 거절 | #31 |

**남은 확인:** JCloud의 Node 버전(22.13 이상인지)과 열 수 있는 포트 (C7). 서버는 `HOST`·`PORT` 환경변수로 바꿀 수 있게 해 두었다.

## 10. 다음 할 일

1. 4단계 브랜치 `stage4-search-activity`를 커밋·`main`에 합칠지 사용자에게 확인.
2. **5단계 (JCloud 배포):** 사용자가 JCloud의 Node 버전(22.13 이상 필요)과 접속 방법을 알려 줘야 시작할 수 있다. `HOST=0.0.0.0`, `JWT_SECRET` 설정, `client` 빌드 후 `server` 실행. 넘어가는 기준: 다른 컴퓨터에서 로그인부터 처리 결과까지 재현, 배포 API 호출 확인.
3. JCloud Node 버전 확인, GitHub 저장소 공개 범위·교수님 열람 권한 확인.
4. 매 단계 **AI 활용 기록** `docs/ai-log.md`에 추가.

구현 순서 전체(0~6단계, 목표일 12/1~12/17)는 `docs/plan.md` 10장에 있다. 2단계는 목표일(12/4)에, 3·4단계는 12/5에 끝났다(목표일 12/8·12/11보다 앞섬). 5단계 목표일은 12/13이다.

## 11. 이어받는 AI를 위한 작업 원칙

- 계획서가 기준이다. 기존 코드와 충돌하면 계획서를 따르고, 새로 정한 값은 “가정”으로 문서에 남긴다.
- 사용자가 단계 진행을 직접 통제한다. 지시 없이 다음 단계로 넘어가지 않는다.
- 상태 변경 API는 항상 **인증 → 권한 → 상태·조건 → 저장** 순서로 검사하고, 상태 변경과 이력 기록은 한 트랜잭션으로 묶는다.
- 기존 과제 사본 폴더는 참고용이다. 그대로 복사해 커밋하지 않는다(“이름만 바꾼 결과물” 위험).
- 보고서 3장에서 “가져온 것 / 바꾼 것 / 새로 만든 것”을 구분해야 하므로, 파일을 만들 때 출처를 기록해 둔다.
- 커밋 메시지는 한국어로, `docs:` 같은 접두어를 붙여 왔다.

## 12. 자주 쓸 명령 (PowerShell, 프로젝트 폴더 기준)

```powershell
git status --short
```

```powershell
git log --oneline
```

과제 2 테스트를 다시 돌려 볼 때 (node_modules가 설치된 GitHub 클론에서):

```powershell
cd "$env:USERPROFILE\OneDrive\Documents\GitHub\homeWork02_Web_service_architecture"; npm run test:assignment
```
