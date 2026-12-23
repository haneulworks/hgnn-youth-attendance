# 청소년부 온라인출석 퍼블리싱 가이드

작성일: 2026-12-23 · 디자인 자료: 없음 (`designSource: none`)

디자인 시안이 없어 제안값으로 작성했고, 2026-12-23 사용자가 확정했습니다. A01 확정(2026-12-23) 때 줄높이·글자 버튼 반경을 확정 화면 값에 맞췄습니다. 기준은 `ATTENDANCE.md` 3장(디자인 방향)이고, 이 가이드와 지시서가 다르면 **지시서가 우선**합니다.
이 가이드, `review-request.md`, `config.json`은 같은 토큰 이름, 브레이크포인트(`bp-sm`~`bp-lg`), 금지 규칙 번호(`R1`~`R5`)를 씁니다. 하나를 바꾸면 나머지도 같이 바꿉니다.

키트 기본 규칙과 다르게 정한 것 (지시서 기준)

- 토큰은 CSS 변수(`--color-*`)가 아니라 **SCSS 변수**(`$color-*`)로 `resource/scss/_index.scss`에 모읍니다. 지시서 2장: "변수와 믹스인은 `_index.scss`로 모은다".
- 클래스는 `l-`·`c-`·`p-` 대신 **`att-` 접두어 BEM** 하나로 씁니다. 지시서 2장 예: `att-card__title`. 공통과 페이지의 구분은 클래스 접두어가 아니라 파일 위치(`config.json`의 `paths`)로 합니다.
- rem 기준은 **1rem = 10px** (`html { font-size: 62.5% }`). 온라인 주보와 같습니다.

## 1. 기본 정보

디자인 시안이 없습니다. 학생 화면은 휴대폰 `375`px을 기준으로 먼저 만들고 넓은 화면에서는 가운데 한 줄로 둡니다. 관리자 화면은 PC `1280`px과 휴대폰을 모두 기준으로 봅니다. 모바일 우선(min-width)으로 작성합니다.

### 브레이크포인트

| 이름 | 범위 | 미디어쿼리 | 기준 화면 | 검수 측정 폭 |
| --- | --- | --- | --- | --- |
| `bp-sm` (휴대폰) | 0 ~ 767px | 기본값 | 학생 화면, 관리자 모바일 | 360, 375, 767 |
| `bp-md` (태블릿) | 768 ~ 1023px | `@include from($bp-tablet)` → `(min-width: 768px)` | 태블릿 QR 화면(세로) | 768, 1023 |
| `bp-lg` (PC) | 1024px 이상 | `@include from($bp-pc)` → `(min-width: 1024px)` | 관리자 PC, 태블릿 가로 | 1024, 1280, 1920 |

`bp-xl`은 쓰지 않습니다. 관리자 화면 폭은 `bp-lg`에서 최대 너비로 막습니다.
검수 측정 폭은 `config.json`의 `widths`와 같습니다.

### 지원 환경

- 브라우저: Chrome·Edge·Safari·Firefox 최신 2개 버전, Samsung Internet 최신
- 기기: iOS 16+ Safari, Android 11+ Chrome, 교회 태블릿(기종 확인 필요)
- 미지원: IE 전체

### 단위 규칙

| 항목 | 규칙 |
| --- | --- |
| rem 기준값 | `html { font-size: 62.5% }` → 1rem = 10px. 루트 크기는 바꾸지 않음 |
| 글자 크기 | `fs(단계)` 함수로만 (2장 타이포그래피) |
| 간격 | `sp(단계)` 함수로만 (2장 간격) |
| px 허용 범위 | 테두리 두께 1px, 미디어쿼리 값 |
| 줄높이 | 단위 없는 배수 (예: `1.5`) |
| 자간 | em (예: `-0.02em`) |
| 폭 | %, `max-width`. 고정 폭은 아이콘·QR만 |

## 2. 디자인 토큰

모든 색·크기·간격은 `_index.scss`의 아래 변수와 함수로만 씁니다. 맞는 토큰이 없으면 임의 값을 쓰지 말고 토큰 추가를 요청합니다(공통실이 추가).

### 컬러 — 원색 팔레트

강조색은 코발트 파랑 하나만 씁니다(지시서 3장, 2026-12-23 사용자 결정). 고대비를 반드시 맞출 필요는 없다는 사용자 결정에 따라 대비는 참고값입니다. 그라데이션, 여러 색의 카드는 쓰지 않습니다.

| 토큰 | 값 | 대비 (WCAG 공식 계산) | 비고 |
| --- | --- | --- | --- |
| `$color-accent` | `#7aa0ea` | 흰 바탕 2.61:1 | **장식만** (점, 짧은 선, 목록 기호). 글자·버튼에 쓰지 않음 |
| `$color-primary` | `#2457c5` | 흰 글자 6.47:1 | 버튼, 링크, 포커스 |
| `$color-primary-hover` | `#1c469f` | | 버튼 hover·눌림 |
| `$color-primary-soft` | `#ecf1fb` | 파랑 글자 5.71:1 | 안내 알림·배지 바탕 |
| `$color-gray-900` | `#17202b` | 흰 16.43:1 | 본문, 제목 |
| `$color-gray-700` | `#4a5563` | 바탕 6.99:1 | 보조 문구 |
| `$color-gray-600` | `#6b7684` | 흰 4.62:1 · 바탕 4.26:1 | 캡션, placeholder |
| `$color-gray-500` | `#a7b0bb` | 흰 2.19:1 | 입력창 테두리 (연하게, 사용자 결정) |
| `$color-gray-200` | `#e1e6eb` | | 카드 테두리, 구분선 |
| `$color-gray-100` | `#f3f6f9` | | 페이지 바탕 (차가운 밝은 회색) |
| `$color-white` | `#ffffff` | | 카드 |
| `$color-success` | `#15803d` | 흰 5.02:1 · 연한 바탕 4.79:1 | 출석 |
| `$color-success-soft` | `#f0fdf4` | | 출석 배지 바탕 |
| `$color-danger` | `#b42318` | 연한 바탕 6.05:1 | 오류, 결석, 삭제 |
| `$color-danger-soft` | `#fef3f2` | | 오류 알림 바탕 |

### 컬러 — 용도별 이름

코드에서는 원색이 아니라 용도별 이름을 씁니다.

| 토큰 | 연결 | 용도 |
| --- | --- | --- |
| `$text-primary` | `$color-gray-900` | 본문, 제목 |
| `$text-secondary` | `$color-gray-700` | 보조 설명, 날짜 |
| `$text-tertiary` | `$color-gray-600` | 캡션, placeholder |
| `$text-inverse` | `$color-white` | 파랑 버튼 위 글자 |
| `$text-link` | `$color-primary` | 링크, 글자 버튼 |
| `$text-error` | `$color-danger` | 오류 메시지 |
| `$bg-page` | `$color-gray-100` | 페이지 바탕 |
| `$bg-surface` | `$color-white` | 카드, 입력창 |
| `$bg-brand` | `$color-primary` | 주 버튼 |
| `$bg-info` | `$color-primary-soft` | 안내 알림 |
| `$bg-error` | `$color-danger-soft` | 오류 알림 |
| `$bg-dim` | `rgba($color-gray-900, 0.5)` | 확인창 뒤 딤 (차가운 회색 기준, 2026-12-23) |
| `$border-default` | `$color-gray-200` | 카드, 구분선 |
| `$border-input` | `$color-gray-500` | 입력창 |
| `$border-focus` | `$color-primary` | 포커스 |
| `$border-error` | `$color-danger` | 오류 입력창 |

### 타이포그래피

- 폰트: `$font-family: 'Pretendard GOV Variable', 'Pretendard GOV', -apple-system, BlinkMacSystemFont, system-ui, sans-serif;` (주보와 같은 CDN v1.3.9)
- 굵기: 400 / 500 / 600 / 700
- 정보의 순서는 색보다 **굵기와 크기 차이**로 보여줍니다(지시서 3장).

| 단계 | 용도 | 크기 | 줄높이 | 굵기 | 자간 |
| --- | --- | --- | --- | --- | --- |
| `tablet-display` | 태블릿 상태 문구 | 48px (bp-lg 56px) | 1.25 | 700 | -0.02em |
| `tablet-body` | 태블릿 출석 시간 | 28px (bp-lg 32px) | 1.4 | 600 | -0.01em |
| `display` | 완료 화면 이름, 관리자 큰 숫자 | 32px | 1.3 | 700 | -0.02em |
| `title` | 화면 제목 ("오늘 출석") | 26px | 1.3 | 700 | -0.02em |
| `subtitle` | 카드 제목 1.4, 안내 제목 1.45 | 20px | 1.4 / 1.45 | 700 | 0 |
| `input` | 입력창 글자 (16px 이상) | 18px | 1.2 | 500 | 0 |
| `body` | 본문 1.6, 날짜 500·1.5, 버튼 700·1.2 | 17px | 1.6 (날짜 1.5, 버튼 1.2) | 400 / 날짜 500 / 버튼 700 | 0 |
| `caption` | 캡션 1.5, 라벨·교회 이름 600·1.4, 알림 500·1.55, 글자 버튼 600·1.2 | 14px | 1.5 (라벨 1.4, 알림 1.55, 글자 버튼 1.2) | 400 / 라벨 600 / 알림 500 | 0 |
| `small` | 바닥 안내, 표 보조 | 13px | 1.5 | 400 | 0 |

사용: `@include type(단계, 굵기, 줄높이)` 또는 `font-size: fs(단계)`. 학생 화면은 화면 폭에 따라 크기를 바꾸지 않습니다.

### 간격

기본 단위는 4px입니다. `sp(단계)`로 씁니다.

| 단계 | 값 | 주 용도 |
| --- | --- | --- |
| `sp(1)` | 4px | 날짜–제목, 목록 사이 |
| `sp(2)` | 8px | 라벨–입력창, 입력창–캡션 |
| `sp(3)` | 12px | 알림 안쪽 묶음 |
| `sp(4)` | 16px | 알림 안쪽 여백, 입력창 좌우 |
| `sp(5)` | 20px | 입력창 사이, 페이지 좌우 여백(bp-sm) |
| `sp(6)` | 24px | 카드 안쪽 여백(bp-sm), 머리–카드 |
| `sp(8)` | 32px | 카드 안쪽 여백(bp-md 이상), 페이지 위 여백 |
| `sp(10)` | 40px | 큰 묶음 사이 |
| `sp(12)` | 48px | 관리자 섹션 사이 |
| `sp(16)` | 64px | 태블릿 QR 주변 |

### 반경·테두리·그림자

그림자 대신 얇은 선과 넉넉한 여백을 씁니다(지시서 3장).

| 토큰 | 값 | 용도 |
| --- | --- | --- |
| `$radius-sm` | 8px | 배지 |
| `$radius-md` | 12px | 버튼, 입력창, 알림, 글자 버튼 |
| `$radius-lg` | 16px | 카드, 확인창 |
| `$radius-full` | 9999px | 점, 토글 |
| `$border-width` | 1px | 모든 테두리 |
| `$focus-width` | 3px | 포커스 outline, 입력창 포커스 고리 |
| 그림자 | 없음 | 포커스 고리(`box-shadow`)만 예외 |

### z-index·트랜지션

| 토큰 | 값 | 용도 |
| --- | --- | --- |
| `$z-skip` | 100 | 본문 바로가기 |
| `$z-dim` | 900 | 확인창 딤 |
| `$z-modal` | 1000 | 확인창 |
| `$z-toast` | 1100 | 저장 알림 |
| `$duration-fast` | 150ms | 색 변화 |
| `$duration-check` | 600ms | 완료 체크 애니메이션 (reduced-motion이면 생략) |
| `$easing-base` | `cubic-bezier(0.4, 0, 0.2, 1)` | 공통 |

## 3. 레이아웃

공통 레이아웃 클래스는 `_common.scss`·`_component.scss`에서만 정의하고 페이지 스타일에서 덮어쓰지 않습니다(`R4`). 예외는 수식어 클래스로 추가합니다.

### 학생 화면 (`.att-page`)

| 항목 | `bp-sm` | `bp-md` 이상 |
| --- | --- | --- |
| 최대 너비 | 440px | 440px, 가로 가운데 |
| 좌우 여백 | `sp(5)` 20px | `sp(5)` |
| 위 여백 | `sp(8)` 32px | 세로 가운데 정렬, 위아래 `sp(10)` |
| 구성 | 머리(교회 이름·제목·날짜) → 카드 1장 → 바닥 안내 | 같음 |

한 화면에 한 가지 일만 보여줍니다. 화면 전환은 `hidden`으로 하고, 한 번에 카드 하나만 보입니다(지시서 3장).

### 태블릿 화면 (`.att-tablet`)

| 항목 | `bp-md` (세로) | `bp-lg` (가로) |
| --- | --- | --- |
| 구성 | 위: 교회 이름·상태 / 가운데: QR / 아래: 출석 시간 | 왼쪽: QR / 오른쪽: 상태·시간 |
| QR 크기 | 화면 짧은 변의 70% | 화면 높이의 70% |
| QR 바탕 | 흰색, 사방 `sp(8)` 여백(조용한 영역) | 같음 |

### 관리자 화면 (`.att-admin`)

| 항목 | `bp-sm` | `bp-md` | `bp-lg` 이상 |
| --- | --- | --- | --- |
| 최대 너비 | 100% | 100% | 1120px |
| 좌우 여백 | `sp(5)` | `sp(8)` | `sp(10)` |
| 메뉴 | 위 가로 스크롤 탭 | 위 탭 | 위 탭 |
| 순서 | 숫자 요약 → 목록 | 같음 | 숫자 요약 → 표 |
| 표 | 한 줄 목록으로 바꿈 | 한 줄 목록 | 표 |

## 4. 컴포넌트

공통 컴포넌트는 `_component.scss`에서만 정의하고, 페이지에서는 클래스를 조합해 씁니다. 클래스는 `att-{이름}`, 종류는 `att-{이름}--{수식어}`, 내부 요소는 `att-{이름}__{요소}`, 상태는 `is-{상태}` 또는 ARIA 속성(`aria-invalid`, `aria-pressed`, `aria-disabled`)입니다.

### 한눈에 보기

| 컴포넌트 | 클래스 | 종류 | 쓰는 화면 | 초안 |
| --- | --- | --- | --- | --- |
| 카드 | `.att-card` | 단일 | 전체 | 있음 |
| 버튼 | `.att-btn` | `--primary` `--secondary` `--danger` / `--block` | 전체 | 있음 (`--danger` 없음) |
| 글자 버튼 | `.att-text-btn` | 단일 | 비밀번호 보기, 관리자 | 있음 |
| 입력창 | `.att-field` | `__input--pin` `__input--with-action` / `__rules` | 학생, 관리자 | 있음 |
| 알림 | `.att-alert` | `--error` `--info` | 전체 | 있음 |
| 안내 화면 | `.att-notice` | 단일 | 학생, 태블릿 | 있음 (페이지 파일에 있음) |
| 배지 | `.att-badge` | `--present` `--absent` `--none` `--pin` | 관리자 | 없음 |
| 숫자 요약 | `.att-stat` | 단일 | 관리자 오늘의 출석·통계 | 없음 |
| 목록·표 | `.att-table` | bp-sm에서 한 줄 목록 | 관리자 | 없음 |
| 탭 메뉴 | `.att-tabs` | 단일 | 관리자 | 없음 |
| 토글 | `.att-switch` | 단일 | 관리자 출석 설정(기능 노출) | 없음 |
| 확인창 | `.att-dialog` | 단일 (`<dialog>`) | 관리자 마감·삭제, 태블릿 키 | 없음 |
| 완료 체크 | `.att-check` | 단일 | 학생 완료 | 없음 |

### 버튼

| 항목 | 값 |
| --- | --- |
| 높이 | 56px (52px 이상, 지시서 3장) |
| 좌우 여백 | `sp(5)` |
| 글자 | `body` / 700 |
| 반경 | `$radius-md` |

| 상태 | `--primary` | `--secondary` | `--danger` |
| --- | --- | --- | --- |
| 기본 | 배경 `$bg-brand`, 글자 `$text-inverse` | 배경 흰색, 테두리 `$border-input`, 글자 `$text-primary` | 배경 흰색, 테두리·글자 `$color-danger` |
| hover·눌림 | 배경 `$color-primary-hover` | 테두리 `$text-secondary` | 배경 `$bg-error` |
| focus | `outline: 3px solid $border-focus; outline-offset: 3px` | 같음 | 같음 |
| 요청 중 | `.is-loading` + `aria-disabled="true"`, 회전 표시(reduced-motion이면 정지), 문구 바뀜 | 같음 | 같음 |
| disabled | 투명도 0.55, `cursor: not-allowed` | 같음 | 같음 |

학생 화면의 주 버튼은 항상 `--block`(폭 100%)입니다.
작은 버튼 `--sm`: 높이 44px, 최소 폭 80px(`$control-min-width-sm`). 글자 수가 달라도 목록의 버튼 폭이 맞게(2026-12-23 사용자 요청).

### 입력창

| 항목 | 값 |
| --- | --- |
| 높이 | 56px |
| 글자 | `input` 18px (iOS 확대 방지, 16px 이상) |
| 테두리·반경 | 1px `$border-input` / `$radius-md` |
| 라벨↔입력창 | `sp(2)` |
| 입력창↔캡션 | `sp(2)` |
| 입력창 사이 | `sp(5)` |
| 안쪽 아이콘 | 20px(`$field-icon-size`), 오른쪽 여백 `sp(4)`(입력창 좌우 여백과 같음), 글자와 간격 `sp(2)`, 아이콘 있는 칸 오른쪽 안쪽 여백 4.4rem(`$field-icon-space`) |

입력창 안 아이콘 규칙(2026-12-23 사용자 요청): select 화살표, time 시계, date 달력은 모두 같은 크기·같은 위치. select는 기본 화살표 대신 `$text-secondary` 색 꺾쇠(`$field-select-icon`), time·date는 브라우저 아이콘을 그대로 두고 크기·위치만 맞추며 누름 영역 36px 이상(Firefox는 기본 아이콘).
카드 머리 줄의 도구 입력칸(오늘의 출석 날짜, 학생 관리 이름 검색)은 `--inline`: `bp-md` 이상에서 라벨과 입력칸을 한 줄에 둠(2026-12-23 사용자 요청). 폼 안 입력칸에는 쓰지 않음.

상태: focus는 테두리 `$border-focus`와 안쪽 1px 고리(테두리 2px처럼 보임), 바깥 3px 옅은 고리 / 오류 `aria-invalid="true"`는 같은 방식에 `$border-error` / placeholder `$text-tertiary`.
비밀번호 칸: `type="password"`, `maxlength="20"`, 숫자 키패드로 고정하지 않음(초기 비밀번호 숫자 6자리와 영문·숫자·특수문자를 섞은 새 비밀번호를 모두 받음, 2026-12-23 사용자 결정), 글자 간격 0.3em, 오른쪽 "보기" 글자 버튼(`aria-pressed`). 비밀번호 변경 화면은 입력창 아래 규칙 목록(`__rules`)을 항상 보여주고, 입력에 맞춰 지킨 항목을 표시합니다(지시서 4장).
모든 입력창에 `label`, 캡션과 오류는 `aria-describedby`로 연결합니다.

### 알림

| 항목 | 값 |
| --- | --- |
| 안쪽 여백 | `sp(4)` |
| 글자 | `caption` / 500 |
| 왼쪽 표시 | 4px 세로 막대 (오류: 빨강, 안내: `$color-accent`) |
| 반경 | `$radius-md` |

결과·오류 영역은 `role="status"`입니다. 비어 있으면 보이지 않습니다.

### 배지 (관리자)

| 종류 | 글자 | 바탕 | 문구 |
| --- | --- | --- | --- |
| `--present` | `$color-success` | `$color-success-soft` | 출석 |
| `--absent` | `$color-danger` | `$bg-error` | 결석 |
| `--none` | `$text-secondary` | `$bg-page` | 미확인 |
| `--pin` | `$color-primary` | `$bg-info` | 비밀번호 변경 전 |

색만으로 구분하지 않고 항상 문구를 함께 씁니다. 높이 28px, 좌우 `sp(2)`, `small` / 600, `$radius-sm`.

### 숫자 요약 (관리자)

숫자를 먼저, 표를 다음에 둡니다(지시서 3장). 카드 안에 이름(`caption`, `$text-secondary`) 아래 숫자(`display`, 700). `bp-sm` 2열, `bp-md` 이상 4열.

### 목록·표 (관리자)

`bp-lg`에서는 표(행 높이 52px, 구분선 `$border-default`). `bp-lg` 미만은 목록(시안 A, 2026-12-23 사용자 결정): 왼쪽 2줄(윗줄 이름 `body` 600 + 상태 배지, 아랫줄 보조 글자 small `$text-tertiary`), 오른쪽 버튼 묶음은 두 줄 높이의 세로 가운데. 보조 글자가 없으면 한 줄 행, 최소 52px. 긴 이름은 왼쪽 안에서 줄바꿈하고 버튼은 아랫줄로 떨어지지 않음. 버튼이 여러 개인 목록(학생 관리)은 `--actions-below`로 버튼을 다음 줄 오른쪽에 둠.
오늘의 출석 보조 글자: 출석이면 "시각 · QR 출석" 또는 "시각 · 관리자 수동 입력", 결석·미확인은 표시 없음.

### 확인창 (관리자)

`<dialog>` 사용. 마감과 삭제는 실행 전에 인원 또는 이름을 보여주고 다시 확인합니다(지시서 4장). 열 때 포커스를 안으로, ESC로 닫기, 닫으면 열었던 버튼으로 포커스를 돌려줍니다. 태블릿 키를 보여준 창은 닫을 때 화면과 변수에서 지웁니다.

### 완료 체크 (학생)

원(지름 72px, 테두리 `$color-primary`) 안의 체크 표시를 `$duration-check` 동안 한 번 그립니다. `prefers-reduced-motion: reduce`면 애니메이션 없이 바로 보여줍니다. 이름은 `display`, 완료 문구는 `subtitle`.

## 5. 이미지·아이콘

| 항목 | 규칙 |
| --- | --- |
| 아이콘 | 이모지 아이콘은 쓰지 않음(지시서 3장). 필요한 아이콘은 인라인 SVG, `currentColor` |
| QR | 브라우저용 라이브러리(`qrcode-generator`, 버전 고정)로 그림. 외부 QR 서비스에 주소를 보내지 않음 |
| 이미지 | `resource/img/`. 로고가 필요하면 SVG |
| 파비콘 | `resource/img/`에 두고 상대 경로로 연결 |

## 6. 코딩 규칙

```text
hgnn-youth-attendance/
├─ index.html          학생: 출석 입력, 비밀번호 변경, 완료
├─ status.html         학생: 출석 현황 (2차)
├─ qr.html             태블릿: QR
├─ admin/index.html    관리자
├─ resource/
│  ├─ scss/   style.scss(진입), _index(토큰·믹스인), _reset, _common, _component (공통)
│  │          _main(학생), _sub(태블릿·관리자) (페이지)
│  ├─ css/    style.css (컴파일 결과, .map 없음)
│  ├─ js/     config.js, api.js, student.js, status.js, qr.js, admin.js
│  └─ img/
├─ supabase/attendance.sql
└─ .publish-kit/
```

- SCSS 파일 맨 위에 `@use`·`@forward`. 모든 partial은 `@use 'index' as *`.
- 공통(`_index`·`_reset`·`_common`·`_component`)과 페이지(`_main`·`_sub`) 스타일을 나눕니다. 실제 경로는 `config.json`의 `paths`에 있습니다.
- 파일 경로는 `/`로 시작하지 않는 상대 경로(GitHub Pages 하위 경로).
- 모든 페이지에 `<meta name="robots" content="noindex, nofollow">`.
- 인라인 `style` 속성을 쓰지 않습니다.
- JS에서 받은 이름은 `textContent`로만 출력합니다(`innerHTML` 금지).
- 미디어쿼리는 `from()` 믹스인(min-width)만 씁니다. `until()`(max-width)은 쓰지 않습니다.

### 금지 규칙

| 번호 | 금지 | 예 | 대신 |
| --- | --- | --- | --- |
| `R1` | 토큰 없는 값 (색, 간격, 반경, 그림자, z-index, 글자 크기) | `color: #333`, `padding: 7.2rem` | 2장의 토큰, 없으면 토큰 추가 요청 |
| `R2` | 정해진 단위 외 px | `font-size: 15px` | rem·토큰 |
| `R3` | 2~4px 위치 보정 | `top: 2px`, `translateY(1px)` | 줄높이·정렬·박스 크기 |
| `R4` | 공통 컴포넌트 덮어쓰기 | `_main.scss`에서 `.att-btn { height: … }` | 수식어 클래스 추가 |
| `R5` | 정해진 브레이크포인트 외 미디어쿼리 | `@media (max-width: 900px)` | `from($bp-tablet)`, `from($bp-pc)` |

프로젝트 추가 규칙

- `R6`: 그라데이션, 여러 색의 카드, 이모지 아이콘 금지 (지시서 3장)
- `R7`: `$color-accent`(#7aa0ea)를 글자색·버튼 배경으로 쓰지 않음

## 7. 접근성

- 대비: 본문 글자는 읽기 편한 진한 색을 쓴다. 고대비 기준(4.5:1, 3:1)을 반드시 맞출 필요는 없다(2026-12-23 사용자 결정)
- 포커스: `:focus-visible`에 3px `$border-focus` outline. `outline: none`만 단독으로 쓰지 않음
- 시맨틱: `header` `main` `section`, 제목 단계(h1→h2) 건너뛰지 않기, 클릭 요소는 `button`·`a`
- 입력: 모든 입력창에 `label`, 캡션·오류는 `aria-describedby`, 결과는 `role="status"`
- 움직임: `prefers-reduced-motion: reduce`면 체크 애니메이션·회전 표시 생략
- 터치: 버튼 52px 이상, 글자 버튼 44px 이상
- 본문 바로가기 링크

## 8. 검수 체크리스트

디자인 대조가 없으므로 토큰·규칙·화면 구간 중심으로 봅니다.

**값 (가이드 토큰 ↔ 사이트 계산값)**

- [ ] 글자색·배경색·테두리색이 2장 토큰 중 하나
- [ ] 간격이 `sp()` 단계 중 하나
- [ ] 글자 크기·줄높이·굵기가 2장 타이포 단계와 같음
- [ ] 반경이 `$radius-*` 중 하나
- [ ] 버튼·입력창 높이 56px, 입력 글자 16px 이상
- [ ] 그림자 없음 (포커스 고리 제외)

**반응형**

- [ ] 모든 측정 폭(360·375·767·768·1023·1024·1280·1920)에서 같은 요소 측정
- [ ] 폭이 커질 때 값이 튀거나 역전되는 곳 없음
- [ ] 넘침(가로 스크롤)·겹침·잘림 없음
- [ ] 화면 구간 검사(`kitSweep`)에서 구간 안 튐·역전 없음

**코드**

- [ ] 공통 컴포넌트 덮어쓰기 없음 (`R4`)
- [ ] 금지 규칙 `R1`~`R7` 위반 없음 (`node .publish-kit/kit-scan.js lint`)
- [ ] 접근성(7장) 확인
