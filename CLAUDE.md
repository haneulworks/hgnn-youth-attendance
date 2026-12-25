# 청소년부 온라인출석

> **언어 규칙(최우선)**: 모든 말은 한국어로 한다. 최종 답변뿐 아니라 도구 사이의 짧은 진행 안내, 질문, 보고, 직원(에이전트)에게 주는 지시까지 예외 없이 한국어로 쓴다. 코드·파일 이름·명령어만 원래 표기를 쓴다.

작업 전에 [ATTENDANCE.md](ATTENDANCE.md)(개발 지시서)를 먼저 읽는다. 규칙, 함수, 문구, 디자인 방향, 작업 순서는 모두 그 문서가 기준이다. 이 파일에는 지시서에 없는 진행 상황과 작업 방법만 적는다.

## 진행 상황

지시서 6장 작업 순서 기준. 끝난 단계는 [x]로 바꾸고 날짜를 적는다.

- [ ] 1. 폴더 구조, `.vscode/settings.json` (완료), Supabase 설정 (출석 전용 프로젝트로 다시 설정 2026-12-23, 관리자 3명 등록. GitHub 저장소 남음)
- [x] 2. 공통 스타일 (색, 글자, 버튼, 입력창, 카드, 알림, 안내 화면). 퍼블리싱 키트로 토큰 정리 2026-12-23
- [x] 3. 학생 출석 입력 화면: 확정 2026-12-23 (코발트 파랑 #2457c5, 카드 제목 숨김, 날짜 태그, 안내 문구 카드 아래). 고대비 필수 아님(사용자)
- [x] 4. 학생 나머지 화면 (비밀번호 변경 #view-pin, 완료 #view-done), 태블릿 화면 qr.html: 확정 2026-12-23 (완료 시각 태그는 파란 알약 유지, QR 끊김 문구 "QR 화면 연결이 끊겼어요."). 태블릿 키는 sessionStorage(탭 닫으면 사라짐), 선생님 개인 기기에서 관리자 로그인 후 "QR 띄우기"로 연다(사용자 결정). 완료 화면 출석 시각 checked_at(SQL 다시 실행함 2026-12-23)
- [ ] 5. 관리자 오늘의 출석, 학생 관리, 출석 설정: 시작 2026-12-23 (공통실 → 페이지실)
  - 출석 시간 기본값은 10:00~12:00(사용자 확인 2026-12-23, SQL 기본값과 같음). 태블릿·학생 안내의 시각은 서버 응답 opens_at·closes_at을 그대로 쓰므로, 관리자 출석 설정에서 시간을 바꾸면 안내도 같이 바뀌어야 한다
  - 주의: 그날 세션(attendance_sessions)은 그날 첫 호출 때 그때 설정값으로 만들어진다. 이미 만들어진 날에 설정을 바꾸면 그날 시각은 안 바뀐다. 진행실 결정(2026-12-23, SQL 변경 없음): 설정 화면에 "다음 예배부터 적용" 안내, 오늘 종료 시각은 오늘의 출석에서 att_admin_extend로 바꿈. 사용자가 다른 방식을 원하면 바꾼다
- [ ] 6. 2차 기능 (출석 현황, 순위, 출석 통계, 그룹), 꺼 둔 상태
  - 사용자 요청(2026-12-23): 출석 완료 화면(#view-done) 아래에 "내 출석 현황 보기" 버튼. 이미 student.js에 있음: 응답에 status_ticket이 있을 때(feature_student_status 켜짐)만 버튼을 만들고, 누르면 sessionStorage att_status_ticket에 저장 후 status.html로 이동. status.html을 만들 때 이 버튼이 실제로 이어지는지 확인하고, 기능을 켠 뒤 화면에서 보여 준다
  - 2026-12-24: status.html·status.js 만듦(버튼 → status.html 이어짐 실제 클릭 확인). 학생 화면은 기간 고르기·내 기록·출석 순위(꺼 둠)만, 월별 평균·최근 예배는 관리자 출석 통계로(사용자 결정). 남음: 새 문구 확인(티켓 없음 안내, 연속 출석 설명, 단위 "회"), 10분 티켓 만료 안내 여부, 기능을 켜고 실제 데이터 확인, 관리자 출석 통계
  - 2026-12-24 SQL 변경(사용자 확인 후 실행·확인함): 관리자 통계 학생별 기록에 쉬는 학생 포함. `attendance_private.admin_student_totals` 새로 만듦, `att_admin_stats` students에 `is_active` 추가. 학생 순위(`student_totals`, att_my_status)는 활동 학생만 그대로. 장기 결석은 활동 학생만
  - 2026-12-24 SQL 변경(사용자 확인 후 실행·확인함): 설정에 `feature_special_days`(기본 꺼짐) 추가, `att_admin_save_settings` 반영. 특정일 카드는 이 스위치가 켜졌을 때만(사용자 결정 C안). SQL Editor 쿼리 이름 "특정일 스위치 추가 확인 (읽기만)"
  - 그룹 = 학년(중1~고3), 학년 올리기 기능(사용자 결정 2026-12-24, 지시서 5장 `feature_groups` 줄). 그룹 기능을 만들 때 할 일: 통계 학생별 표 첫 열에 학년, 학년 올리기 화면. 한 번에 안전하게 하려면 SQL 함수 하나(예: `att_admin_promote_grades`)를 새로 만드는 게 좋음 → SQL 변경이라 내용을 쉬운 말로 설명하고 사용자 확인 받은 뒤 진행
  - 2026-12-25 학년 기능 만듦(관리자만 학년 보임, 학생 화면·학생 함수에는 학년 없음). SQL(사용자 확인 후 실행·확인함): 학년 6개 고정 추가, `att_admin_promote_grades` 추가(anon 실행 불가). SQL Editor 쿼리 "학년 그룹·학년 올리기 확인 (읽기만)". 표 머리 "학년" 열은 공통 `.att-table__lead`(390은 이름 앞 `__lead-inline`)로, 사용자 요청. 남음: 실제 화면 확인
  - 2026-12-25 UI·문구: 커스텀 셀렉트 `.att-select`(학년 거르기·등록/수정·예배 요일), `att-field--inline` 전 폭 가로 + 예외 `--stack-sm`, 통계 기간 순서 올해·반기·이번 달·기간 설정, 정렬 학년순·이름순·출석순. 학생·관리자 문구 전체 교정 적용(기준 [.publish-kit/copy-review.md](.publish-kit/copy-review.md), 정중한 해요체, 할 일은 "~해 주세요")
  - 2026-12-26 문구 세 곳 적용·확인함(사용자가 진행실 추천대로 하기로 함): 비밀번호 규칙 셋째 줄 "띄어쓰기·한글 없이"(오류 문구 `chars`는 그대로), `no_qr` 설명 "카메라로 스캔하면 출석 화면이 열려요."(390 한 줄), 출석 설정 "…바꿔 주세요."·"사용하는 날에는 … 켜 주세요."(390에서 "켜 주세요." att-nowrap). copy-review.md(S4·S11·A20)·ATTENDANCE.md 맞춤. 같은 날 "미확인" → "출석 전"(명단 배지·숫자 칸·마감 확인창, 사용자 결정, A21). 오늘의 출석 명단 두 묶음(출석 전/결석 위, 출석 아래) B안 확정. 정정 버튼 문구 출석 처리/출석 취소/결석 처리(A안), 색 연한 초록·빨강(4안, 공통 버튼 수식어 추가). 적용·확인함(`att-btn--success-soft`·`--danger-soft`, 390·1280, 실제 클릭). 초록 hover 대비 4.35:1(기준 4.5 조금 미달)은 사용자가 그대로 두기로 함(2026-12-26). _main·_sub 폭 변경(학생 화면·관리자 로그인 카드 bp-lg 미만 꽉 참)은 사용자가 다른 채팅에서 지시한 작업(2026-12-26 확인), 되돌리지 않음. 커밋 안 함
- [ ] 8. 사용 매뉴얼(사용자 계획 2026-12-24): 시스템 구축이 끝나면 화면 캡처를 넣은 장표(슬라이드)로 만든다. 캡처에는 가짜 이름만 쓴다(실제 학생 이름·비밀번호·태블릿 키·QR 주소가 보이면 안 됨). 대상 화면: 학생(출석 입력·비밀번호 변경·완료·현황), 태블릿 QR, 관리자(오늘의 출석·정정·마감·출석 통계·학생 관리·출석 설정·예비 QR·학년 올리기). 휴대폰은 390px, 관리자는 1280px로 찍는다
- [ ] 7. 가짜 학생 3명으로 전체 흐름 확인, 휴대폰·태블릿·PC 폭 점검. 꼭 볼 것: 마감 뒤 결석 학생을 "출석으로" 정정(분반공부 때 늦게 온 학생, 사용자 결정 2026-12-23)
  - 2026-12-23 밤 진행: 특정일 12.23(14:00~23:00 → 종료 시각 바꾸기로 23:59), 테스트학생1~3 등록. 확인됨: 종료 시각 지나면 "시간 끝", 종료 시각 바꾸기, QR 띄우기(주소에서 키 지워짐), 첫 출석 → 비밀번호 변경 → 완료(시각 표시), 두 번째 "이미 출석", 틀린 비밀번호 문구, 마감 전 정정(출석으로·출석 취소, "직접 입력" 표시). 마감(확인창 인원 표시, 미확인→결석), 마감 뒤 결석→"출석으로"(늦은 학생), 마감 뒤 QR 화면 "오늘 출석이 끝났어요." 확인됨. 작은 버튼 min-width 8rem($control-min-width-sm, 사용자 요청, 390px 학생 관리 한 줄 유지). 남음: 폭 점검 나머지, 테스트 데이터 정리(가짜 학생 3명 삭제 + 12.23 출석일 SQL 삭제, 사용자가 "일단 남겨" 2026-12-23)
  - 2026-12-25 테스트 데이터 정리 끝(사용자 확인 후): 테스트 학생 5명 화면에서 삭제, 출석일 12.23·24·25 SQL로 삭제. 학생 0명, 마감된 예배 0회 확인. 다음 예배 12.27 전에 실제 학생 등록 필요
  - 같은 날 사용자 결정으로 바꾼 것(가이드·log.md에 기록): 명단 보조 글자 "시각 · QR 출석"/"시각 · 관리자 수동 입력"(출석만), 휴대폰 명단 시안 A(학생 관리 `--actions-below`), 카드 머리 입력칸 `att-field--inline`, 입력칸 아이콘 20px 규칙, 출석 설정 문구 전체 검수, 상태 배지를 제목 줄로(1024 미만 오른쪽 끝, 이상 제목 바로 옆 P1)
  - 다음에 할 것: 오늘의 출석 "오늘로"·"다시 불러오기" 글자 버튼이 무슨 기능인지 모르겠다고 함(사용자 2026-12-23). "오늘로" = 날짜 칸을 오늘로 되돌림(지난 날짜를 보다가 돌아올 때), "다시 불러오기" = 명단·인원을 서버에서 새로 받아옴(자동 갱신 없음). 문구·설명·위치 개선안(예: 오늘이면 "오늘로" 숨김, "새로고침" 문구, 자동 갱신 여부)을 추천하고 확인받기. 상태 배지 작업 결과 화면 확인(390·768·1280), 학생 관리 초기화 확인창 "공통 초기 비밀번호로 돌아가요" → "초기 비밀번호로" 맞출지 사용자 답 필요, 6단계 status.html

GitHub 저장소는 아직 만들지 않았다(이름·공개 여부 사용자 확인 필요). 이 폴더는 아직 git 저장소가 아니다.
- 2026-12-24: 사용자가 직접 저장소 생성·푸시(`haneulworks/hgnn-youth-attendance`, 공개, Pages `https://haneulworks.github.io/hgnn-youth-attendance/`). 보안 검색(히스토리 포함) 문제 없음. 첫 커밋 기록에 `.publish-kit/`·`.vscode/`가 남아 있음(가짜 값뿐). 관리자 로그인은 signInWithPassword라 Supabase에 사이트 주소 등록 불필요. 실제 휴대폰으로 Pages QR 출석 성공(테스트학생2 21:32 · QR 출석). 김철수·홍길동은 사용자가 만든 테스트 학생. 12.24 특정일 12:00~(종료 23:59로 연장). 주의: 이 PC의 Git Bash `TZ=Asia/Seoul date`는 UTC로 나옴. 시각은 브라우저 `new Date()`로 확인
- 다음 세션 계획(사용자와 합의 2026-12-23): 내일 GitHub에 올림. 크롬 UI 대신 터미널(git + gh CLI)로 진행하고, 로그인(`gh auth login`)만 사용자가 직접. 먼저 물을 것: 저장소 이름, 공개 여부(무료 계정 Pages는 공개 필요), `.publish-kit/` 포함 여부. 순서: gh 설치 확인 → 보안 검색(학생 이름·초기 비밀번호·태블릿 키) → git init·첫 커밋 → 저장소 생성·푸시 → Pages 켜기 → Supabase 로그인 설정에 사이트 주소 필요 여부 확인 → 실제 휴대폰으로 QR 흐름 테스트(7단계 마무리)

## 지시서와 달라진 사용자 결정 (지시서에 반영함)

- 태블릿 화면 파일은 `qr.html`, 스크립트는 `qr.js` (처음 지시서의 tablet.html, tablet.js)
- 새 비밀번호는 6~20자, 영문·숫자·특수문자 각 1개 이상(공백·한글 불가). 공통 초기 비밀번호는 숫자 6자리 그대로. 서버 `attendance_private.pin_problem`과 [api.js](resource/js/api.js)의 `attPinProblem`이 같은 규칙. 오류 코드는 `length`, `chars`, `mix`, `initial`, `same` (`birthday`, `easy` 삭제)
- Supabase는 주보와 같이 쓰지 않고 출석 전용 프로젝트를 따로 씀(2026-12-23). 주보 DB에 만들었던 출석 테이블·함수·비밀값은 지움. 관리자 계정은 출석 프로젝트에 새로 만듦

## 퍼블리싱 키트

디자인·퍼블리싱은 publish-kit 플러그인으로 진행한다. 작업 폴더는 [.publish-kit/](.publish-kit/)이다.

- 디자인 자료가 없다(`designSource: none`). 가이드 [.publish-kit/guide.md](.publish-kit/guide.md)는 지시서 3장을 기준으로 만든 제안값이고, 지시서와 다르면 지시서가 우선한다.
- 진행 상황과 확인 필요 목록은 [.publish-kit/log.md](.publish-kit/log.md)에 있다. 가이드가 확인되면 `/kit-build`, 이후 `/kit-check`·`/kit-fix`.

## Supabase (출석 전용)

- 프로젝트 `hgnn-youth-attendance`, ref `jmrmpwvvgvalfygtdiis`, 서울. 주소와 publishable 키는 [resource/js/config.js](resource/js/config.js)에 있다.
- 주보 프로젝트(`hgnn-youth-weekly`, ref `bzdlyfjumnalkxruvgvl`)는 건드리지 않는다. 실행 전에 대시보드 프로젝트 이름을 확인한다.
- 대시보드 작업은 크롬 데브툴즈 MCP로 한다. 로그인은 사용자가 직접 한다.
- `attendance.sql`을 고친 뒤에는 파일 전체를 SQL Editor에서 다시 실행한다(여러 번 실행해도 안전). 실행 전 경고창의 "Run and enable RLS"는 누르지 않는다(SQL을 덧붙임). RLS는 SQL 안에서 켠다
- SQL Editor는 쿼리를 자동 저장한다. 초기 비밀번호 같은 값을 넣어 실행했으면 편집기 내용을 지우고 저장한다
- 확인(2026-12-23): attendance.sql 실행 성공, 초기 비밀번호 저장됨, anon으로 테이블 직접 조회 401, att_start 응답 정상. 출석 관리자 3명(출석 프로젝트 auth.users 전원). 계정을 더 만들면 6번 구문으로 따로 등록
- 주보 DB 정리(2026-12-23): 남은 것은 `admins`, `weeks`, `is_admin`, `touch_updated_at`. 주보 사이트 정상

## 작업 방법

- SCSS 컴파일: 평소에는 VS Code Live Sass Compiler(`.vscode/settings.json`)가 저장할 때 `resource/scss/style.scss`를 `resource/css/style.css`로 컴파일한다. 터미널에서는 아래처럼 한다. 프로젝트에 package.json을 만들지 않는다.
  `npx -y sass@1.83.4 --no-source-map --style=expanded resource/scss/style.scss resource/css/style.css`
- 로컬 확인: 이 PC에는 Python이 없다. 정적 서버가 필요하면 Node로 임시 서버를 띄운다(스크립트는 프로젝트 밖에 둔다).
- 화면 확인은 크롬 데브툴즈 MCP의 emulate로 390px(휴대폰), 768px(태블릿), 1280px(PC)에서 본다.
- 버튼·스위치 동작은 click 도구로 실제로 눌러 확인한다. evaluate_script의 `.click()`이나 hidden·checked 변경으로 확인했다고 하지 않는다(사용자 요청 2026-12-24, 겹친 label 때문에 버튼이 안 눌리는 문제를 놓친 적 있음). 직원에게도 같은 방식으로 확인하게 한다
- 학생 화면의 출석 입력 폼은 유효한 QR이 있어야 열린다. 디자인만 볼 때는 evaluate_script로 `#view-form`의 hidden을 풀어서 본다(코드에 미리보기 모드를 넣지 않는다).

## 코드 구조 메모

- 스타일: `_index.scss`(변수, 믹스인, `fs()`·`sp()` 함수) → 모든 partial이 `@use 'index' as *`. 1rem = 10px. 토큰·클래스 목록은 [.publish-kit/common-catalog.md](.publish-kit/common-catalog.md)
  - `_component.scss`: `att-card`, `att-btn`(`--primary`, `--secondary`, `--block`, `.is-loading`), `att-text-btn`, `att-field`(`__label`, `__input`, `__caption`, `__rules`), `att-alert`(`--error`, `--info`)
  - `_main.scss`: 학생 화면(`att-page`, `att-head`, `att-form`). `att-notice`는 학생·태블릿이 같이 써서 `_component.scss`로 옮김. `_sub.scss`: 태블릿·관리자(아직 비어 있음)
- 색: 버튼·링크 `$color-primary`(#c2410c), 장식만 `$color-accent`(#ff8a3d). 입력창 테두리는 흰 바탕 대비 3:1 이상 유지.
- [resource/js/api.js](resource/js/api.js): `attRpc(name, params)`는 실패해도 예외 없이 `{ ok:false, code }`. 연결 실패는 `network` 코드(지시서 표에 없어 추가한 문구). 문구는 `ATT_MESSAGES`에 [제목, 설명]으로 둔다.
- [resource/js/student.js](resource/js/student.js): 화면 전환은 `show(name)`. 출석 확인 뒤 다음 단계는 `onCheckedIn(res)`에서 이어서 만든다(4단계).
