# 공통 목록 (common-catalog)

공통실이 관리합니다. 페이지실은 이 목록의 클래스·토큰·믹스인만 조합해 씁니다. 공통 클래스를 페이지 파일에서 덮어쓰지 않습니다(`R4`). 필요한 것이 없으면 `.publish-kit/requests/[코드].md`에 요청합니다.

- 갱신: 2026-12-23 (`.att-table` 목록 모양 시안 A·`--actions-below`, 입력칸 안 아이콘 규칙 `$field-icon-*`·select 꺾쇠·time·date 아이콘 크기, 관리자 화면 A05~A08 공통: `.att-btn--danger` `--sm`, `.att-badge`, `.att-stats`·`.att-stat`, `.att-table`, `.att-tabs`, `.att-switch`, `.att-dialog`, `.att-field-row`, `.att-checkbox`, 관리자 크기 토큰, `$bg-dim` 차가운 회색)
- 이전: 2026-12-23 (색상 변경: 주황 → 코발트 파랑, 회색도 차가운 회색으로. 클래스·토큰 이름은 그대로)
- 이전: 2026-12-23 (A02~A04 공통: 비밀번호 규칙 지킴 상태, 완료 체크 `.att-check`, 태블릿 글자 믹스인, 옛 색 이름 삭제)
- 이전: 2026-12-23 (A01 정리: 토큰 보강, `.att-notice` 공통으로 이동)
- 파일: `resource/scss/_index.scss`(토큰·함수·믹스인), `_reset.scss`, `_common.scss`(body, `.sr-only`, `.skip-link`, 링크 포커스), `_component.scss`(컴포넌트)
- 모든 partial 맨 위: `@use 'index' as *;`
- 1rem = 10px

## 1. 컴포넌트

| 클래스 | 수식어·요소 | 상태 (클래스·ARIA) | 용도 | 쓰는 화면 | 예시 마크업 |
| --- | --- | --- | --- | --- | --- |
| `.att-card` | `__title` (subtitle 700, 줄높이 1.4) `__desc` (body, `$text-secondary`) | | 흰 카드. 안쪽 여백 `sp(6)`, bp-md 이상 `sp(8)`. 테두리 1px `$border-default`, 반경 16px | A01 | `<section class="att-card"><h2 class="att-card__title">…</h2><p class="att-card__desc">…</p></section>` |
| | | | `__desc`가 카드의 첫 요소이거나 첫 요소인 `.sr-only` 제목 바로 뒤에 있으면 위 여백 0 (자동, 수식어 없음. 2026-12-23) | A01 (`#view-form`) | `<section class="att-card"><h2 class="sr-only">…</h2><p class="att-card__desc">…</p></section>` |
| `.att-btn` | `--primary` (파랑 바탕, 흰 글자) `--secondary` (흰 바탕, 테두리) `--danger` (흰 바탕, 빨강 테두리·글자, hover·눌림 연빨강 바탕. 삭제·초기화·마감 확인) `--block` (폭 100%) `--sm` (높이 44px, 좌우 `sp(3)`, caption 600. 표·목록 안. 회전 표시도 작아짐. 최소 폭 8rem(`$control-min-width-sm`, 라벨 길이가 달라도 폭 맞춤. 2026-12-23)) | `:disabled`, `aria-disabled="true"` (투명도 0.55), `.is-loading` (회전 표시, 투명도 0.8, reduced-motion이면 정지), `:focus-visible` (3px outline, offset 3px) | 버튼. 높이 56px 이상, 좌우 `sp(5)`, body 700, 반경 12px | A01 (`--primary --block`), A03 (`--secondary --block` 보조 버튼 가능), A06~A08 (`--sm`, `--danger`) | `<button class="att-btn att-btn--primary att-btn--block" type="submit">출석하기</button>` · `<button class="att-btn att-btn--secondary att-btn--sm" type="button">출석 취소</button>` · `<button class="att-btn att-btn--danger" type="button">삭제</button>` |
| `.att-text-btn` | | `aria-pressed`, `:focus-visible` (offset 0) | 글자만 있는 작은 버튼(보기/숨기기). 높이 44px 이상, caption 600, `$text-link`, 반경 12px | A01 (비밀번호 보기) | `<button class="att-text-btn att-field__action" type="button" aria-pressed="false" aria-controls="input-pin">보기</button>` |
| `.att-field` | `__label` `__control` (상대 위치 상자) `__input` `__input--with-action` (오른쪽 버튼 자리 7.2rem) `__input--pin` (숫자 간격 0.3em) `__action` (입력창 안 오른쪽) `__caption` `__rules` (항상 보이는 규칙 목록. `li` 기본 = 파랑 점 + `$text-tertiary`, `li.is-met` = 초록 체크 + `$text-secondary`) `--inline` (bp-md 이상 라벨 왼쪽·입력칸 오른쪽 한 줄, 세로 가운데, 사이 `sp(3)`, 라벨 줄바꿈 없음, `__caption`은 다음 줄. bp-sm은 기본과 같음. 카드 머리 줄의 도구 입력칸(날짜, 이름 검색)에만 쓰고 폼 안의 입력칸에는 쓰지 않음) | `__input[aria-invalid="true"]` (빨강 테두리 2px 효과), `:focus` (파랑 테두리 + 바깥 3px 고리), 오류+포커스 | 라벨+입력창 묶음. 묶음 사이 `sp(5)` 자동. 입력칸 안 아이콘 규칙: 모두 20px(`$field-icon-size`), 오른쪽 여백 `sp(4)`(입력칸 안쪽 여백과 같음), 글자와 사이 `sp(2)`. `select.att-field__input`은 기본 화살표 대신 꺾쇠 SVG(오른쪽 안쪽 여백 4.4rem, `:disabled` 회색 바탕), `type=time`·`type=date`는 브라우저 아이콘 그대로 크기·위치만 맞춤(누름 영역 36px). 클래스 추가 없이 요소 종류로 적용 | A01, A02 (`__rules`) | `<div class="att-field"><label class="att-field__label" for="input-name">이름</label><input class="att-field__input" id="input-name" aria-describedby="name-caption"><p class="att-field__caption" id="name-caption">…</p></div>`<br>`--inline`: `<div class="att-field att-field--inline att-admin__search"><label class="att-field__label" for="students-search">이름 검색</label><input class="att-field__input" id="students-search" type="search"></div>` |
| `.att-field-row` | | | 입력창 두 칸 한 줄(출석 시작·종료 등). bp-sm은 세로로 쌓이고(사이 `sp(5)`), bp-md 이상 2열(사이 `sp(4)`). 앞뒤 `.att-field`와 `sp(5)` 자동 | A08 | `<div class="att-field-row"><div class="att-field">…시작…</div><div class="att-field">…종료…</div></div>` |
| `.att-checkbox` | `__input` (20px, 파랑 `accent-color`) `__label` (body 500) | `:focus-visible` (3px outline) | 체크박스 한 줄. 높이 44px 이상. 앞뒤 `.att-field`와 `sp(4)` 자동 | A07 (참여 의사 확인) | `<div class="att-checkbox"><input class="att-checkbox__input" type="checkbox" id="student-confirm"><label class="att-checkbox__label" for="student-confirm">참여 의사를 확인했어요</label></div>` |
| `.att-alert` | `--error` (연빨강 바탕, 빨강 글자) `--info` (연파랑 바탕, 기본 글자, 파랑 막대) | `:empty`면 숨김 | 결과·오류 알림. 왼쪽 4px 막대, `sp(4)` 여백, caption 500, 반경 12px. `role="status"` | A01 (`--error`) | `<div class="att-alert att-alert--error" id="form-error" role="status" aria-live="polite"></div>` |
| `.att-notice` | `__mark` (가운데 짧은 파랑 선 48×4px) `__title` (subtitle 700, 1.45) `__desc` (body, `$text-secondary`) | | 입력창 없이 안내만 보여주는 화면(불러오는 중, QR 없음, 시간 아님). `.att-card`와 함께 씀. 위아래 `sp(8)`, 가운데 정렬 | A01 (`#view-loading`, `#view-notice`) | `<section class="att-card att-notice"><span class="att-notice__mark" aria-hidden="true"></span><h2 class="att-notice__title">…</h2><p class="att-notice__desc">…</p></section>` |
| `.att-check` | `__icon` (SVG 3.6rem) `__path` (체크 선) | `prefers-reduced-motion: reduce`면 바로 보임 | 완료 체크. 지름 72px 원(테두리 0.3rem `$color-primary`), 체크를 `$duration-check`(600ms) 동안 한 번 그림. 장식이라 `aria-hidden="true"` | A03 | 아래 "완료 체크 마크업" |
| `.att-badge` | (기본: 회색, "쉬는 중" 등) `--present` (초록, 출석) `--absent` (빨강, 결석) `--none` (회색, 미확인) `--pin` (파랑, 비밀번호 변경 전) | | 상태 배지. 높이 28px, 좌우 `sp(2)`, small 600, 반경 8px. **문구를 항상 함께** | A06, A07 | `<span class="att-badge att-badge--present">출석</span>` |
| `.att-stats` / `.att-stat` | `.att-stat__label` (caption 600, `$text-secondary`) `__value` (display 700, 숫자 폭 고정) `__unit` (body 600, "명") | | 숫자 요약. `.att-stats`는 bp-sm 2열, bp-md 이상 4열 그리드. 각 칸은 흰 바탕·얇은 선·반경 16px, 안쪽 `sp(4) sp(5)` → bp-md `sp(5) sp(6)` | A06 | 아래 "숫자 요약 마크업" |
| `.att-table` | `__name` (이름 칸, body 600) `__meta` (small, `$text-tertiary`: "23:13 · QR 출석", "관리자 수동 입력") `__actions` (오른쪽 버튼 묶음) `__empty` (빈 목록 안내) · `--actions-below` (목록 모양에서 버튼을 셋째 줄로, 버튼 여러 개인 목록용) | `td:empty`는 목록 모양에서 숨김 | 목록·표. bp-sm·bp-md는 목록(시안 A): 왼쪽 2줄(윗줄 이름 + 상태 칸 `sp(2)` 간격, 아랫줄 `__meta` 위 `sp(1)`), 오른쪽 `__actions`는 두 줄 높이 세로 가운데(왼쪽과 `sp(3)`), 행 위아래 `sp(3)`, 52px 이상. `__meta`가 비면 한 줄 행. 긴 이름은 왼쪽 안에서 줄바꿈. bp-lg는 표(행 52px, 구분선). `.att-card` 안에 넣어 씀 | A06, A07 (`--actions-below`), A08 (특정일 목록) | 아래 "목록·표 마크업" |
| `.att-tabs` | `__list` `__item` | `aria-current="page"` 또는 `aria-selected="true"` (파랑 글자 + 아래 3px 파랑 선), `:focus-visible` (안쪽 3px outline) | 위 메뉴. 높이 48px, body 600. 넘치면 가로 스크롤 | A06~A08 | 아래 "탭 메뉴 마크업" |
| `.att-switch` | `__input` (화면에서 숨김) `__label` `__text` (body 600) `__track` (바탕과 손잡이) `__desc` (caption, `$text-tertiary`) | `:checked` (파랑 바탕, 손잡이 오른쪽), `:focus-visible` (바탕에 3px outline), `:disabled` (투명도 0.55) | 기능 노출 토글. 줄 높이 44px 이상. 토글끼리 붙으면 사이 구분선 자동 | A08 | 아래 "토글 마크업" |
| `.att-dialog` | `__title` (subtitle 700) `__desc` (body, `$text-secondary`) `__body` (안 내용, 위 `sp(5)`) `__actions` (bp-sm 세로·버튼 폭 100%, bp-md 이상 오른쪽 정렬) | `::backdrop` = `$bg-dim` | 확인창 `<dialog>`. 최대 폭 440px, 안쪽 `sp(6)`, 반경 16px, 얇은 선. `showModal()`로 열기 | A06~A08 | 아래 "확인창 마크업" |
| `.skip-link` | | `:focus`면 화면에 나타남 | 본문 바로가기. `z-index: $z-skip` | A01 | `<a class="skip-link" href="#main">본문 바로가기</a>` |
| `.sr-only` | | | 화면에는 숨기고 화면 읽기 프로그램에만 | 필요한 곳 | `<span class="sr-only">…</span>` |

- `a` 요소는 모두 `focus-ring` 적용(3px outline, offset 2px).
- `[hidden]`은 `display: none !important` (화면 전환은 `hidden`으로).

아직 없는 컴포넌트: 없음 (관리자 레이아웃 `.att-admin`은 페이지 파일 `_sub.scss`에서 `$admin-max`로 만듦). 필요한 것이 있으면 요청하고 직접 만들지 않습니다.

### 숫자 요약 마크업 (A06)

```html
<dl class="att-stats">
  <div class="att-stat"><dt class="att-stat__label">출석</dt><dd class="att-stat__value">12<span class="att-stat__unit">명</span></dd></div>
  <div class="att-stat"><dt class="att-stat__label">미확인</dt><dd class="att-stat__value">5<span class="att-stat__unit">명</span></dd></div>
  <div class="att-stat"><dt class="att-stat__label">결석</dt><dd class="att-stat__value">0<span class="att-stat__unit">명</span></dd></div>
  <div class="att-stat"><dt class="att-stat__label">전체</dt><dd class="att-stat__value">17<span class="att-stat__unit">명</span></dd></div>
</dl>
```

- 숫자는 JS가 `textContent`로 넣습니다. 단위 span을 지우지 않으려면 숫자를 별도 span에 넣거나 숫자와 단위를 함께 다시 만듭니다.

### 목록·표 마크업 (A06, A07)

```html
<section class="att-card">
  <h2 class="att-card__title">명단</h2>
  <table class="att-table">
    <caption>오늘의 출석 명단</caption>
    <thead>
      <tr><th scope="col">이름</th><th scope="col">상태</th><th scope="col">출석 시각</th><th scope="col"><span class="sr-only">정정</span></th></tr>
    </thead>
    <tbody>
      <tr>
        <th class="att-table__name" scope="row">가나다</th>
        <td><span class="att-badge att-badge--present">출석</span></td>
        <td class="att-table__meta">10:12 · 관리자 수동 입력</td>
        <td class="att-table__actions"><button class="att-btn att-btn--secondary att-btn--sm" type="button">출석 취소</button></td>
      </tr>
      <tr>
        <th class="att-table__name" scope="row">라마바</th>
        <td><span class="att-badge att-badge--none">미확인</span></td>
        <td class="att-table__meta"></td>
        <td class="att-table__actions"><button class="att-btn att-btn--secondary att-btn--sm" type="button">출석으로</button></td>
      </tr>
    </tbody>
  </table>
</section>
```

- 마크업 하나로 bp-lg 미만은 한 줄 목록, bp-lg는 표가 됩니다. `thead`·`caption`은 목록 모양에서 화면에만 숨겨지고 읽기 프로그램에는 남습니다.
- 목록 모양(시안 A)은 CSS grid로 칸을 놓습니다. 칸 순서는 위 예시처럼 `__name`(th) → 상태 `td` → `td.__meta` → `td.__actions`.
  - 윗줄: `__name` + 클래스 없는 `td`(상태 배지 칸). 아랫줄: `td.__meta`. 오른쪽: `td.__actions`(두 줄 높이의 세로 가운데라 시각이 있든 없든 버튼 위치가 같음).
  - `__meta`가 비면 아랫줄이 생기지 않고 한 줄 행이 됩니다. 칸 안에 `span.__meta` 하나만 있는 `td`도 아랫줄로 갑니다(특정일 "출석 10:00 ~ 12:00", `:has` 사용).
  - 상태 칸은 배지 폭 아래로 줄지 않고, 긴 이름이 왼쪽 안에서 먼저 줄바꿈합니다. 버튼은 아랫줄로 떨어지지 않습니다.
  - 버튼이 3개쯤 되어 오른쪽에 두면 이름이 좁아지는 목록은 `<table class="att-table att-table--actions-below">`: 버튼 묶음이 셋째 줄(오른쪽 정렬, 위 `sp(2)`)로 갑니다. bp-lg 표 모양은 같습니다.
  - 빈 `td`는 목록에서 자리를 차지하지 않습니다(표에서는 빈 칸으로 남음).
- 버튼이 여러 개면 `__actions` 안에 나란히 둡니다(사이 `sp(2)` 자동). 버튼 문구에 이름을 넣지 않을 때는 `aria-label`로 "가나다 출석 취소"처럼 누구의 버튼인지 알려 주세요.
- 빈 목록: `<tr><td class="att-table__empty" colspan="4">등록된 학생이 없어요.</td></tr>`
- 행은 JS가 `createElement`로 만들고 이름은 `textContent`로 넣습니다.

### 탭 메뉴 마크업 (A06~A08)

링크 방식(화면마다 주소가 다를 때):

```html
<nav class="att-tabs" aria-label="관리자 메뉴">
  <ul class="att-tabs__list">
    <li><a class="att-tabs__item" href="#today" aria-current="page">오늘의 출석</a></li>
    <li><a class="att-tabs__item" href="#students">학생 관리</a></li>
    <li><a class="att-tabs__item" href="#settings">출석 설정</a></li>
  </ul>
</nav>
```

탭 방식(한 화면 안에서 영역만 바꿀 때): `<div class="att-tabs"><div class="att-tabs__list" role="tablist" aria-label="관리자 메뉴"><button class="att-tabs__item" type="button" role="tab" id="tab-today" aria-controls="panel-today" aria-selected="true">오늘의 출석</button>…</div></div>`. 탭 방식이면 좌우 화살표 키 이동을 JS로 넣어야 하므로, 특별한 이유가 없으면 링크 방식을 권합니다.

### 토글 마크업 (A08)

```html
<div class="att-switch">
  <input class="att-switch__input" type="checkbox" role="switch" id="feature-status" aria-describedby="feature-status-desc">
  <label class="att-switch__label" for="feature-status">
    <span class="att-switch__text">출석 현황 페이지</span>
    <span class="att-switch__track" aria-hidden="true"></span>
  </label>
  <p class="att-switch__desc" id="feature-status-desc">…</p>
</div>
```

- `input`은 `label` 바로 앞에 둡니다(선택자 `input + label`). `__desc`는 없어도 됩니다.
- 켜짐·꺼짐은 손잡이 위치(오른쪽·왼쪽)와 바탕색으로 구분하고, 읽기 프로그램은 `role="switch"`의 켬/끔 상태를 읽습니다.

### 확인창 마크업 (A06~A08)

```html
<dialog class="att-dialog" id="dialog-close" aria-labelledby="dialog-close-title" aria-describedby="dialog-close-desc">
  <h2 class="att-dialog__title" id="dialog-close-title">오늘 출석을 마감할까요?</h2>
  <p class="att-dialog__desc" id="dialog-close-desc">출석 12명, 미확인 5명이에요. 미확인은 결석으로 바뀌어요.</p>
  <div class="att-dialog__actions">
    <button class="att-btn att-btn--secondary" type="button" value="cancel">취소</button>
    <button class="att-btn att-btn--primary" type="button" value="confirm">마감하기</button>
  </div>
</dialog>
```

- `dialog.showModal()`로 엽니다(포커스가 안으로 들어가고 ESC로 닫힘). 닫으면 열었던 버튼으로 포커스를 돌려줍니다(JS).
- 버튼 순서는 취소 → 실행. bp-sm에서는 세로로 꽉 차게(취소 위, 실행 아래), bp-md 이상에서는 오른쪽 정렬(실행이 오른쪽 끝).
- 삭제·비밀번호 초기화는 실행 버튼에 `att-btn--danger`. 입력이 필요하면 `__desc` 아래 `<div class="att-dialog__body">`에 `.att-field`를 넣습니다.
- 예비 QR처럼 다시 보여 주면 안 되는 값은 닫을 때(`close` 이벤트) 내용을 지웁니다.

### 비밀번호 규칙 목록 마크업 (A02)

지킴 상태는 JS가 `li`에 `is-met` 클래스를 붙였다 뗍니다. 색만으로 구분하지 않도록 모양도 점에서 체크로 바뀝니다. 화면 읽기용 상태 문구는 `li` 끝의 `.sr-only`에 JS가 `textContent`로 넣습니다.

```html
<ul class="att-field__rules" id="pin-rules">
  <li class="is-met" data-rule="length">6~20자<span class="sr-only">, 지켰어요</span></li>
  <li data-rule="mix">영문·숫자·특수문자 각 1개 이상<span class="sr-only">, 아직이에요</span></li>
  <li data-rule="chars">띄어쓰기·한글 불가<span class="sr-only">, 아직이에요</span></li>
</ul>
```

- 입력창에 `aria-describedby="… pin-rules"`로 목록을 연결합니다. 글자를 칠 때마다 읽히지 않도록 목록에 `aria-live`는 붙이지 않는 것을 권합니다(제출 시 오류는 `.att-alert`의 `role="status"`가 알림).
- `data-rule` 이름과 문구는 페이지실이 `attPinProblem`·`ATT_MESSAGES`에 맞춰 정합니다. 위 문구는 예시입니다.

### 완료 체크 마크업 (A03)

```html
<div class="att-check" aria-hidden="true">
  <svg class="att-check__icon" viewBox="0 0 24 24" focusable="false">
    <path class="att-check__path" d="M5 12.5l4.5 4.5L19 7.5" pathLength="1"/>
  </svg>
</div>
```

- `pathLength="1"`이 있어야 그리는 애니메이션이 맞습니다(`stroke-dasharray: 1`).
- 애니메이션은 요소가 보일 때(`hidden`이 풀릴 때) 시작합니다. 다시 보여줄 때도 `hidden`을 풀면 다시 그려집니다.
- 이름은 `type(display, 700, 1.3)` + `letter-spacing: -0.02em`, 완료 문구는 `subtitle` (가이드 4장). 완료 문구는 `role="status"`인 곳에 넣습니다.

## 2. 토큰 (`_index.scss`)

### 색 — 원색 팔레트

| 이름 | 값 |
| --- | --- |
| `$color-accent` | `#7aa0ea` (장식만. 글자·버튼에 쓰지 않음, `R7`) |
| `$color-primary` | `#2457c5` |
| `$color-primary-hover` | `#1c469f` |
| `$color-primary-soft` | `#ecf1fb` |
| `$color-gray-900` | `#17202b` |
| `$color-gray-700` | `#4a5563` |
| `$color-gray-600` | `#6b7684` |
| `$color-gray-500` | `#a7b0bb` |
| `$color-gray-200` | `#e1e6eb` |
| `$color-gray-100` | `#f3f6f9` |
| `$color-white` | `#ffffff` |
| `$color-success` | `#15803d` |
| `$color-success-soft` | `#f0fdf4` |
| `$color-danger` | `#b42318` |
| `$color-danger-soft` | `#fef3f2` |

### 색 — 용도별 이름 (코드에서는 이것을 씀)

| 이름 | 값 | 용도 |
| --- | --- | --- |
| `$text-primary` | gray-900 `#17202b` | 본문, 제목 |
| `$text-secondary` | gray-700 `#4a5563` | 보조 설명, 날짜 |
| `$text-tertiary` | gray-600 `#6b7684` | 캡션, placeholder |
| `$text-inverse` | white `#ffffff` | 파랑 버튼 위 글자 |
| `$text-link` | primary `#2457c5` | 링크, 글자 버튼 |
| `$text-error` | danger `#b42318` | 오류 메시지 |
| `$bg-page` | gray-100 `#f3f6f9` | 페이지 바탕 |
| `$bg-surface` | white `#ffffff` | 카드, 입력창 |
| `$bg-brand` | primary `#2457c5` | 주 버튼 |
| `$bg-info` | primary-soft `#ecf1fb` | 안내 알림 |
| `$bg-error` | danger-soft `#fef3f2` | 오류 알림 |
| `$bg-dim` | `rgba($color-gray-900, 0.5)` = `rgba(23, 32, 43, 0.5)` | 확인창 뒤 딤 (차가운 회색, 2026-12-23) |
| `$border-default` | gray-200 `#e1e6eb` | 카드, 구분선 |
| `$border-input` | gray-500 `#a7b0bb` | 입력창 (연하게. 고대비는 필수 아님, 사용자 결정) |
| `$border-focus` | primary `#2457c5` | 포커스 |
| `$border-error` | danger `#b42318` | 오류 입력창 |

옛 이름 `$color-text-sub`, `$color-text-muted`는 지웠습니다(2026-12-23). `$text-secondary`, `$text-tertiary`를 씁니다.

### 글자 — `fs(단계)`, `type(단계, 굵기, 줄높이)`

| 단계 | 값 | 용도 |
| --- | --- | --- |
| `tablet-display` / `tablet-display-lg` | 4.8rem / 5.6rem | 태블릿 상태 문구 (bp-lg에서 `-lg`) |
| `tablet-body` / `tablet-body-lg` | 2.8rem / 3.2rem | 태블릿 출석 시간 (bp-lg에서 `-lg`) |
| `display` | 3.2rem | 완료 화면 이름, 관리자 큰 숫자 |
| `title` | 2.6rem | 화면 제목 |
| `subtitle` | 2rem | 카드 제목, 안내 제목 |
| `body` | 1.7rem | 본문, 버튼 |
| `input` | 1.8rem | 입력창 글자 |
| `caption` | 1.4rem | 라벨, 캡션, 알림 |
| `small` | 1.3rem | 바닥 안내, 표 보조 |

`$font-family`: Pretendard GOV Variable 외 (body에 적용되어 있음)

### 간격 — `sp(단계)`

| 단계 | 1 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 | 16 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 값 | 0.4rem | 0.8rem | 1.2rem | 1.6rem | 2rem | 2.4rem | 3.2rem | 4rem | 4.8rem | 6.4rem |

### 반경·테두리·그림자

| 이름 | 값 | 용도 |
| --- | --- | --- |
| `$radius-sm` | 0.8rem | 배지 (주의: 예전 `$radius-sm`은 12px였음) |
| `$radius-md` | 1.2rem | 버튼, 입력창, 알림, 글자 버튼, 바로가기 |
| `$radius-lg` | 1.6rem | 카드, 확인창 |
| `$radius-full` | 9999px | 점, 막대, 토글 |
| `$border-width` | 1px | 모든 테두리 |
| `$focus-width` | 0.3rem | 포커스 outline, 입력창 바깥 고리 |
| `$shadow-error` | `inset 0 0 0 1px $border-error` | 오류 입력창 (테두리 2px 효과) |
| `$shadow-focus` | `inset 0 0 0 1px $border-focus, 0 0 0 0.3rem rgba(primary, 0.2)` | 입력창 포커스 |
| `$shadow-focus-error` | `inset 0 0 0 1px $border-error, 0 0 0 0.3rem rgba(danger, 0.18)` | 오류 입력창 포커스 |

이 셋 외의 그림자는 쓰지 않습니다.

### z-index·시간

| 이름 | 값 |
| --- | --- |
| `$z-skip` | 100 |
| `$z-dim` | 900 |
| `$z-modal` | 1000 |
| `$z-toast` | 1100 |
| `$duration-fast` | 150ms |
| `$duration-check` | 600ms |
| `$easing-base` | `cubic-bezier(0.4, 0, 0.2, 1)` |

### 크기·화면 폭

| 이름 | 값 | 용도 |
| --- | --- | --- |
| `$control-height` | 5.6rem | 버튼·입력창 높이 |
| `$content-max` | 44rem | 학생 화면 최대 폭 (`.att-page`) |
| `$input-action-space` | 7.2rem | 오른쪽 글자 버튼이 있는 입력창의 오른쪽 여백 |
| `$notice-mark-width` / `$notice-mark-height` | 4.8rem / 0.4rem | 안내 화면 짧은 선 |
| `$rule-dot-size` | 0.5rem | 규칙 목록 점 |
| `$rule-check-width` / `$rule-check-height` / `$rule-check-stroke` | 0.5rem / 0.9rem / 0.2rem | 규칙 목록 체크 |
| `$check-size` | 7.2rem | 완료 체크 원 지름 |
| `$check-ring-width` | 0.3rem | 완료 체크 원 테두리 |
| `$check-icon-size` | 3.6rem | 원 안 체크 SVG |
| `$check-stroke` | 2 (단위 없음) | 체크 SVG 선 두께 (viewBox 24 기준 → 3px) |
| `$admin-max` | 112rem | 관리자 화면 최대 폭 (bp-lg) |
| `$control-height-sm` | 4.4rem | 작은 버튼(`--sm`), 체크박스·토글 줄 최소 높이 |
| `$control-min-width-sm` | 8rem | 작은 버튼(`--sm`) 최소 폭. 한글 4자 라벨이 같은 폭 |
| `$spinner-size` / `$spinner-size-sm` | 1.8rem / 1.4rem | 요청 중 회전 표시 (기본 / 작은 버튼) |
| `$badge-height` | 2.8rem | 배지 |
| `$table-row-height` | 5.2rem | 표·목록 한 줄 최소 높이 |
| `$tab-height` / `$tab-indicator` | 4.8rem / 0.3rem | 탭 높이 / 선택 탭 아래 선 |
| `$switch-width` / `$switch-height` / `$switch-knob` | 4.8rem / 2.8rem / 2rem | 토글 바탕 / 손잡이 |
| `$checkbox-size` | 2rem | 체크박스 |
| `$dialog-max` | 44rem | 확인창 최대 폭 |
| `$bp-tablet` | 768px | bp-md 시작 |
| `$bp-pc` | 1024px | bp-lg 시작 |

## 3. 함수·믹스인

| 이름 | 사용법 | 결과 |
| --- | --- | --- |
| `fs($key)` | `font-size: fs(caption);` | 글자 크기 값 |
| `sp($key)` | `margin-top: sp(5);` `padding: sp(2) sp(4);` | 간격 값 |
| `type($size, $weight: 400, $line: 1.5)` | `@include type(body, 600, 1.6);` | font-size·font-weight·line-height 세 줄 |
| `from($w)` | `@include from($bp-tablet) { … }` | `@media (min-width: 768px)`. 화면 폭 조건은 이것만 씀 (`max-width` 금지, `until()` 없음) |
| `type-tablet-display` | `@include type-tablet-display;` | tablet-display 4.8rem, 700, 1.25, -0.02em. bp-lg(1024px~)에서 5.6rem |
| `type-tablet-body` | `@include type-tablet-body;` | tablet-body 2.8rem, 600, 1.4, -0.01em. bp-lg에서 3.2rem |
| `focus-ring($offset: 0.2rem)` | 선택자 안에서 `@include focus-ring(0.3rem);` | `&:focus-visible { outline: $focus-width solid $border-focus; outline-offset: … }` |
| `sr-only` | `@include sr-only;` (보통은 `.sr-only` 클래스를 씀) | 화면에서 숨김, 읽기 프로그램에는 읽힘 |
| `reduced-motion` | `@include reduced-motion { animation: none; }` | `@media (prefers-reduced-motion: reduce)` |
