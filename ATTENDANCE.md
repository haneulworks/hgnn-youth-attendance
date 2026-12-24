# 청소년부 온라인출석 개발 지시서

클로드 코드가 이 파일을 먼저 읽고 작업합니다. DB는 `supabase/attendance.sql`에 완성되어 있으므로, 이 문서의 함수만 호출해서 화면을 만듭니다.

## 1. 지켜야 할 것

- 온라인 주보와 별도의 프로젝트, 별도의 GitHub 저장소, 별도의 Supabase 프로젝트(`hgnn-youth-attendance`, 서울)다. 주보와 DB를 같이 쓰지 않는다.
- 주보 Supabase 프로젝트(`hgnn-youth-weekly`)는 건드리지 않는다.
- 저장소가 공개될 수 있다고 보고 작업한다. 학생 이름, 비밀번호, 태블릿 키, secret 키를 파일이나 커밋에 넣지 않는다.
- 개발과 테스트에는 가짜 이름만 사용한다.
- 테이블을 직접 조회하지 않는다. 아래 `att_` 함수만 사용한다.
- 학생 화면에서 받은 이름은 `textContent`로 출력한다. `innerHTML`에 넣지 않는다.
- 커밋과 푸시는 사용자가 요청할 때만 한다. 메시지는 `type: YYMMDD 작업 내용` 형식의 한글로 작성한다. 예: `feat: 261224 출석 입력 화면 추가`

## 2. 파일 구조

```
index.html              학생: 출석 입력, 비밀번호 변경, 완료
status.html             학생: 출석 현황 (2차, 숨김). 기간 고르기, 내 기록, 출석 순위만 보여 준다. 월별 평균·최근 예배는 관리자 출석 통계에서 본다(사용자 결정 2026-12-24)
qr.html                 태블릿: QR 표시
admin/index.html        관리자: 로그인, 오늘의 출석, 출석 통계, 학생 관리, 출석 설정
resource/scss/          style.scss(진입 파일), _index.scss, reset, common, component, main, sub
resource/css/           컴파일 결과 (.map 없음)
resource/js/            config.js, api.js, student.js, status.js, qr.js, admin.js
resource/img/
supabase/attendance.sql DB
.vscode/settings.json   SCSS 저장 시 resource/css로 컴파일, .map 생성 안 함
```

- `config.js`에 출석 프로젝트의 `SUPABASE_URL`과 publishable 키를 둔다. secret, service_role 키는 넣지 않는다.
- 순수 JavaScript로 작성한다.
- SCSS는 `@use`와 `@forward`를 파일 상단에 쓰고, 변수와 믹스인은 `_index.scss`로 모은다. 클래스는 BEM으로 작성한다. 예: `att-card__title`
- 관리자 로그인은 supabase-js 이메일 로그인을 사용한다. 계정은 출석 프로젝트에 따로 만든다(주보 계정과 별개).
- 모든 페이지에 `<meta name="robots" content="noindex, nofollow">`를 넣는다.
- QR 그리기는 `qrcode-generator` 같은 브라우저용 라이브러리를 버전을 고정해 사용한다. 외부 QR 생성 서비스에 주소를 보내지 않는다.
- GitHub Pages의 하위 경로에서 열리므로 파일 경로는 `/`로 시작하지 않는 상대 경로로 쓴다.

## 3. 디자인 방향

깔끔하고 한눈에 들어오며, 올드하지 않고 세련되게.

- 서체는 주보와 같은 Pretendard. 굵기와 크기 차이로 정보의 순서를 보여준다.
- 바탕은 밝은 중립색, 내용은 흰색 카드. 그림자 대신 얇은 선과 넉넉한 여백을 쓴다.
- 강조색은 코발트 파랑 하나만 사용한다. 버튼·링크·포커스는 `#2457c5`, 연한 `#7aa0ea`는 점·짧은 선 같은 장식에만 쓴다. 주보 색을 참고하지 않고, AI 서비스 느낌의 색(주황·크림, 보라·남보라 그라데이션, 청록)은 쓰지 않는다. 바탕과 회색은 차가운 회색 계열.
- 그라데이션, 여러 색의 카드, 이모지 아이콘은 쓰지 않는다.
- 학생 화면은 한 화면에 한 가지 일만 보여준다. 버튼 높이는 52px 이상, 입력창 글자는 16px 이상.
- 출석 완료 화면은 이름과 완료 문구를 크게 보여주고, 짧은 체크 애니메이션만 넣는다. `prefers-reduced-motion`이면 생략한다.
- 관리자 화면은 숫자를 먼저, 표를 다음에 둔다. 모바일에서는 표를 한 줄 목록으로 바꾼다.
- 태블릿 화면은 QR을 가장 크게, 멀리서도 읽히는 글자로 현재 상태와 출석 시간을 보여준다.
- 화면 구성은 기획서 6장의 구성안을 따른다. 색과 형태까지 똑같이 옮길 필요는 없다.
- 접근성: 모든 입력창에 label, 캡션과 오류는 `aria-describedby`, 결과는 `role="status"`, 키보드 포커스 표시. 명도 대비 기준을 반드시 맞출 필요는 없지만 본문 글자는 진한 색으로 읽기 편하게 한다.

## 4. 함수 호출

`POST {SUPABASE_URL}/rest/v1/rpc/{함수명}`, 헤더는 `apikey`와 `Content-Type: application/json`. 관리자 함수는 supabase-js의 `sb.rpc()`로 호출한다.

### 태블릿과 학생

| 함수 | 넣는 값 | 돌려주는 값 |
| --- | --- | --- |
| `att_tablet_qr` | `p_key` | `state, qr, refresh_in, opens_at, closes_at` |
| `att_start` | `p_qr` | `ticket` (5분) |
| `att_check_in` | `p_ticket, p_name, p_pin` | `name, must_change_pin, recorded, already, pin_ticket, status_ticket` |
| `att_change_pin` | `p_ticket`(pin_ticket), `p_new_pin` | `ok, recorded, status_ticket` |
| `att_my_status` | `p_ticket`(status_ticket), `p_period`(month, half, year, null) | `me, latest, months, ranks` |

- QR은 교회 전용 태블릿이 아니라 선생님 개인 폰·태블릿에서 띄운다(2026-12-23 사용자 결정). 그날 맡은 선생님이 관리자 화면에 로그인해 "QR 띄우기"를 누르면 그 기기에서 QR 화면이 열린다. 키는 그 탭의 sessionStorage에만 두고, 탭을 닫으면 사라진다. 한 번에 한 기기만 연결되며, 다른 기기에서 새로 띄우면 앞 기기는 "QR 화면 연결이 끊겼어요."가 된다
- 완료 화면에는 출석 시각을 보여준다. `att_check_in`, `att_change_pin` 응답의 `checked_at`("HH:MM")을 쓴다
- 태블릿 주소는 `qr.html#key=키`, 학생 주소는 `index.html#qr=값`이다. `#` 뒤의 값은 서버 기록에 남지 않는다. 학생 페이지는 값을 읽은 뒤 주소에서 지운다.
- 태블릿은 `refresh_in`초 뒤에 다시 호출한다. 호출에 실패하면 5초 뒤 다시 시도하고, 만료된 QR은 화면에 남기지 않는다.
- 회원가입은 없다. 관리자가 등록한 학생만 이미 회원인 상태로 로그인한다. 등록되지 않은 이름은 `invalid`로 막히며, 학생 화면에 가입이나 등록 신청 버튼을 만들지 않는다.
- `must_change_pin`이 true면 아직 출석이 저장되지 않은 상태다. 건너뛰기나 나중에 버튼 없이 비밀번호 변경 화면만 보여주고, "비밀번호를 바꾸면 출석이 완료돼요."라고 안내한다. `att_change_pin`이 성공하면 출석도 함께 저장되므로 완료 화면을 보여준다.
- `status_ticket`이 null이면 출석 현황 보기 버튼을 만들지 않는다. 티켓은 `sessionStorage`로 넘기고 주소에 넣지 않는다.
- 비밀번호는 어디에도 저장하지 않는다.

### 상태와 오류 코드

| 코드 | 화면 문구 |
| --- | --- |
| `qr_expired`, `ticket_expired` | 시간이 지났어요. QR을 다시 스캔해 주세요. |
| `before` | 아직 출석 시간이 아니에요. {opens_at}부터 출석할 수 있어요. |
| `ended`, `closed` | 오늘 출석이 끝났어요. 선생님께 말씀해 주세요. |
| `rest`, `none` | 오늘은 출석이 없는 날이에요. |
| `invalid` | 이름 또는 비밀번호를 확인해 주세요. 여러 번 틀렸다면 5분 뒤에 다시 시도하거나 선생님께 말씀해 주세요. |
| `length` | 6~20자로 입력해 주세요. |
| `chars` | 띄어쓰기와 한글은 사용할 수 없어요. 영문·숫자·특수문자만 사용할 수 있어요. |
| `mix` | 영문·숫자·특수문자를 하나씩 포함해 주세요. |
| `initial` | 처음 받은 비밀번호는 사용할 수 없어요. 다른 비밀번호를 입력해 주세요. |
| `same` | 지금과 다른 비밀번호를 입력해 주세요. |
| `tablet_key` | QR 화면 연결이 끊겼어요. 관리자 화면에서 QR 띄우기를 다시 눌러 주세요. |
| `feature_off` | 지금은 볼 수 없는 페이지예요. |

`#qr` 값 없이 학생 페이지를 열면 입력창 없이 "태블릿의 QR을 스캔해 주세요."를 보여준다. 문구 전체 기준은 [.publish-kit/copy-review.md](.publish-kit/copy-review.md)(정중한 해요체 존댓말, 할 일은 "~해 주세요", 사용자 확정 2026-12-25).

비밀번호 규칙

- 공통 초기 비밀번호는 숫자 6자리 그대로다. 처음 로그인할 때만 쓰고, 바로 새 비밀번호로 바꾼다.
- 새 비밀번호는 6~20자이고 영문·숫자·특수문자를 각각 1개 이상 넣는다. 띄어쓰기와 한글은 쓸 수 없다. 서버(`pin_problem`)가 검사하고, 화면에서도 같은 규칙으로 먼저 알려준다.
- 로그인 비밀번호 칸은 초기 비밀번호와 새 비밀번호를 모두 받으므로 숫자 키패드로 고정하지 않는다.
- 함수와 인자 이름의 `pin`(`p_pin`, `must_change_pin` 등)은 그대로 쓴다.

비밀번호 변경 입력창 아래 캡션 (항상 표시, 입력에 맞춰 지킨 항목을 표시)

- 6~20자
- 영문·숫자·특수문자(! @ # $ 등) 하나씩
- 띄어쓰기와 한글은 사용할 수 없어요

### 관리자

| 화면 | 함수 |
| --- | --- |
| 공통 | `att_is_admin()`, `att_admin_settings()` |
| 오늘의 출석 | `att_admin_today(p_date)`, `att_admin_set_record(p_session, p_student, p_present)`, `att_admin_extend(p_session, p_close_time)`, `att_admin_close(p_session)`, `att_admin_backup_today(p_session, p_on)` |
| 학생 관리 | `att_admin_students()`, `att_admin_add_student(p_name, p_confirmed, p_group, p_rank_name_public)`, `att_admin_update_student(p_id, p_name, p_group, p_rank_name_public, p_is_active)`, `att_admin_reset_pin(p_id)`, `att_admin_delete_student(p_id)` |
| 그룹 (2차) | `att_admin_groups()`, `att_admin_save_group(p_id, p_name, p_sort_order)`, `att_admin_delete_group(p_id)`, `att_admin_move_students(p_students, p_group)`, `att_admin_promote_grades()` (학년 올리기, `{deleted, moved}` 반환) |
| 출석 통계 (2차) | `att_admin_stats(p_from, p_to, p_group)`, `att_admin_student_detail(p_id)` |
| 출석 설정 | `att_admin_save_settings(p)`, `att_admin_save_special_day(p_date, p_is_rest, p_open, p_close)`, `att_admin_delete_special_day(p_date)`, `att_admin_connect_tablet()`, `att_admin_backup_qr(p_renew)` |

- 등록과 초기화를 하면 비밀번호가 공통 초기 비밀번호로 정해진다. 출석 설정의 `initial_pin`에서 확인하고 바꾼다. 값이 없으면 등록할 수 없다.
- 학생 목록에서 `must_change_pin`이 true인 학생은 '비밀번호 변경 전'으로 표시한다.
- 초기 비밀번호 값은 코드, 문서, 커밋에 적지 않는다.
- 태블릿 키는 한 번만 돌아온다. 창을 닫으면 화면과 변수에서 지운다.
- 마감과 삭제는 실행 전에 인원 또는 이름을 보여주고 다시 확인한다.
- `unclosed_dates`가 있으면 오늘의 출석 위에 마감하지 않은 날짜를 알린다. 예배가 없던 날이면 마감하지 말고 확인이 필요하다고 안내한다.

## 5. 기능 노출

모든 기능을 만들되 2차 기능은 처음에 숨긴다. 출석 설정 화면의 기능 노출 영역에서 켜고 끈다.

| 설정 | 기본 | 켜면 보이는 것 |
| --- | --- | --- |
| `feature_student_status` | 꺼짐 | 학생 완료 화면의 출석 현황 보기 버튼과 현황 페이지 |
| `feature_rank` | 꺼짐 | 현황 페이지의 순위. 현황 페이지가 켜져 있어야 보임. 당분간 쓰지 않을 예정이지만 지우지 않고 꺼 둔다. 학생 화면 순위는 시상대 모양(2위·1위·3위)으로 인원수와 출석 횟수만 보여 주고 이름은 보여 주지 않는다(사용자 결정 2026-12-24) |
| `feature_admin_stats` | 꺼짐 | 관리자 메뉴의 출석 통계와 학생 상세. 출결은 연도별로 관리한다: 매년 1월 1일부터 출석 횟수를 0에서 다시 센다(사용자 확인), 지난 해 기록은 지우지 않고 남겨 둔다(고3 학년 올리기 삭제는 예외). 학생 화면 기간(이번 달·반기·올해)은 모두 그해 안에서만 센다(사용자 결정 2026-12-24). 관리자 출석 통계 기간 버튼 순서는 올해(기본) · 반기 · 이번 달 · 기간 설정(사용자 결정 2026-12-25) |
| `feature_special_days` | 꺼짐 | 출석 설정의 특정일 카드(평일 출석일 추가, 쉬는 주일). 평소에는 쓰지 않고 테스트·행사 때만 켠다. 꺼도 이미 저장한 특정일은 서버에서 그대로 동작한다. 화면에는 오늘 이후 특정일만 보인다(사용자 결정 2026-12-24) |
| `feature_groups` | 꺼짐 | 그룹 관리와 그룹별 보기. 출석 설정 화면의 스위치 이름은 "학년"(사용자 확정 2026-12-25). 그룹은 학년으로 쓴다: 중1, 중2, 중3, 고1, 고2, 고3(이 순서). 6개는 SQL이 만들어 두고 화면에서 이름 변경·추가·삭제는 하지 않는다. 켜면 학생 관리(등록·수정 때 학년 고르기, 명단에 학년, 학년별 거르기), 오늘의 출석(명단에 학년, 학년별 거르기), 출석 통계(학생별 기록 표 첫 열에 학년, 학년 고르기)에 학년이 나온다. 학년 없는 학생도 허용("학년 없음"). 학년은 관리자 화면에서만 보인다. 학생·태블릿 화면(index.html, status.html, qr.html)과 학생용 함수 응답에는 학년이나 그룹이 드러나지 않게 한다(학생 순위도 학년 구분 없이 전체 기준, 사용자 결정 2026-12-25). 학년 올리기(12월 마지막 예배 뒤 관리자가 직접 실행): 버튼은 학생 관리 화면 아래 카드. 고3 학생은 청년부로 가므로 쉬는 중인 학생까지 출석 기록과 함께 DB에서 삭제하고, 나머지는 한 학년씩 올린다. 실행 전에 삭제할 고3 이름과 학년별 인원을 보여 주고 다시 확인한다(사용자 결정 2026-12-24) |

꺼진 메뉴는 CSS로 가리지 말고 화면에 만들지 않는다. 학생용 현황과 순위는 서버에서도 막혀 있다.

## 6. 작업 순서

1. 2번의 폴더 구조와 `.vscode/settings.json`을 만들고, 7번의 Supabase 설정을 진행한다.
2. 색, 글자, 버튼, 입력창, 카드 등 공통 스타일을 만든다.
3. 학생 출석 입력 화면 하나를 완성해 사용자에게 디자인을 확인받는다. 확인 전에는 다른 화면을 만들지 않는다.
4. 학생 나머지 화면과 태블릿 화면을 만든다.
5. 관리자 오늘의 출석, 학생 관리, 출석 설정을 만든다.
6. 2차 기능(출석 현황, 순위, 출석 통계, 그룹)을 만들고 꺼 둔다.
7. 가짜 학생 3명으로 등록, 출석, 비밀번호 변경, 마감, 정정까지 확인한다. 휴대폰, 태블릿, PC 폭에서 화면을 점검한다.

## 7. Supabase와 GitHub 설정 (클로드 코드가 진행)

사용자는 Supabase 설정을 직접 하지 않는다. 클로드 코드가 크롬 데브툴즈로 대시보드를 열어 진행한다.

### 규칙

- Supabase와 GitHub 로그인은 사용자가 크롬 창에서 직접 한다. 비밀번호를 채팅으로 묻지 않는다.
- 실행 전에 대시보드의 프로젝트가 `hgnn-youth-attendance`이고 주소가 `config.js`의 `SUPABASE_URL`과 같은지 확인한다. 주보 프로젝트에서는 실행하지 않는다.
- `supabase/attendance.sql`과 아래 구문만 실행한다. 다른 SQL이 필요하면 내용을 쉬운 말로 설명하고 사용자 확인을 받는다.
- 기존 테이블과 데이터를 삭제하거나 바꾸는 작업, 결제, 요금제, 프로젝트 삭제 화면은 건드리지 않는다.
- secret, service_role 키는 열람하거나 복사하지 않는다.

### 순서

1. 출석 프로젝트 SQL Editor에서 `supabase/attendance.sql` 전체를 실행한다. 오류가 나면 임의로 고쳐 다시 실행하지 말고 오류 내용을 사용자에게 알린다.
2. 사용자가 출석 프로젝트 Authentication → Users에서 관리자 계정을 직접 만든다. 그 이메일을 파일 맨 아래 6번 구문으로 등록한다.
3. 공통 초기 비밀번호를 사용자에게 묻고, 파일 맨 아래 7번 구문으로 저장한다. 이 값은 파일이나 커밋에 남기지 않는다.
4. 확인: `attendance_settings`가 1행인지, 관리자가 등록되었는지, 새 테이블 7개에 RLS가 켜져 있는지, 프로젝트 리전이 어디인지 확인해 사용자에게 알린다.
5. GitHub 저장소는 이름과 공개 여부를 사용자에게 확인받은 뒤 만든다. 푸시 전에 학생 이름, 초기 비밀번호, 태블릿 키가 파일에 없는지 검색한다.

일요일이 아닌 날에 테스트하려면 출석 설정에서 오늘 날짜를 특정일로 추가하고, 테스트가 끝나면 지운다.
