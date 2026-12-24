/* =========================================================
   학생: 내 출석 현황 (status.html, 2차 기능)
   - 출석 완료 화면의 "내 출석 현황 보기"가 sessionStorage 에 넣은 티켓으로 들어옴 (주소에 넣지 않음)
   - att_my_status 만 호출 (테이블 직접 조회 금지)
   - 학생 화면은 기간 고르기, 내 기록, 출석 순위까지만 (월별·최근 예배는 관리자 통계에서 봄)
   - 순위 기능이 꺼져 있으면(ranks 가 null) 순위 영역을 만들지 않음
   - 순위에는 이름을 보여주지 않음 (names 는 읽지 않음)
========================================================= */
(function () {
  const $ = (id) => document.getElementById(id);

  const views = {
    loading: $('view-loading'),
    notice: $('view-notice'),
    status: $('view-status'),
  };

  // student.js 와 같은 키
  const STATUS_TICKET_KEY = 'att_status_ticket';

  // 이 화면에서 더 볼 수 없는 코드 → 안내 화면으로 바꿈
  const STOP_CODES = ['feature_off', 'ticket_expired'];

  // 지시서 표에 없는 문구: 티켓 없이 이 페이지를 바로 열었을 때
  const NO_TICKET_MESSAGE = {
    title: '출석한 뒤에 볼 수 있어요.',
    desc: '태블릿의 QR을 스캔해 출석하면 완료 화면에서 내 출석 현황을 볼 수 있어요.',
  };

  const periodGroup = $('period-group');
  const periodButtons = Array.from(periodGroup.querySelectorAll('[data-period]'));
  const statusError = $('status-error');

  let ticket = readTicket();
  let period = null;   // 지금 보여주는 기간 (처음은 서버 기본값)
  let busy = false;

  $('today').textContent = attTodayShort();

  function readTicket() {
    try {
      return sessionStorage.getItem(STATUS_TICKET_KEY);
    } catch (err) {
      return null;
    }
  }

  function dropTicket() {
    ticket = null;
    try {
      sessionStorage.removeItem(STATUS_TICKET_KEY);
    } catch (err) {
      // 지울 수 없어도 서버가 만료를 판단함
    }
  }

  function show(name) {
    Object.keys(views).forEach((key) => { views[key].hidden = key !== name; });
    document.querySelectorAll('[data-foot]').forEach((el) => { el.hidden = el.dataset.foot !== name; });
  }

  function showNotice(m) {
    $('notice-title').textContent = m.title;
    $('notice-desc').textContent = m.desc;
    $('notice-desc').hidden = !m.desc;
    show('notice');
  }

  // 서버 응답 코드 → 안내 화면
  function stop(code, hadTicket) {
    if (code === 'ticket_expired') {
      dropTicket();
      showNotice(hadTicket ? attMessage('ticket_expired') : NO_TICKET_MESSAGE);
      return;
    }
    showNotice(attMessage(code));
  }

  /* ---------- 글자 모양 ---------- */

  // 'YYYY-MM-DD' → { y, m, d }
  function parseDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    return { y, m, d };
  }

  // 기간: 12월 1일 ~ 12월 31일
  function rangeText(from, to) {
    const a = parseDate(from);
    const b = parseDate(to);
    if (!a || !b) return '';
    return `${a.m}월 ${a.d}일 ~ ${b.m}월 ${b.d}일`;
  }

  function toInt(n) {
    const v = Number(n);
    return Number.isFinite(v) ? v : 0;
  }

  /* ---------- 그리기 ---------- */

  function setPressed(value) {
    periodButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.period === value));
    });
  }

  function render(res) {
    period = res.period;
    setPressed(period);
    const range = rangeText(res.from, res.to);
    $('period-range').textContent = range ? `${range} 기록` : '';

    renderRecord(res.me || {});
    renderRanks(res.ranks, res.me || {});
  }

  function renderRecord(me) {
    $('stat-present').textContent = String(toInt(me.present));
    $('stat-absent').textContent = String(toInt(me.absent));
    // 출석률: 마감된 예배가 없으면 null → "-" (단위 숨김)
    const hasRate = me.rate !== null && me.rate !== undefined && Number.isFinite(Number(me.rate));
    $('stat-rate').textContent = hasRate ? String(Number(me.rate)) : '-';
    $('stat-rate-unit').hidden = !hasRate;
    if (hasRate) $('stat-rate').removeAttribute('aria-label');
    else $('stat-rate').setAttribute('aria-label', '아직 없어요');
  }

  // ranks 가 null 이면 순위 기능이 꺼진 것 → 영역을 만들지 않음
  // 이름은 보여주지 않음 (ranks[].names 는 읽지 않음). 순위·인원수·출석 횟수만
  function renderRanks(ranks, me) {
    const slot = $('rank-slot');
    slot.replaceChildren();
    slot.hidden = !Array.isArray(ranks);
    if (slot.hidden) return;

    const section = document.createElement('section');
    section.className = 'att-status__section';
    section.setAttribute('aria-labelledby', 'rank-title');

    const title = document.createElement('h2');
    title.className = 'att-status__heading';
    title.id = 'rank-title';
    title.textContent = '출석 순위';
    section.append(title);

    section.append(myRank(me));

    if (me.rank === null || me.rank === undefined) {
      const hint = document.createElement('p');
      hint.className = 'att-status__note';
      hint.textContent = '이 기간에 출석하면 순위에 들어가요.';
      section.append(hint);
    }

    if (!ranks.length) {
      const empty = document.createElement('p');
      empty.className = 'att-status__empty';
      empty.textContent = '아직 순위가 없어요.';
      section.append(empty);
    } else {
      section.append(podium(ranks));
    }

    slot.append(section);
  }

  // 내 순위: [공동] 숫자 위. 순위가 없으면 "-"
  function myRank(me) {
    const hasRank = me.rank !== null && me.rank !== undefined;
    const box = document.createElement('dl');
    box.className = 'att-stat att-stat--row';

    const dt = document.createElement('dt');
    dt.className = 'att-stat__label';
    dt.textContent = '내 순위';

    const dd = document.createElement('dd');
    dd.className = 'att-stat__value';
    if (hasRank && me.tied) {
      const tie = document.createElement('span');
      tie.className = 'att-rank__tie';
      tie.textContent = '공동';
      dd.append(tie);
    }
    const num = document.createElement('span');
    num.textContent = hasRank ? String(toInt(me.rank)) : '-';
    if (!hasRank) num.setAttribute('aria-label', '아직 없어요');
    dd.append(num);
    if (hasRank) {
      const unit = document.createElement('span');
      unit.className = 'att-stat__unit';
      unit.textContent = '위';
      dd.append(unit);
    }

    box.append(dt, dd);
    return box;
  }

  // 시상대: 읽는 순서는 1위 → 2위 → 3위, 보이는 순서는 CSS 로 2위 · 1위 · 3위
  // 서버 순위에 빠진 자리(예: 1, 1, 3)는 옅은 단상에 "-"
  function podium(ranks) {
    const list = document.createElement('ol');
    list.className = 'att-podium';

    [1, 2, 3].forEach((place) => {
      const g = ranks.find((r) => toInt(r.rank) === place);
      const li = document.createElement('li');
      li.className = `att-podium__item att-podium__item--${place}${g ? '' : ' is-empty'}`;

      const members = g ? toInt(g.members) : 0;
      const present = g ? toInt(g.present) : 0;

      // 읽기 프로그램용 한 줄 (예: 1위, 1명, 출석 4회)
      const label = document.createElement('span');
      label.className = 'sr-only';
      label.textContent = g ? `${place}위, ${members}명, 출석 ${present}회` : `${place}위, 없음`;

      // 보이는 모양 (장식)
      const look = document.createElement('span');
      look.className = 'att-podium__look';
      look.setAttribute('aria-hidden', 'true');

      const who = document.createElement('span');
      who.className = 'att-podium__members';
      who.textContent = g ? `${members}명` : '';

      const block = document.createElement('span');
      block.className = 'att-podium__block';
      const rank = document.createElement('span');
      rank.className = 'att-podium__place';
      rank.textContent = g ? `${place}위` : '-';
      block.append(rank);
      if (g) {
        const count = document.createElement('span');
        count.className = 'att-podium__count';
        count.textContent = `출석 ${present}회`;
        block.append(count);
      }

      look.append(who, block);
      li.append(label, look);
      list.append(li);
    });
    return list;
  }

  /* ---------- 불러오기 ---------- */

  async function load(nextPeriod) {
    const hadTicket = Boolean(ticket);
    return attRpc('att_my_status', { p_ticket: ticket, p_period: nextPeriod || null })
      .then((res) => ({ res, hadTicket }));
  }

  async function start() {
    const { res, hadTicket } = await load(null);
    if (!res.ok) {
      if (STOP_CODES.includes(res.code)) stop(res.code, hadTicket);
      else showNotice(attMessage(res.code));
      return;
    }
    render(res);
    show('status');
  }

  function setBusy(on) {
    busy = on;
    periodGroup.setAttribute('aria-busy', String(on));
    periodButtons.forEach((btn) => btn.setAttribute('aria-disabled', String(on)));
    views.status.classList.toggle('is-loading', on);
  }

  periodButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = btn.dataset.period;
      if (busy || next === period) return;

      statusError.textContent = '';
      setPressed(next);
      setBusy(true);
      const { res, hadTicket } = await load(next);
      setBusy(false);

      if (!res.ok) {
        if (STOP_CODES.includes(res.code)) {
          stop(res.code, hadTicket);
          return;
        }
        // 연결 실패: 보던 기간 그대로 두고 알림만
        setPressed(period);
        statusError.textContent = attMessage(res.code).text;
        return;
      }
      render(res);
    });
  });

  start();
})();
