# 이번 작업 공통 지시

모든 직원은 일을 시작하기 전에 이 파일을 먼저 읽습니다. 진행실이 단계마다 새로 씁니다.

- 날짜: 2026-12-23
- 단계: 지시서 6장 5단계, 관리자 화면 (kit-build: 공통 → 페이지)
- 대상 페이지: **A05 관리자 로그인, A06 오늘의 출석, A07 학생 관리, A08 출석 설정** (frames.md). 모두 `admin/index.html` 한 파일
- A01~A04는 확정(2026-12-23). 관리자 화면도 같은 토큰·모양(밝은 회색 바탕, 흰 카드, 얇은 선, 코발트 파랑 하나)
- 모드: 정밀 / 마감: 없음
- 프로젝트 루트: `d:\향기나는교회 청소년부\hgnn-youth-attendance`
- 사이트: http://127.0.0.1:5520/ (이미 떠 있음. 서버를 새로 띄우거나 끄지 않는다)
- 기준 문서: `ATTENDANCE.md` 3장(디자인), 4장 "관리자" 표와 아래 규칙, 5장(기능 노출). `guide.md` 3장 "관리자 화면", 4장(배지·숫자 요약·목록·표·확인창·버튼 `--danger`). 지시서와 가이드가 다르면 지시서 우선
- 함수의 실제 인자와 응답은 `supabase/attendance.sql` 4절(관리자용 함수, 522줄부터)을 읽어서 맞춘다. SQL은 고치지 않는다

## 사용자·진행실 결정 사항
- 관리자 로그인: supabase-js 이메일 로그인(`signInWithPassword`). 계정은 출석 프로젝트에 이미 3개 있음. 로그인 후 `att_is_admin()`이 false면 "출석 관리자 권한이 없어요." 안내 후 로그아웃
- supabase-js는 버전 고정 + SRI. `admin/index.html`에서 아래 그대로 쓴다. 전역 이름은 `supabase` → `supabase.createClient(SUPABASE_URL, SUPABASE_KEY)`
  `<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js" integrity="sha384-8iyj9fdzaHyaEbnrpV+/XO7DfQDpyCLUCXjvf8ZUSCdo2V6Tl2aFEkgp+PKsaN+p" crossorigin="anonymous"></script>`
- 관리자 함수는 `sb.rpc(이름, 인자)`. 실패하면 `error.message`(서버가 한국어 문구를 던짐)를 그대로 알림에 보여준다. 권한 오류·세션 만료면 로그인 화면으로
- 메뉴(탭): 오늘의 출석 / 학생 관리 / 출석 설정. 2차 기능(출석 통계, 그룹, 순위)은 이번에 만들지 않는다. 꺼진 기능은 CSS로 가리지 말고 마크업을 만들지 않는다(지시서 5장). 학생 등록·수정의 그룹(`p_group`)은 null(수정은 기존 값 유지), 순위 이름 공개(`p_rank_name_public`)는 기존 값 유지(새 등록은 false). 이 두 칸은 화면에 만들지 않는다
- **출석 시간 변경 (진행실 결정, SQL 변경 없음):** 출석 설정의 요일·예배 시각·출석 시작·종료는 저장하면 "다음 예배부터 적용돼요. 오늘 종료 시각은 오늘의 출석에서 바꿀 수 있어요." 안내. 오늘의 출석에 "종료 시각 바꾸기"(`att_admin_extend`)를 둔다. 학생·태블릿 안내 시각은 서버 응답을 그대로 쓰므로 따로 고칠 것 없음
- **QR 띄우기 (사용자 결정):** QR은 선생님 개인 폰·태블릿에서 띄운다. 오늘의 출석 위쪽에 "이 기기에서 QR 띄우기" 버튼. 누르면 확인창 "이 기기에서 QR 화면을 열어요. 다른 기기에 띄운 QR은 끊겨요." → `att_admin_connect_tablet()` → 같은 탭에서 `../qr.html#key=키`로 이동(`location.href`). 키는 변수에 잠깐만 두고 이동 직후 지운다. 키를 화면에 글자로 보여주지 않고, 저장하지 않는다(localStorage·sessionStorage 금지, qr.js가 알아서 저장함)
- 태블릿 연결 상태: `att_admin_today`의 `tablet_online`(최근 2분 안 응답)을 "QR 화면 켜짐 / 꺼짐"으로 보여준다
- 오늘의 출석
  - 숫자 먼저(출석 / 미확인 / 결석 / 전체), 목록 다음. 상태(`state`)와 출석 시간(`opens_at`~`closes_at`)
  - 날짜 고르기(`p_date`, 지난 예배 조회). `unclosed_dates`가 있으면 위에 "마감하지 않은 날짜" 알림과 날짜 버튼. 예배가 없던 날이면 마감하지 말고 확인이 필요하다는 안내
  - 학생마다 출석/취소 정정(`att_admin_set_record`). 배지 `--present` 출석, `--absent` 결석, `--none` 미확인. 방법이 관리자 입력(`method = 'admin'`)이고 출석이면 작게 "관리자 수동 입력"(사용자 결정 2026-12-23, 결석에는 표시 안 함)
  - 마감(`att_admin_close`): 확인창에 출석·미확인 인원을 보여주고 다시 확인. 결과 `present`·`absent` 표시
  - 예비 QR(`att_admin_backup_today`, 켜기/끄기)과 예비 QR 보기(`att_admin_backup_qr(false)`, 인쇄용 큰 QR. 학생 주소 `new URL('../index.html', location.href)` + `#qr=값`을 qr.js와 같은 방식으로 SVG DOM으로 그림, qrcode-generator@2.0.4 SRI 그대로). "새로 만들기"(`p_renew=true`)는 확인창 "이전에 인쇄한 예비 QR은 쓸 수 없게 돼요." 예비 QR 값은 저장하지 않고 창을 닫으면 지운다
- 학생 관리
  - 목록: 이름, 상태(`is_active` 아니면 "쉬는 중"), `must_change_pin`이면 배지 `--pin` "비밀번호 변경 전". 이름 검색
  - 등록: 이름 + "참여 의사를 확인했어요" 체크(`p_confirmed`). 같은 이름, 초기 비밀번호 없음 등은 서버 문구 그대로
  - 수정: 이름, 활동 중/쉬는 중
  - 비밀번호 초기화: 확인창에 이름 보여주고 다시 확인. 초기 비밀번호 값은 보여주지 않는다
  - 삭제: 확인창에 이름 + "출석 기록도 함께 지워져요." 다시 확인
- 출석 설정
  - 예배 요일(0=일요일, `service_weekday`), 예배 시각, 출석 시작·종료, 장기 결석 기준 주(`absent_weeks`), 공통 초기 비밀번호(`initial_pin`, 숫자 6자리, 기본은 가려서 보여주고 "보기" 글자 버튼, "이후 등록·초기화부터 적용돼요" 안내)
  - 기능 노출 토글 4개(`feature_*`, 지시서 5장 표 문구). 순위는 현황 페이지가 켜져 있어야 보인다는 안내
  - 특정일: 날짜 + 출석 쉼 또는 시작·종료 시각 저장(`att_admin_save_special_day`), 목록(`special_days`)과 삭제(`att_admin_delete_special_day`, 확인창)
  - `save_settings`는 바꾼 항목만 넣어도 된다(서버가 coalesce)
- 모바일(`bp-sm`)에서는 표를 한 줄 목록으로. PC(`bp-lg`)에서 최대 너비 1120px (guide 3장)

## 파일 담당
| 직원 | 고칠 수 있는 파일 |
| --- | --- |
| 공통실 1 | `resource/scss/_index.scss`, `_reset.scss`, `_common.scss`, `_component.scss`, `style.scss`, `.publish-kit/common-catalog.md` |
| 페이지실 1 (A05~A08) | `admin/index.html` (새로), `resource/scss/_sub.scss` (아래에 관리자 구역만 덧붙임, 태블릿 구역은 건드리지 않음), `resource/js/admin.js` (새로), `.publish-kit/requests/A05.md`~`A08.md` |
| 검수실 | `.publish-kit/review/` 안만 |

`resource/js/api.js`, `config.js`, `student.js`, `qr.js`, `index.html`, `qr.html`, `_main.scss`는 이번에 고치지 않는다. 바꿔야 하면 요청 파일에 적는다.
`resource/css/style.css`는 컴파일 결과다. 직원은 직접 고치지 않는다(진행실이 컴파일). 확인용 컴파일은 프로젝트 밖(스크래치 폴더)으로 한다.

## 이번 단계에서 주의할 것
- 모든 보고·주석·요청 파일은 한국어로 쓴다
- 학생 이름, 비밀번호(초기 비밀번호 포함), 태블릿 키, 예비 QR 값, secret 키를 파일에 넣지 않는다. 측정·테스트에는 가짜 이름만 쓴다
- 서버에서 받은 이름·문구는 `textContent`로만 출력한다(`innerHTML` 금지. 행을 만들 때도 createElement)
- 테이블을 직접 조회하지 않는다(`sb.from()` 금지). `att_` 함수만
- 관리자 로그인은 사용자가 직접 한다. 직원은 로그인하지 않고, 비밀번호를 묻지 않는다. 화면 확인은 로그인 없이 evaluate_script로 화면 영역의 `hidden`을 풀거나 가짜 이름 몇 줄을 DOM에 넣어서 본다. 코드에 미리보기 모드나 가짜 응답을 넣지 않는다
- 커밋·푸시는 하지 않는다
- Supabase 대시보드 탭(크롬 1번)과 주보 탭(6번)은 건드리지 않는다
- `<meta name="robots" content="noindex, nofollow">`, 파일 경로는 `/`로 시작하지 않는 상대 경로(`../resource/...`)
- 꾸밈: 그라데이션·여러 색 카드·이모지 금지. 그림자 대신 얇은 선
