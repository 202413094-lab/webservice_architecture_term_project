# 게임 테스트 모집·피드백 관리 서비스

웹서비스 설계 텀프로젝트 · 202413094 장환희

게임 개발자가 테스트 모집글을 올려 참가자를 승인하면, 승인된 테스터가 피드백을 제출하고 개발자가 검토·반영 결과를 기록하는 서비스.

> 진행 상황: 기능 구현 완료(회원가입·로그인, 모집글 작성·수정·종료·삭제, 검색·정렬·필터, 참가 신청·승인·거절·취소, 피드백 제출과 검토·반영, 내 활동). JCloud 배포 완료(아래 [배포](#배포-jcloud)). 전체 계획은 [docs/plan.md](docs/plan.md), 단계별 결과는 `docs/stage1-result.md` ~ `docs/stage4-result.md`.

## 기술

Vue 3 + Vite · Node.js 24 + Express 5 · SQLite (`node:sqlite`) · JWT · 테스트 `node:test`

## 구조

| 폴더 | 내용 |
| --- | --- |
| `server/` | API 서버. 빌드된 화면(`client/dist`)도 같은 포트에서 제공 |
| `client/` | Vue 화면 |
| `docs/` | 계획서, 설계·검증 기록, AI 활용 기록 |

## 실행 (Windows PowerShell, 저장소 최상위 기준)

Node.js 24.x가 필요하다.

```powershell
cd client; npm ci; npm run build; cd ..
```

```powershell
cd server; npm ci; npm start
```

접속: http://127.0.0.1:3000

처음 실행하면 `server/data/app.sqlite`가 만들어지고 시연 데이터가 들어간다.

### 환경변수

`server/.env.example`을 `server/.env`로 복사해 값을 채운다. 모두 비워도 실행된다.

| 이름 | 설명 |
| --- | --- |
| `JWT_SECRET` | JWT 서명 키(32자 이상). 비우면 `server/data/jwt-secret.txt`를 만들어 사용 |
| `HOST` | 받을 주소. 다른 컴퓨터에서 접속하려면 `0.0.0.0` |
| `PORT` | 포트 (기본 3000) |
| `DB_PATH` | SQLite 파일 경로 (기본 `server/data/app.sqlite`) |
| `SEED_DEMO` | `false`면 시연 데이터를 넣지 않음 |

### 시연 계정

| 이메일 | 용도 |
| --- | --- |
| `maker@demo.test` | 모집자 (모집글 2개 작성됨) |
| `tester1@demo.test` | 테스터 |
| `tester2@demo.test` | 테스터 |

공통 비밀번호 `Demo!2026` — 시연용 공개 값이다.

## 배포 (JCloud)

접속 주소: **http://s.jedutools.io:43012**

테스트 계정은 위의 [시연 계정](#시연-계정)과 같다 (모집자 `maker@demo.test`, 테스터 `tester1@demo.test`·`tester2@demo.test`, 비밀번호 `Demo!2026`).

### 배포 서버의 시연 데이터

| 모집글 | 모집자 | 정원 | 신청 마감 (한국 시간) |
| --- | --- | --- | --- |
| 격투 게임 버그 테스트 | 모집자 민지 | 3명 | 2026-12-28 00:00 |
| 로그라이크 신작 알파 테스터 모집 | 모집자 민지 | 3명 | 2026-12-14 |
| 퍼즐 게임 UI 사용성 테스트 | 모집자 민지 | 2명 | 2026-12-10 |

채점 기간에는 마감이 남아 있는 **격투 게임 버그 테스트**로 확인한다. 아래 두 글은 시연 데이터(`server/src/seed.js`)가 넣은 글로, 마감일은 DB를 초기화한 시점부터 계산된다.

### 기능 확인 순서

계정을 바꿀 때는 오른쪽 위에서 로그아웃한다.

1. `tester1`로 로그인 → **격투 게임 버그 테스트** 상세 → 참가 신청
2. `maker`로 로그인 → 같은 글의 **신청자** 목록에서 `테스터 준호` 승인
3. `tester1`로 로그인 → 같은 글에서 피드백 제출
4. `maker`로 로그인 → 같은 글의 **받은 피드백**에서 검토 시작 → (메모 작성) → 반영 완료
5. `tester1`로 로그인 → **내 활동** → **내 피드백** 탭에서 상태 ‘반영 완료’와 모집자 메모 확인

예외 확인 예:

- `maker`는 자기 글에 참가 신청할 수 없다.
- 승인받지 않은 `tester2`는 같은 글에 피드백을 제출할 수 없다.
- `maker`가 신청을 거절할 때는 사유를 꼭 입력해야 하고, 신청자는 **내 활동 → 내 신청**에서 그 사유를 본다.

‘내 활동’은 본인의 신청과 본인이 쓴 피드백, 본인이 올린 모집글만 보여 준다. 모집자가 받은 피드백은 해당 모집글 상세 화면의 **받은 피드백**에서 본다.

### 서버 구성

| 항목 | 값 |
| --- | --- |
| 서버 | JCloud Ubuntu 인스턴스 (내부 IP `10.0.3.12`), Node.js 24.23.0 |
| 코드 위치 | `~/webproject/webservice_architecture_term_project` |
| 실행 | `server/.env`에 `HOST=0.0.0.0`, `PORT=3000`. pm2 앱 이름 `playtest`, 재부팅 시 자동 시작 |
| 포트 연결 | 내부 3000 → 공인 `s.jedutools.io:43012` (SSH는 내부 7777 → 공인 13012) |

서버를 처음 설치할 때 (Ubuntu):

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs git
git clone https://github.com/202413094-lab/webservice_architecture_term_project.git
cd webservice_architecture_term_project
cd client && npm ci && npm run build && cd ..
cd server && cp .env.example .env   # HOST=0.0.0.0 으로 수정
npm ci
sudo npm install -g pm2
pm2 start npm --name playtest -- start
pm2 save
pm2 startup                          # 출력된 sudo 명령을 그대로 실행
```

코드를 고친 뒤 서버에 반영할 때:

```bash
cd ~/webproject/webservice_architecture_term_project
git pull
cd client && npm ci && npm run build && cd ..
pm2 restart playtest
```

상태 확인은 `pm2 status`, 로그 확인은 `pm2 logs playtest`로 한다.

## DB 초기화

서버를 끄고 실행한다. 모든 데이터가 지워지고 시연 데이터가 다시 들어간다.

```powershell
cd server; npm run db:reset
```

## 테스트

```powershell
cd server; npm test
```

임시 DB에서 실행되므로 실제 데이터에 영향이 없다. 결과 기록은 [docs/stage1-result.md](docs/stage1-result.md).

## 개발 중 화면 자동 새로고침

서버를 켠 상태에서 다른 터미널로:

```powershell
cd client; npm run dev
```

http://127.0.0.1:5173 에서 열리고 `/api`는 3000번 서버로 전달된다.
