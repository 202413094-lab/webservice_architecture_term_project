# 0단계 — 기존 저장소 확인 결과와 재사용 계획

2026-11-28 · 기준 문서: [plan.md](plan.md) (계획서와 기존 코드가 충돌하면 계획서를 따른다)

## 1. 확인한 저장소

| 계획서 이름 | 실제 위치 | 기술 | 실행 명령 | 확인 결과 |
| --- | --- | --- | --- | --- |
| 실습 1 · CRUD | `OneDrive/Documents/GitHub/202413094_Jang_homework_Web Service Architecture` | Spring Boot (Java, Gradle) | `main()` 실행, Postman으로 `:8080/api/v1/items` | 상품 CRUD + 로깅 인터셉터 + 오류 응답. **기술 스택이 달라 코드는 가져오지 않고** 상태 코드 설계(400/404/500)만 참고 |
| 과제 1 | `웹서비스 설계 텀프로젝트/Jang_homeWork01_Web_service_architecture-main/Jang_homeWork01_…-main` | Vue 3.5 + Vite 8, Express 5.3, sql.js, jsonwebtoken | 백엔드 `cd backend-express; npm ci; npm start` (:8000) / 프론트 `cd frontend-vue; npm ci; npm run build; npm run preview` (:4173, `/api` 프록시) | JWT 게시판. 자동화 테스트 없음 |
| 실습 2 (9주차) | `웹서비스 설계 텀프로젝트/homeWork_Web_service_architecture_week09-main/…-main` | Express 5 (CommonJS), 바닐라 HTML | `npm install; node server.js` (:3000) | 인메모리 1,000건 검색·정렬·오프셋/커서 페이지. DB 없음 |
| 과제 2 | `웹서비스 설계 텀프로젝트/homeWork02_Web_service_architecture-main/…-main` (GitHub 클론 `OneDrive/Documents/GitHub/homeWork02_Web_service_architecture`와 줄바꿈만 다르고 내용 동일) | Express 5.3, **node:sqlite**, jsonwebtoken, **node:test** | `npm ci; npm start` (:3000), `npm test`, `npm run test:assignment`, `npm run test:advanced`, `npm run db:reset` | 2026-11-28 GitHub 클론에서 실행: `npm test` 4/4 통과, `npm run test:assignment` 32/32 통과 (Node v24.15.0) |

## 2. 영역별 코드 확인

### 인증
- **과제 1** `backend-express/src/auth.js`: HS256 발급(`sub, exp, iss, aud`), Bearer 파싱, 만료/변조 구분(`TOKEN_EXPIRED` / `INVALID_TOKEN`), `assertOwner(userId, authorId)` → 403. 사용자는 `users.js`에 **하드코딩된 2명**(Alice, Bob), scrypt 해시. 회원가입 없음.
- **과제 1** `frontend-vue/src/api.js`: 토큰을 **메모리에만** 보관(새로고침 시 로그아웃), 401이면 세션 해제, `canEdit(post)`로 버튼 표시.
- **과제 2** `src/auth.js`: `createAuth(db, secret)` — DB의 users 테이블에서 로그인, scrypt(64바이트)+`timingSafeEqual`, 30분 만료, Express 미들웨어로 `req.user` 주입(역할을 DB에서 재조회). 회원가입 없음, `role` 컬럼 의존.
- **과제 2** `src/server.js`: `JWT_SECRET` 환경변수 없으면 `data/jwt-secret.txt` 생성, 32자 미만 거부, `PORT` 검증.

### CRUD
- **과제 1** `backend-express/src/app.js` + `store.js`: `/api/posts` 목록·상세·생성(201+Location)·수정·삭제(204), 입력 필드 화이트리스트(`fields()`), ID 양의 정수 검사, 오류 응답 `{code, message}`. DB는 sql.js(메모리 DB를 파일로 flush).
- **과제 1** `frontend-vue/src/App.vue`: 목록·상세·작성/수정 폼, `run(action, successMessage)` 패턴으로 오류 메시지 표시.

### 신청·승인
- **과제 2** `src/application-service.js`: apply / cancel / approve / revoke. 상태 변경과 이력 저장을 `BEGIN…COMMIT/ROLLBACK`으로 묶음.
- **과제 2** `src/repository.js`: SQL과 정책 분리(저장 함수는 권한 검사 안 함), `approvedCount`, `addHistory`, `setStatus`.
- **과제 2** `src/db.js`: `PRAGMA foreign_keys=ON; busy_timeout=5000`, `UNIQUE(event_id,user_id)`, 상태 `CHECK` 제약, 시드 데이터를 트랜잭션으로 삽입.
- **과제 2** `src/errors.js`: `AppError`, `missing()`(404), `forbidden()`(403), `invalidState()`(409).

### 검색·정렬·페이지
- **실습 2** `server.js`: `page/limit` 방어 파싱(limit 최대 100), 정렬 키 화이트리스트(`Object.hasOwn`), 동점 시 id 결합, 범위를 넘는 page는 마지막 페이지로 보정, 응답 `{items, meta:{page,limit,totalCount,totalPages,hasNext,hasPrev}}`.
- **실습 2** `index.html`: 300ms 디바운스, `AbortController`로 이전 요청 취소, 페이지 버튼 렌더링.

### 테스트
- **과제 2** `tests/helpers.js`: `fixture(t)` — 임시 폴더에 SQLite 파일 생성, 포트 0으로 서버 기동, 계정별 토큰 발급, `snapshot()`으로 DB 전후 비교, `t.after`에서 정리.
- **과제 2** `tests/assignment.test.js`: 상태 코드와 `code` 동시 검사, 거부 후 `assert.deepEqual(snapshot, before)`로 데이터 불변 확인, **트리거로 강제 실패 주입**(`CREATE TRIGGER … RAISE(ABORT,'TEST_INJECTED_FAILURE')`) 후 롤백 확인, DB 재연결 후 유지 확인.
- **과제 2** `tests/concurrency.test.js`: 같은 DB 파일을 쓰는 서버 2개를 fork해 마지막 자리 동시 승인 검사.

## 3. 계획서와 기존 코드의 충돌 — 계획서를 따름

| # | 기존 코드 | 계획서 | 처리 |
| --- | --- | --- | --- |
| C1 | 과제 2 `users.role` (STUDENT/MANAGER), 역할로 권한 판단 | 역할 컬럼 없음, 모집글 소유권·승인 여부로 판단 (4장) | `role` 제거. `assertOwner`(과제 1) 방식으로 모집글 작성자 확인, 승인 테스터는 applications 조회로 확인 |
| C2 | 과제 2 apply: 취소 이력이 있어도 재신청 불가 (T04) | 취소 후 재신청 허용, 거절 후 불가 (9장 #2) | CANCELLED 행만 PENDING으로 되돌림(행 1개 유지). 과제 2의 T04는 가져오지 않고 새 테스트 작성 |
| C3 | 과제 2 approve: 정원 검사를 트랜잭션 **밖**에서 한 뒤 `BEGIN` | 검사와 갱신을 `BEGIN IMMEDIATE` 한 트랜잭션으로 (5장) | 상태·정원·마감 검사를 트랜잭션 안으로 이동 |
| C4 | 과제 2 revoke + 자동 승급(AUTO_APPROVE, cause_history_id) | 승인 취소·자동 승급 제외 (5장) | 가져오지 않음 |
| C5 | 과제 2 상태 `PENDING/APPROVED/CANCELLED/REVOKED` | 승인 대기 / 승인 / 거절 / 취소 | `REVOKED` 제거, `REJECTED` 추가 |
| C6 | 과제 1 하드코딩 계정, 과제 2 시드 계정, 회원가입 없음 | 회원가입·로그인 필수 (2장) | 회원가입 API·화면 신규 작성. 시드는 시연용 계정으로만 사용 |
| C7 | 과제 1 sql.js (메모리 DB 후 파일 덮어쓰기) | node:sqlite (2장) | 과제 2의 `db.js` 방식 사용 |
| C8 | 과제 1 게시글은 연관 데이터와 무관하게 행 삭제 | 신청 기록이 있으면 삭제 거절, 종료로 비활성화 (4장) | 삭제 API에 신청 수 검사 추가 |
| C9 | 과제 2 이력 테이블은 신청 전용 | 신청·피드백 모두 이력 (8장 StatusHistory) | 아래 A6 참고 |
| C10 | 두 과제 모두 `127.0.0.1`에만 바인딩 | JCloud 외부 접속 (2장) | `HOST` 환경변수 추가 |
| C11 | 과제 2 `index.html`이 `/app.js`, `/style.css`를 `public/`에서 읽는데 저장소에 `public/` 폴더가 없음 | Vue 화면 (2장) | 과제 2 화면은 재사용하지 않음. 화면은 과제 1의 Vue 구조에서 출발 |
| C12 | 실습 2는 JS 배열 필터·정렬, 제목+본문 검색, 정렬 latest/oldest/views | 검색: 제목+게임명, 정렬: 최신순·마감 임박순, ‘신청 가능한 글만’ 필터 (9장 #15) | 규칙(화이트리스트, 동점 id 결합, page 보정, meta 형식)만 가져오고 SQL `LIKE`(와일드카드 이스케이프)·`ORDER BY` 화이트리스트로 다시 작성 |

## 4. 새로 정한 값 — 가정 (9장 #8 위임 범위)

모두 가정이며 구현 중 바꾸면 이 표를 고친다.

| # | 항목 | 가정 | 이유 |
| --- | --- | --- | --- |
| A1 | 저장소 구조 | `server/`(Express, ESM) + `client/`(Vue+Vite) + `docs/`. 배포 시 Express가 `client/dist`를 정적 서빙해 프론트·API를 **같은 서버·같은 포트**로 운영 | 과제 1의 두 폴더 구조를 유지하면서, 화면이 상대경로 `/api`만 호출하게 해 “localhost API 호출” 문제(3장 배포 확인)와 CORS를 없앰 |
| A2 | 새 저장소 위치 | 이 폴더(`웹서비스 설계 텀프로젝트`)를 저장소 최상위로 사용(2026-11-28 사용자 지시로 `git init`). 기존 과제 사본 3개는 `.gitignore`로 제외 | 기존 과제 코드가 그대로 커밋되면 “이름만 바꾼 결과물”로 보일 수 있음 |
| A3 | Node 버전 | 24.x (`engines: ">=24 <25"`, 과제 2의 버전 검사 스크립트 재사용) | node:sqlite 사용. JCloud에 Node 24 설치 가능 여부는 5단계 전에 확인 |
| A4 | 로그인 식별자 | 이메일(로그인) + 닉네임(표시) | 과제 1 방식. 과제 2의 username보다 회원가입 화면에 자연스러움 |
| A5 | JWT | HS256, `iss`/`aud` 검사, 만료 **2시간**, 프론트는 **sessionStorage** 보관 | 과제 1의 메모리 보관은 새로고침 시 로그아웃돼 시연이 불편. localStorage보다 탭 종료 시 사라지는 sessionStorage가 노출 범위가 작음 |
| A6 | 이력 테이블 | `status_history(id, application_id, feedback_id, actor_id, from_status, to_status, reason, created_at)` 한 테이블. 대상 FK 두 개 중 정확히 하나만 채움 (2026-11-28 수정, [schema.md](schema.md)) | 계획서 8장의 엔터티 하나에 맞추면서 실제 FK 검사를 유지. 처음 안이던 `target_type`+`target_id`는 FK를 걸 수 없어 바꿈 |
| A7 | 상태 값 (DB) | 모집글 `OPEN/CLOSED`, 신청 `PENDING/APPROVED/REJECTED/CANCELLED`, 피드백 `RECEIVED/REVIEWING/APPLIED/ON_HOLD/DELETED` | 과제 2와 같은 영문 대문자 상수 + `CHECK` 제약. 화면에서 한글로 표시 |
| A8 | 테이블·컬럼명 | `users, recruitments, applications, feedbacks, status_history`, snake_case 컬럼, API 응답은 camelCase | 과제 2 `repository.js`의 `AS camelCase` 규칙 |
| A9 | 오류 응답 | `{code, message}`; 400 `BAD_INPUT`, 401 `TOKEN_REQUIRED/INVALID_TOKEN/TOKEN_EXPIRED`, 403 `FORBIDDEN`, 404 `NOT_FOUND`, 409 `INVALID_STATE / ALREADY_APPLIED / CAPACITY_FULL / DEADLINE_PASSED / DEADLINE_LOCKED / HAS_APPLICATIONS / RECRUITMENT_CLOSED`, 500 `INTERNAL_ERROR` (`DEADLINE_LOCKED`는 2026-12-03 결정 #29로 추가) | 두 과제 공통 형식 + 계획서 규칙별 실패 사유 |
| A10 | API 경로 (초안) | `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/me`, `GET/POST /api/recruitments`, `GET/PUT/DELETE /api/recruitments/:id`, `POST /api/recruitments/:id/close`, `POST /api/recruitments/:id/applications`, `GET /api/recruitments/:id/applications`, `POST /api/applications/:id/{approve,reject,cancel}`, `GET /api/me/applications`, `GET/POST /api/recruitments/:id/feedbacks`, `PUT/DELETE /api/feedbacks/:id`, `POST /api/feedbacks/:id/status`, `PUT /api/feedbacks/:id/memo`, `GET /api/{applications,feedbacks}/:id/history` | 과제 2의 “상태 변경은 `POST …/:id/동작`” 규칙 |
| A11 | 목록 쿼리 | `GET /api/recruitments?search=&sort=latest|deadline&available=true&page=1&limit=10`, 응답 `{items, meta}` | 실습 2의 형식. 잘못된 sort는 latest로 처리 |
| A12 | 시각 저장 | ISO 8601 UTC 문자열로 저장·비교, 화면에서 한국 시간으로 표시. 신청 마감 입력은 `datetime-local`(KST)을 서버에서 UTC로 변환 | 과제 2의 `strftime('%Y-%m-%dT%H:%M:%fZ')` 형식 |
| A13 | 테스트 | `node:test` + 과제 2 `fixture` 방식(임시 DB, 포트 0, snapshot 비교, 트리거 실패 주입) | 이미 32건 통과한 도구. 추가 의존성 없음 |
| A14 | 비밀번호 규칙 | 8~72자, scrypt(salt 16바이트, 키 64바이트) | 과제 2 해시 방식. 길이 상한은 입력 크기 제한용 |
| A15 | 거절 사유 (2026-12-03 추가) | 공백 제거 후 1~200자, 필수. `applications.reject_reason`과 이력 `reason`에 같은 값 | 결정 #30. 과제 2 승인 취소 사유(5~200자)보다 하한을 낮춰 짧은 사유 허용 |

## 5. 재사용 파일 경로 (10장 표의 실제 경로)

경로는 이 폴더 기준. `HW1` = `Jang_homeWork01_Web_service_architecture-main/Jang_homeWork01_Web_service_architecture-main`, `HW2` = `homeWork02_Web_service_architecture-main/homeWork02_Web_service_architecture-main`, `LAB2` = `homeWork_Web_service_architecture_week09-main/homeWork_Web_service_architecture_week09-main`.

| 새 파일 (가정) | 출발 파일 | 가져오는 것 | 바꾸는 것 | 구분 |
| --- | --- | --- | --- | --- |
| `server/src/errors.js` | `HW2/src/errors.js` | `AppError`, `missing/forbidden/invalidState` | 규칙별 409 코드 추가 (A9) | 가져옴+변경 |
| `server/src/db.js` | `HW2/src/db.js` | `openDb`, PRAGMA, CHECK·UNIQUE 제약, 시드 트랜잭션 | 5개 테이블 새 스키마, role 제거 (C1, A6~A8) | 변경 |
| `server/src/auth.js` | `HW2/src/auth.js`, `HW1/backend-express/src/auth.js` | 미들웨어 구조(HW2), 만료/변조 구분·클레임 검사(HW1) | 회원가입·이메일 로그인, role 제거, 만료 2시간 (C6, A4, A5) | 변경+신규 |
| `server/src/app.js` | `HW2/src/app.js`, `HW1/backend-express/src/app.js` | `positiveId`, `emptyBody`, 필드 화이트리스트 `fields()`, 오류 핸들러, `Cache-Control: no-store` | 새 라우트 (A10), `client/dist` 정적 서빙 (A1) | 변경 |
| `server/src/server.js` | `HW2/src/server.js` | 비밀키 로딩·검증, PORT 검증, 종료 시 DB close | `HOST` 환경변수 (C10), `.env` 로딩 | 변경 |
| `server/src/repositories/*.js` | `HW2/src/repository.js` | SQL/정책 분리, camelCase 매핑, `approvedCount`, `addHistory`, `setStatus` | 엔터티별 분리, 검색 SQL (C12) | 변경 |
| `server/src/services/application-service.js` | `HW2/src/application-service.js` | apply/cancel/approve 골격, 트랜잭션+이력 | 재신청 허용 (C2), `BEGIN IMMEDIATE` 내부 검사 (C3), reject 신규, revoke 제거 (C4), 마감 시각 검사 | 변경 |
| `server/src/services/recruitment-service.js` | `HW1/backend-express/src/app.js` (posts CRUD), `HW1/…/auth.js` `assertOwner` | 작성자 권한 검사 | 정원·마감 수정 제한, 종료(대기 신청 일괄 거절 트랜잭션), 삭제 제한 (C8) | 신규 중심 |
| `server/src/services/feedback-service.js` | — | — | 승인 테스터 검사, 피드백 상태 전이, 메모, 삭제 상태 보존 | **신규** |
| `server/scripts/check-version.js`, `reset-db.js` | `HW2/scripts/` | 그대로 | DB 경로 환경변수 이름만 맞춤 | 가져옴 |
| `server/tests/helpers.js` | `HW2/tests/helpers.js` | `fixture`, `snapshot`, 토큰 준비 | 회원가입 기반 계정, 다섯 테이블 snapshot | 변경 |
| `server/tests/*.test.js` | `HW2/tests/assignment.test.js` | 검사 패턴(상태+code, 불변 비교, 트리거 실패 주입, 재연결 유지) | 11장 시나리오로 새로 작성 | 패턴만 |
| `server/tests/concurrency.test.js` | `HW2/tests/concurrency.test.js`, `server-worker.js` | 서버 2개 fork 구조 | 마지막 정원 동시 승인 (선택, 11장은 순차만 요구) | 선택 |
| `client/vite.config.js`, `client/src/main.js` | `HW1/frontend-vue/` | Vite 설정, `/api` 프록시 | 포트 정리 | 가져옴 |
| `client/src/api.js` | `HW1/frontend-vue/src/api.js` | `request()`, Bearer 헤더, 401 처리 | sessionStorage (A5), 엔드포인트 | 변경 |
| `client/src/` 화면들 | `HW1/frontend-vue/src/App.vue`, `style.css`; `LAB2/index.html` | `run()` 오류 표시 패턴, 폼 구조; 디바운스·AbortController·페이지 버튼 | 6장 화면 구성 (목록·상세·신청 관리·피드백·내 활동) | 변경+신규 |
| `.gitignore`, `.env.example` | `HW1/.gitignore`, `HW1/backend-express/.env.example` | 무시 목록, 항목 형식 | 값 없이 항목명·설명만 (12장) | 변경 |

## 6. 9장 “확인 전 사항” 갱신

- [x] 기존 실습·과제 폴더 구조와 실행 명령 — 1장
- [x] 자동화 테스트 도구 — `node:test` (A13)
- [x] JWT 저장 위치와 만료 시간 — 가정 A5 (sessionStorage, 2시간)
- [ ] JCloud 배포 구성 — 가정 A1 (단일 서버). Node 24 설치 가능 여부와 열 수 있는 포트는 미확인
- [ ] 배포 주소와 제출 커밋 SHA — 5~6단계

## 7. 1단계로 넘어가기 전 남은 것

- 스키마 초안(5개 테이블 DDL)은 1단계 시작 시 `server/src/db.js`로 바로 작성한다.
- 실습 1은 Java라 코드 재사용이 없다. 보고서 3장에는 “개념만 참고”로 적는다.
