/* =========================================================
   관리자: 로그인, 오늘의 출석, 학생 관리, 출석 설정 (admin/index.html)
   - supabase-js 이메일 로그인. 관리자 함수는 sb.rpc() 로만 호출 (테이블 직접 조회 안 함)
   - 서버 문구(error.message)는 그대로 알림에 보여줌. 권한 오류·세션 만료면 로그인 화면으로
   - 학생 이름, 서버 문구는 textContent 로만 넣음 (innerHTML 안 씀)
   - 태블릿 키, 예비 QR 값, 초기 비밀번호는 저장하지 않고 콘솔에도 출력하지 않음
   - 2차 기능(출석 통계, 그룹, 순위 이름 공개) 화면은 만들지 않음
========================================================= */
(function () {
  const $ = (id) => document.getElementById(id);

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const QUIET = 4; // QR 조용한 영역 (모듈 수)
  const MSG_HIDE_MS = 6000; // 성공 알림을 지우기까지
  const TABS = ['today', 'students', 'settings'];

  // session_state 값 → 화면 문구
  const STATE_LABELS = {
    before: '시작 전',
    open: '출석 중',
    ended: '시간 끝 (마감 전)',
    closed: '마감됨',
    rest: '쉬는 날',
    none: '예배 없음',
  };

  const NETWORK_TEXT = attMessage('network').text;
  const NO_ADMIN_TEXT = '출석 관리자 권한이 없어요.';
  const EXPIRED_TEXT = '로그인이 끝났어요. 다시 로그인해 주세요.';

  const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  const views = {
    loading: $('view-loading'),
    login: $('view-login'),
    app: $('view-app'),
  };

  let signedIn = false;     // 관리자 확인까지 끝난 상태
  let settings = null;      // att_admin_settings 응답 (initial_pin 은 지운 뒤 보관)
  let today = null;         // att_admin_today 응답
  let students = [];        // att_admin_students 응답
  let backupValue = null;   // 예비 QR 값 (창이 열려 있는 동안만)

  // ---------------------------------------------------------
  // 공통 도우미
  // ---------------------------------------------------------
  function show(name) {
    Object.keys(views).forEach((key) => { views[key].hidden = key !== name; });
    $('btn-logout').hidden = name !== 'app';
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function button(label, variant, onClick) {
    const btn = el('button', `att-btn att-btn--${variant}`, label);
    btn.type = 'button';
    btn.addEventListener('click', () => onClick(btn));
    return btn;
  }

  // 한국 시간 기준 오늘 (YYYY-MM-DD)
  function seoulToday() {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
  }

  // 'YYYY-MM-DD' → '12.21 일요일'
  function dateLabel(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return iso || '';
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    const weekday = new Intl.DateTimeFormat('ko-KR', { timeZone: 'UTC', weekday: 'long' }).format(d);
    const year = m[1] === seoulToday().slice(0, 4) ? '' : `${m[1]}. `;
    return `${year}${Number(m[2])}.${Number(m[3])} ${weekday}`;
  }

  // 'HH:MM:SS' → 'HH:MM'
  function hhmm(t) {
    return typeof t === 'string' ? t.slice(0, 5) : '';
  }

  // 버튼을 누르는 동안 중복 클릭 막기
  async function withBusy(btn, busyLabel, fn) {
    if (!btn || btn.classList.contains('is-loading')) return undefined;
    const label = btn.textContent;
    btn.classList.add('is-loading');
    btn.setAttribute('aria-disabled', 'true');
    if (busyLabel) btn.textContent = busyLabel;
    try {
      return await fn();
    } finally {
      btn.classList.remove('is-loading');
      btn.removeAttribute('aria-disabled');
      btn.textContent = label;
    }
  }

  function isBusy(btn) {
    return btn.classList.contains('is-loading');
  }

  // 화면 알림 (role=status). 성공은 잠시 뒤 지움
  const msgTimers = new WeakMap();
  function setMsg(box, text, isError) {
    clearTimeout(msgTimers.get(box));
    box.classList.toggle('att-alert--error', !!isError);
    box.classList.toggle('att-alert--info', !isError);
    box.textContent = text || '';
    if (text && !isError) {
      msgTimers.set(box, setTimeout(() => { box.textContent = ''; }, MSG_HIDE_MS));
    }
  }

  function setError(box, text, inputs) {
    box.textContent = text || '';
    (inputs || []).forEach((input) => input.setAttribute('aria-invalid', String(!!text)));
  }

  // ---------------------------------------------------------
  // 서버 호출: 실패해도 예외 없이 { ok, data, message }
  // 권한 오류·세션 만료면 로그인 화면으로 돌아감
  // ---------------------------------------------------------
  function isAuthError(error, status) {
    const msg = String((error && error.message) || '');
    return status === 401 || error.code === '42501' || error.code === 'PGRST301' || /jwt/i.test(msg);
  }

  async function call(name, params) {
    let result;
    try {
      result = await sb.rpc(name, params || {});
    } catch (e) {
      return { ok: false, message: NETWORK_TEXT };
    }
    const { data, error, status } = result;
    if (!error) return { ok: true, data };
    if (isAuthError(error, status)) {
      await expire(error.code === '42501' ? NO_ADMIN_TEXT : EXPIRED_TEXT);
      return { ok: false, auth: true, message: '' };
    }
    // 서버가 던진 한국어 문구는 code 가 있음. 없으면 연결 문제로 봄
    return { ok: false, message: error.code && error.message ? error.message : NETWORK_TEXT };
  }

  // ---------------------------------------------------------
  // 로그인 (A05)
  // ---------------------------------------------------------
  const formLogin = $('form-login');
  const loginEmail = $('login-email');
  const loginPassword = $('login-password');
  const loginError = $('login-error');
  const btnLogin = $('btn-login');

  function showLogin(message) {
    signedIn = false;
    clearAll();
    show('login');
    setError(loginError, message || '', []);
    loginPassword.value = '';
    setSecretVisible(formLogin.querySelector('[data-secret-toggle]'), loginPassword, false);
  }

  // 로그아웃하거나 권한이 없을 때: 받아 둔 내용을 모두 지움
  function clearAll() {
    settings = null;
    today = null;
    resetTodayAuto();
    students = [];
    closeAllDialogs();
    ['today-rows', 'students-rows', 'special-rows', 'unclosed-dates', 'today-tools'].forEach((id) => $(id).replaceChildren());
    $('set-pin').value = '';
    setSecretVisible($('form-pin').querySelector('[data-secret-toggle]'), $('set-pin'), false);
    ['today-msg', 'students-msg', 'settings-msg'].forEach((id) => setMsg($(id), ''));
    $('form-add').reset();
    $('form-special').reset();
    $('students-search').value = '';
  }

  async function expire(message) {
    signedIn = false;
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* 무시 */ }
    showLogin(message);
  }

  formLogin.addEventListener('submit', (e) => {
    e.preventDefault();
    if (isBusy(btnLogin)) return;
    const email = loginEmail.value.trim();
    const password = loginPassword.value;
    if (!email || !password) {
      setError(loginError, '이메일과 비밀번호를 입력해 주세요.', [
        ...(email ? [] : [loginEmail]), ...(password ? [] : [loginPassword]),
      ]);
      (email ? loginPassword : loginEmail).focus();
      return;
    }
    setError(loginError, '', [loginEmail, loginPassword]);

    withBusy(btnLogin, '확인하고 있어요', async () => {
      let res;
      try {
        res = await sb.auth.signInWithPassword({ email, password });
      } catch (err) {
        res = { error: { status: 0 } };
      }
      if (res.error) {
        const wrong = res.error.status === 400;
        setError(loginError, wrong ? '이메일 또는 비밀번호를 확인해 주세요.' : NETWORK_TEXT,
          wrong ? [loginEmail, loginPassword] : []);
        loginPassword.focus();
        return;
      }
      loginPassword.value = '';
      await enter();
    });
  });

  // 로그인된 세션 → 관리자 확인 → 설정 불러오기 → 앱 화면
  async function enter() {
    const admin = await call('att_is_admin');
    if (!admin.ok) {
      if (!admin.auth) showLogin(admin.message);
      return;
    }
    if (admin.data !== true) {
      await expire(NO_ADMIN_TEXT);
      return;
    }
    const res = await call('att_admin_settings');
    if (!res.ok) {
      if (!res.auth) showLogin(res.message);
      return;
    }
    signedIn = true;
    keepSettings(res.data);
    show('app');
    route(false);
  }

  $('btn-logout').addEventListener('click', async () => {
    signedIn = false; // 아래 SIGNED_OUT 알림에서 다시 처리하지 않게
    try { await sb.auth.signOut(); } catch (e) { /* 아래에서 화면은 바꿈 */ }
    showLogin('로그아웃했어요.');
    $('login-title').focus();
  });

  // 다른 탭에서 로그아웃하거나 세션을 새로 받지 못했을 때
  sb.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && signedIn) {
      setTimeout(() => showLogin(EXPIRED_TEXT), 0);
    }
  });

  // ---------------------------------------------------------
  // 탭 (#today, #students, #settings). 새로고침해도 주소로 유지
  // ---------------------------------------------------------
  function currentTab() {
    const name = location.hash.slice(1);
    return TABS.includes(name) ? name : 'today';
  }

  function route(moveFocus) {
    if (!signedIn) return;
    const tab = currentTab();
    document.querySelectorAll('[data-tab]').forEach((a) => {
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== tab; });
    if (moveFocus) $(`${tab}-title`).focus();

    if (tab === 'today') loadToday();
    else scheduleAuto(); // 다른 탭이면 자동 갱신 멈춤
    if (tab === 'students') loadStudents();
    if (tab === 'settings') loadSettings(true);
  }

  window.addEventListener('hashchange', () => route(true));

  // ---------------------------------------------------------
  // 확인창 (<dialog>): 닫으면 연 버튼으로 포커스를 돌려줌
  // ---------------------------------------------------------
  const openers = new WeakMap();

  function openDialog(dialog, opener) {
    openers.set(dialog, opener || document.activeElement);
    dialog.showModal();
  }

  function closeAllDialogs() {
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  }

  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.addEventListener('close', () => {
      const opener = openers.get(dialog);
      openers.delete(dialog);
      if (opener && document.contains(opener) && typeof opener.focus === 'function') opener.focus();
    });
  });

  document.querySelectorAll('[data-dialog-cancel]').forEach((btn) => {
    btn.addEventListener('click', () => btn.closest('dialog').close());
  });

  // 묻고 확인하면 true
  const dialogConfirm = $('dialog-confirm');
  function confirmDialog(opts) {
    $('confirm-title').textContent = opts.title;
    $('confirm-desc').textContent = opts.desc || '';
    $('confirm-desc').hidden = !opts.desc;
    const ok = $('confirm-ok');
    ok.textContent = opts.ok;
    ok.className = `att-btn ${opts.danger ? 'att-btn--danger' : 'att-btn--primary'}`;
    dialogConfirm.returnValue = '';
    return new Promise((resolve) => {
      dialogConfirm.addEventListener('close', () => resolve(dialogConfirm.returnValue === 'confirm'), { once: true });
      openDialog(dialogConfirm, opts.opener);
    });
  }

  // 비밀번호 칸 보기/숨기기 (로그인, 초기 비밀번호)
  function setSecretVisible(btn, input, visible) {
    input.type = visible ? 'text' : 'password';
    btn.textContent = visible ? '숨기기' : '보기';
    btn.setAttribute('aria-pressed', String(visible));
  }

  document.querySelectorAll('[data-secret-toggle]').forEach((btn) => {
    const input = $(btn.getAttribute('aria-controls'));
    btn.addEventListener('click', () => setSecretVisible(btn, input, input.type === 'password'));
  });

  // ---------------------------------------------------------
  // 오늘의 출석 (A06)
  // ---------------------------------------------------------
  const todayMsg = $('today-msg');
  const todayDate = $('today-date');
  let todaySeq = 0;

  function noSession(res) {
    return !res.session_id || res.state === 'none' || res.state === 'rest';
  }

  const todayReset = $('btn-today-reset');
  const todayReload = $('btn-today-reload');
  const todayStamp = $('today-stamp');
  const AUTO_MS = 30000;    // 자동 갱신 간격
  let todayInFlight = 0;    // 진행 중인 att_admin_today 요청 수
  let loadedAt = '';        // 마지막으로 받아 온 서울 시각 'HH:MM'
  let autoTimer = null;     // 자동 갱신 타이머 (하나만)

  // 지금 서울 시각 'HH:MM'
  function seoulNow() {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(new Date());
  }

  // "오늘 보기"는 지난 날짜를 볼 때만
  function syncReset() {
    const hide = (todayDate.value || seoulToday()) === seoulToday();
    if (hide && document.activeElement === todayReset) todayDate.focus();
    todayReset.hidden = hide;
  }

  // 자동 갱신 조건: 로그인, 오늘의 출석 탭, 브라우저 탭이 보임,
  // 보고 있는 날짜가 오늘이고 그날 세션이 시작 전이거나 출석 중(att_admin_today 의 state 가 'before' 또는 'open')
  function autoEligible() {
    return signedIn && currentTab() === 'today' && !document.hidden
      && !!today && !!today.session_id && (today.state === 'open' || today.state === 'before')
      && today.date === seoulToday() && todayDate.value === today.date;
  }

  // 선생님이 누르는 중이면 그 회차는 건너뜀 (확인창, 정정·마감·QR 처리 중, 예비 QR 켜기·끄기, 다른 요청)
  function autoBusy() {
    return todayInFlight > 0
      || !!document.querySelector('dialog[open]')
      || !!document.querySelector('[data-panel="today"] .is-loading')
      || $('backup-on').disabled;
  }

  function stopAuto() {
    clearTimeout(autoTimer);
    autoTimer = null;
  }

  function scheduleAuto() {
    stopAuto();
    if (autoEligible()) autoTimer = setTimeout(autoTick, AUTO_MS);
    renderStamp();
  }

  function autoTick() {
    autoTimer = null;
    if (!autoEligible()) { renderStamp(); return; }
    if (autoBusy()) { scheduleAuto(); return; }
    loadToday(undefined, { silent: true });
  }

  function renderStamp() {
    if (todayReload.classList.contains('is-loading')) {
      todayStamp.textContent = '불러오는 중…';
      return;
    }
    if (!loadedAt) {
      todayStamp.textContent = '';
      return;
    }
    todayStamp.textContent = autoTimer ? `${loadedAt} 기준 · 자동 갱신 중` : `${loadedAt} 기준`;
  }

  // silent: 자동 갱신. 실패해도 문구를 띄우지 않음 (기준 시각만 그대로)
  // 로그아웃·권한 없음: 자동 갱신과 기준 시각을 지움
  function resetTodayAuto() {
    stopAuto();
    loadedAt = '';
    todayStamp.textContent = '';
  }

  async function loadToday(date, opts) {
    const silent = !!(opts && opts.silent);
    const d = date || todayDate.value || seoulToday();
    todayDate.value = d;
    todayDate.max = seoulToday();
    syncReset();
    const mine = ++todaySeq;
    todayInFlight += 1;
    let res;
    try {
      res = await call('att_admin_today', { p_date: d });
    } finally {
      todayInFlight -= 1;
    }
    if (mine !== todaySeq) return;
    if (!res.ok) {
      if (!res.auth && !silent) setMsg(todayMsg, res.message, true);
      scheduleAuto();
      return;
    }
    today = res.data;
    loadedAt = seoulNow();
    renderToday(today);
    scheduleAuto();
  }

  // 다시 그릴 때 명단·도구 버튼의 포커스를 유지 (data-focus-key 로 같은 버튼을 찾음)
  function focusedKey() {
    const a = document.activeElement;
    if (!a || !a.dataset || !a.dataset.focusKey) return '';
    return $('today-rows').contains(a) || $('today-tools').contains(a) ? a.dataset.focusKey : '';
  }

  function focusKey(btn, key) {
    btn.dataset.focusKey = String(key);
    return btn;
  }

  function restoreFocus(key) {
    if (!key) return;
    const target = [...document.querySelectorAll('#today-rows [data-focus-key], #today-tools [data-focus-key]')]
      .find((b) => b.dataset.focusKey === key);
    if (target) target.focus({ preventScroll: true });
  }

  // 화면 그리기 (응답 형태: att_admin_today)
  function renderToday(t) {
    const keep = focusedKey();
    drawToday(t);
    restoreFocus(keep);
  }

  function drawToday(t) {
    const isToday = t.date === seoulToday();
    const list = Array.isArray(t.students) ? t.students : [];

    renderUnclosed(Array.isArray(t.unclosed_dates) ? t.unclosed_dates : []);

    // QR 화면 (오늘만)
    $('today-qr').hidden = !isToday;
    const tablet = $('tablet-state');
    tablet.textContent = t.tablet_online ? 'QR 화면 켜짐' : 'QR 화면 꺼짐';
    tablet.className = `att-badge${t.tablet_online ? ' att-badge--present' : ''}`;

    // 날짜·상태·시간
    $('today-day-title').textContent = isToday ? `오늘 ${dateLabel(t.date)}` : dateLabel(t.date);
    $('today-state').textContent = STATE_LABELS[t.state] || t.state || '';
    const time = t.opens_at && t.closes_at ? `출석 시간 ${t.opens_at} ~ ${t.closes_at}` : '';
    $('today-time').textContent = time;
    $('today-time').hidden = !time;

    const empty = noSession(t);
    $('today-empty').hidden = !empty;
    $('today-empty').textContent = empty
      ? (isToday ? '오늘은 출석이 없는 날이에요.' : '이날은 출석이 없는 날이에요.') : '';
    $('today-body').hidden = empty;
    $('today-list-card').hidden = empty;
    $('today-tools').replaceChildren();
    $('today-rows').replaceChildren();
    $('today-backup').hidden = true;
    if (empty) return;

    // 숫자 요약
    const count = { present: 0, absent: 0, none: 0 };
    list.forEach((s) => { if (count[s.status] !== undefined) count[s.status] += 1; });
    $('stat-present').textContent = String(count.present);
    $('stat-none').textContent = String(count.none);
    $('stat-absent').textContent = String(count.absent);
    $('stat-total').textContent = String(list.length);

    // 도구: 종료 시각 바꾸기, 예비 QR 보기, 마감
    const closed = t.state === 'closed';
    const tools = $('today-tools');
    if (isToday && !closed) {
      tools.appendChild(focusKey(button('종료 시각 바꾸기', 'secondary', (btn) => openExtend(btn)), 'tool:extend'));
      $('today-backup').hidden = false;
      $('backup-on').checked = !!t.backup_qr_enabled;
      setBackupView(!!t.backup_qr_enabled);
    }
    if (t.state === 'open' || t.state === 'ended') {
      tools.appendChild(focusKey(button(isToday ? '출석 마감하기' : '이날 출석 마감하기', 'primary', (btn) => closeSession(btn, count)), 'tool:close'));
    }

    renderTodayRows(list, closed);
  }

  function renderUnclosed(dates) {
    const box = $('unclosed');
    const list = $('unclosed-dates');
    list.replaceChildren();
    box.hidden = dates.length === 0;
    dates.forEach((d) => {
      const li = el('li');
      const btn = button(dateLabel(d), 'secondary', () => {
        loadToday(d);
        $('today-day-title').scrollIntoView({ block: 'start' });
      });
      btn.classList.add('att-btn--sm');
      btn.setAttribute('aria-label', `${dateLabel(d)} 명단 보기`);
      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  const STATUS_BADGE = {
    present: ['att-badge att-badge--present', '출석'],
    absent: ['att-badge att-badge--absent', '결석'],
    none: ['att-badge att-badge--none', '미확인'],
  };

  function renderTodayRows(list, closed) {
    const rows = $('today-rows');
    if (list.length === 0) {
      const tr = el('tr');
      const td = el('td', 'att-table__empty', '등록된 학생이 없어요.');
      td.colSpan = 4;
      tr.appendChild(td);
      rows.appendChild(tr);
      return;
    }
    list.forEach((s) => {
      const tr = el('tr');
      const name = el('th', 'att-table__name', s.name);
      name.scope = 'row';

      const badge = STATUS_BADGE[s.status] || STATUS_BADGE.none;
      const tdState = el('td');
      tdState.appendChild(el('span', badge[0], badge[1]));

      const meta = [];
      if (s.status === 'present' && s.checked_at) meta.push(s.checked_at);
      if (s.status === 'present') {
        if (s.method === 'qr') meta.push('QR 출석');
        else if (s.method === 'admin') meta.push('관리자 수동 입력');
      }
      const tdMeta = el('td', 'att-table__meta', meta.join(' · '));

      // 정정: 출석이면 취소(마감 후에는 결석으로), 아니면 출석으로
      const present = s.status === 'present';
      const label = present ? (closed ? '결석으로' : '출석 취소') : '출석으로';
      const tdAct = el('td', 'att-table__actions');
      const btn = button(label, 'secondary', (b) => setRecord(b, s, !present));
      btn.classList.add('att-btn--sm');
      btn.setAttribute('aria-label', `${s.name} ${label}`);
      focusKey(btn, `row:${s.id}`);
      tdAct.appendChild(btn);

      tr.append(name, tdState, tdMeta, tdAct);
      rows.appendChild(tr);
    });
  }

  function setRecord(btn, s, present) {
    if (!today) return;
    const sessionId = today.session_id;
    withBusy(btn, '', async () => {
      const res = await call('att_admin_set_record', { p_session: sessionId, p_student: s.id, p_present: present });
      if (!res.ok) {
        if (!res.auth) setMsg(todayMsg, res.message, true);
        return;
      }
      setMsg(todayMsg, present ? `${s.name} 학생을 출석으로 바꿨어요.` : `${s.name} 학생의 출석을 취소했어요.`);
      await loadToday(today.date);
    });
  }

  async function closeSession(btn, count) {
    if (!today || isBusy(btn)) return;
    const t = today;
    const ok = await confirmDialog({
      title: t.date === seoulToday() ? '오늘 출석을 마감할까요?' : `${dateLabel(t.date)} 출석을 마감할까요?`,
      desc: `출석 ${count.present}명, 미확인 ${count.none}명이에요. 미확인은 결석으로 바뀌어요.`,
      ok: '마감하기',
      opener: btn,
    });
    if (!ok) return;
    await withBusy(btn, '마감하고 있어요', async () => {
      const res = await call('att_admin_close', { p_session: t.session_id });
      if (!res.ok) {
        if (!res.auth) setMsg(todayMsg, res.message, true);
        return;
      }
      const r = res.data || {};
      setMsg(todayMsg, `마감했어요. 출석 ${Number(r.present) || 0}명, 결석 ${Number(r.absent) || 0}명이에요.`);
      await loadToday(t.date);
    });
  }

  // 종료 시각 바꾸기 (오늘만, att_admin_extend)
  const dialogExtend = $('dialog-extend');
  const extendTime = $('extend-time');
  const extendError = $('extend-error');

  function openExtend(btn) {
    if (!today) return;
    $('extend-desc').textContent = `지금 출석 시간은 ${today.opens_at} ~ ${today.closes_at}이에요. 시작 시각보다 늦게 정해 주세요.`;
    extendTime.value = today.closes_at || '';
    setError(extendError, '', [extendTime]);
    openDialog(dialogExtend, btn);
  }

  $('form-extend').addEventListener('submit', (e) => {
    e.preventDefault();
    const btn = $('btn-extend');
    if (!today || isBusy(btn)) return;
    const value = extendTime.value;
    if (!value) {
      setError(extendError, '새 종료 시각을 넣어 주세요.', [extendTime]);
      extendTime.focus();
      return;
    }
    if (today.opens_at && value <= today.opens_at) {
      setError(extendError, `출석 시작(${today.opens_at})보다 늦은 시각을 넣어 주세요.`, [extendTime]);
      extendTime.focus();
      return;
    }
    const t = today;
    withBusy(btn, '바꾸고 있어요', async () => {
      const res = await call('att_admin_extend', { p_session: t.session_id, p_close_time: value });
      if (!res.ok) {
        if (!res.auth) setError(extendError, res.message, [extendTime]);
        return;
      }
      dialogExtend.close();
      setMsg(todayMsg, `오늘 종료 시각을 ${value}로 바꿨어요.`);
      await loadToday(t.date);
    });
  });

  // 예비 QR 켜기·끄기 (오늘만). "예비 QR 보기"는 켜져 있을 때만 보임
  const backupOn = $('backup-on');
  const backupView = $('btn-today-backup');

  function setBackupView(on) {
    if (!on && document.activeElement === backupView) backupOn.focus();
    backupView.hidden = !on;
  }

  backupOn.addEventListener('change', async () => {
    if (!today) return;
    const on = backupOn.checked;
    backupOn.disabled = true;
    const res = await call('att_admin_backup_today', { p_session: today.session_id, p_on: on });
    backupOn.disabled = false;
    if (!res.ok) {
      backupOn.checked = !on;
      if (!res.auth) setMsg(todayMsg, res.message, true);
      return;
    }
    today.backup_qr_enabled = on;
    setBackupView(on);
    setMsg(todayMsg, on ? '오늘 예비 QR을 켰어요.' : '오늘 예비 QR을 껐어요.');
  });

  // 이 기기에서 QR 띄우기: 키는 변수에 잠깐만 두고 이동
  $('btn-qr-open').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (isBusy(btn)) return;
    const ok = await confirmDialog({
      title: '이 기기에서 QR 화면을 열까요?',
      desc: '다른 기기에 띄운 QR은 끊겨요.',
      ok: 'QR 띄우기',
      opener: btn,
    });
    if (!ok) return;
    await withBusy(btn, '여는 중이에요', async () => {
      const res = await call('att_admin_connect_tablet');
      if (!res.ok || typeof res.data !== 'string' || !res.data) {
        if (!res.auth) setMsg(todayMsg, res.message || NETWORK_TEXT, true);
        return;
      }
      let key = res.data;
      const url = new URL('../qr.html', location.href);
      url.hash = `key=${encodeURIComponent(key)}`;
      key = null;
      res.data = null;
      location.href = url.href;
    });
  });

  // 예비 QR 보기 (인쇄용). 값은 창을 닫으면 지움
  const dialogBackup = $('dialog-backup');
  const backupSvg = $('backup-qr-svg');
  const backupBox = $('backup-qr-box');
  const backupError = $('backup-error');

  function clearBackup() {
    backupValue = null;
    backupSvg.replaceChildren();
    backupSvg.removeAttribute('viewBox');
    backupBox.hidden = true;
  }

  // 학생 주소: index.html#qr=값 (qr.js 와 같은 방식으로 SVG 요소를 직접 만듦)
  function drawQr(svg, value) {
    const url = new URL('../index.html', location.href);
    url.hash = `qr=${encodeURIComponent(value)}`;
    const qr = qrcode(0, 'M');
    qr.addData(url.href);
    qr.make();

    const count = qr.getModuleCount();
    const size = count + QUIET * 2;
    let d = '';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) d += `M${c + QUIET} ${r + QUIET}h1v1h-1z`;
      }
    }

    const bg = document.createElementNS(SVG_NS, 'rect');
    bg.setAttribute('class', 'att-admin__qr-bg');
    bg.setAttribute('width', String(size));
    bg.setAttribute('height', String(size));

    const dots = document.createElementNS(SVG_NS, 'path');
    dots.setAttribute('class', 'att-admin__qr-dots');
    dots.setAttribute('d', d);

    svg.replaceChildren(bg, dots);
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    svg.setAttribute('shape-rendering', 'crispEdges');
  }

  async function fetchBackup(renew) {
    const res = await call('att_admin_backup_qr', { p_renew: renew });
    // 기다리는 동안 창을 닫았으면 그리지 않음
    if (!dialogBackup.open) {
      res.data = null;
      clearBackup();
      return false;
    }
    if (!res.ok || typeof res.data !== 'string') {
      if (!res.auth) backupError.textContent = res.message || NETWORK_TEXT;
      clearBackup();
      return false;
    }
    backupError.textContent = '';
    backupValue = res.data;
    drawQr(backupSvg, backupValue);
    backupBox.hidden = false;
    return true;
  }

  // canRenew: 출석 설정에서 연 창만 "새로 만들기"를 보여 줌 (오늘의 출석에서는 닫기·인쇄하기만)
  function openBackup(btn, canRenew) {
    withBusy(btn, '', async () => {
      clearBackup();
      backupError.textContent = '';
      $('btn-backup-renew').hidden = !canRenew;
      openDialog(dialogBackup, btn);
      await fetchBackup(false);
    });
  }

  dialogBackup.addEventListener('close', clearBackup);

  backupView.addEventListener('click', () => openBackup(backupView, false));
  $('btn-settings-backup').addEventListener('click', (e) => openBackup(e.currentTarget, true));

  $('btn-backup-renew').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (isBusy(btn)) return;
    const ok = await confirmDialog({
      title: '예비 QR을 새로 만들까요?',
      desc: '이전에 인쇄한 예비 QR은 쓸 수 없게 돼요.',
      ok: '새로 만들기',
      danger: true,
      opener: btn,
    });
    if (!ok || !dialogBackup.open) return;
    await withBusy(btn, '만들고 있어요', async () => {
      if (await fetchBackup(true)) backupError.textContent = '';
    });
  });

  $('btn-backup-print').addEventListener('click', () => {
    if (backupValue) window.print();
  });

  todayDate.addEventListener('change', () => {
    syncReset();
    if (todayDate.value) loadToday(todayDate.value);
  });

  todayReset.addEventListener('click', () => loadToday(seoulToday()));

  // 새로고침 (수동): 누르는 동안 disabled, 아이콘 회전, "불러오는 중…". 실패하면 문구를 보여 줌
  todayReload.addEventListener('click', async () => {
    if (todayReload.disabled) return;
    const hadFocus = document.activeElement === todayReload;
    todayReload.disabled = true;
    todayReload.classList.add('is-loading');
    renderStamp();
    try {
      await loadToday();
    } finally {
      todayReload.disabled = false;
      todayReload.classList.remove('is-loading');
      renderStamp();
      if (hadFocus && (!document.activeElement || document.activeElement === document.body)) {
        todayReload.focus({ preventScroll: true });
      }
    }
  });

  // 브라우저 탭이 다시 보이면 조건이 맞을 때 바로 한 번 불러옴. 숨으면 멈춤
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopAuto(); renderStamp(); return; }
    if (!autoEligible()) return;
    if (autoBusy()) scheduleAuto();
    else loadToday(undefined, { silent: true });
  });

  // ---------------------------------------------------------
  // 학생 관리 (A07)
  // ---------------------------------------------------------
  const studentsMsg = $('students-msg');
  const search = $('students-search');

  async function loadStudents() {
    const res = await call('att_admin_students');
    if (!res.ok) {
      if (!res.auth) setMsg(studentsMsg, res.message, true);
      return;
    }
    students = Array.isArray(res.data) ? res.data : [];
    renderStudents();
  }

  function nameKey(s) {
    return String(s || '').replace(/\s+/g, '').toUpperCase();
  }

  function renderStudents() {
    const q = nameKey(search.value);
    const list = q ? students.filter((s) => nameKey(s.name).includes(q)) : students;
    $('students-count').textContent = `${students.length}명`;

    const rows = $('students-rows');
    rows.replaceChildren();
    if (list.length === 0) {
      const tr = el('tr');
      const td = el('td', 'att-table__empty', q ? '찾는 이름이 없어요.' : '등록된 학생이 없어요.');
      td.colSpan = 3;
      tr.appendChild(td);
      rows.appendChild(tr);
      return;
    }

    list.forEach((s) => {
      const tr = el('tr');
      const name = el('th', 'att-table__name', s.name);
      name.scope = 'row';

      // 배지가 없으면 칸을 비워 둠 (목록 모양에서 자리를 차지하지 않음)
      const tdState = el('td');
      const badges = [];
      if (!s.is_active) badges.push(el('span', 'att-badge', '쉬는 중'));
      if (s.must_change_pin) badges.push(el('span', 'att-badge att-badge--pin', '비밀번호 변경 전'));
      if (badges.length) {
        const wrap = el('span', 'att-admin__badges');
        wrap.append(...badges);
        tdState.appendChild(wrap);
      }

      const tdAct = el('td', 'att-table__actions');
      [
        ['수정', 'secondary', (b) => openEdit(b, s)],
        ['비밀번호 초기화', 'secondary', (b) => resetPin(b, s)],
        ['삭제', 'danger', (b) => deleteStudent(b, s)],
      ].forEach(([label, variant, fn]) => {
        const btn = button(label, variant, fn);
        btn.classList.add('att-btn--sm');
        btn.setAttribute('aria-label', `${s.name} ${label}`);
        tdAct.appendChild(btn);
      });

      tr.append(name, tdState, tdAct);
      rows.appendChild(tr);
    });
  }

  search.addEventListener('input', renderStudents);

  // 등록
  const formAdd = $('form-add');
  const addName = $('add-name');
  const addConfirm = $('add-confirm');
  const addError = $('add-error');

  formAdd.addEventListener('submit', (e) => {
    e.preventDefault();
    const btn = $('btn-add');
    if (isBusy(btn)) return;
    const name = addName.value.trim();
    if (!name) {
      setError(addError, '이름을 입력해 주세요.', [addName]);
      addName.focus();
      return;
    }
    if (!addConfirm.checked) {
      setError(addError, '참여 의사를 확인한 뒤 등록해 주세요.', [addName]);
      addName.setAttribute('aria-invalid', 'false');
      addConfirm.focus();
      return;
    }
    setError(addError, '', [addName]);
    withBusy(btn, '등록하고 있어요', async () => {
      const res = await call('att_admin_add_student', {
        p_name: name, p_confirmed: true, p_group: null, p_rank_name_public: false,
      });
      if (!res.ok) {
        if (!res.auth) setError(addError, res.message, [addName]);
        return;
      }
      formAdd.reset();
      setMsg(studentsMsg, `${name} 학생을 등록했어요. 처음 출석할 때 초기 비밀번호를 넣어요.`);
      await loadStudents();
      addName.focus();
    });
  });

  // 수정 (이름, 활동 중/쉬는 중). 그룹·순위 이름 공개는 기존 값 유지
  const dialogEdit = $('dialog-edit');
  const editName = $('edit-name');
  const editActive = $('edit-active');
  const editError = $('edit-error');
  let editing = null;

  function openEdit(btn, s) {
    editing = s;
    editName.value = s.name;
    editActive.checked = !!s.is_active;
    setError(editError, '', [editName]);
    openDialog(dialogEdit, btn);
  }

  dialogEdit.addEventListener('close', () => { editing = null; });

  $('form-edit').addEventListener('submit', (e) => {
    e.preventDefault();
    const btn = $('btn-edit');
    if (!editing || isBusy(btn)) return;
    const s = editing;
    const name = editName.value.trim();
    if (!name) {
      setError(editError, '이름을 입력해 주세요.', [editName]);
      editName.focus();
      return;
    }
    withBusy(btn, '저장하고 있어요', async () => {
      const res = await call('att_admin_update_student', {
        p_id: s.id,
        p_name: name,
        p_group: s.group_id || null,
        p_rank_name_public: !!s.rank_name_public,
        p_is_active: editActive.checked,
      });
      if (!res.ok) {
        if (!res.auth) setError(editError, res.message, [editName]);
        return;
      }
      dialogEdit.close();
      setMsg(studentsMsg, `${name} 학생 정보를 저장했어요.`);
      await loadStudents();
    });
  });

  async function resetPin(btn, s) {
    if (isBusy(btn)) return;
    const ok = await confirmDialog({
      title: `${s.name} 학생의 비밀번호를 초기화할까요?`,
      desc: '초기 비밀번호로 돌아가요. 다음 출석 때 새 비밀번호를 다시 만들어요.',
      ok: '초기화하기',
      danger: true,
      opener: btn,
    });
    if (!ok) return;
    await withBusy(btn, '', async () => {
      const res = await call('att_admin_reset_pin', { p_id: s.id });
      if (!res.ok) {
        if (!res.auth) setMsg(studentsMsg, res.message, true);
        return;
      }
      setMsg(studentsMsg, `${s.name} 학생의 비밀번호를 초기화했어요.`);
      await loadStudents();
    });
  }

  async function deleteStudent(btn, s) {
    if (isBusy(btn)) return;
    const ok = await confirmDialog({
      title: `${s.name} 학생을 삭제할까요?`,
      desc: '출석 기록도 함께 지워져요.',
      ok: '삭제하기',
      danger: true,
      opener: btn,
    });
    if (!ok) return;
    await withBusy(btn, '', async () => {
      const res = await call('att_admin_delete_student', { p_id: s.id });
      if (!res.ok) {
        if (!res.auth) setMsg(studentsMsg, res.message, true);
        return;
      }
      setMsg(studentsMsg, `${s.name} 학생을 삭제했어요.`);
      await loadStudents();
      search.focus();
    });
  }

  // ---------------------------------------------------------
  // 출석 설정 (A08)
  // ---------------------------------------------------------
  const settingsMsg = $('settings-msg');
  const setWeekday = $('set-weekday');
  const setService = $('set-service');
  const setOpen = $('set-open');
  const setClose = $('set-close');
  const setAbsent = $('set-absent');
  const setPin = $('set-pin');
  const timeError = $('time-error');
  const pinError = $('pin-error');

  // 초기 비밀번호는 입력칸에만 넣고 변수에는 남기지 않음
  function keepSettings(data, fill) {
    const c = data && typeof data === 'object' ? data : {};
    if (fill) setPin.value = typeof c.initial_pin === 'string' ? c.initial_pin : '';
    delete c.initial_pin;
    settings = c;
  }

  async function loadSettings(fill) {
    const res = await call('att_admin_settings');
    if (!res.ok) {
      if (!res.auth) setMsg(settingsMsg, res.message, true);
      return;
    }
    keepSettings(res.data, fill);
    if (fill) fillSettings();
    renderSpecial();
  }

  function fillSettings() {
    const c = settings || {};
    setWeekday.value = String(c.service_weekday ?? 0);
    setService.value = hhmm(c.service_time);
    setOpen.value = hhmm(c.open_time);
    setClose.value = hhmm(c.close_time);
    setAbsent.value = c.absent_weeks != null ? String(c.absent_weeks) : '';
    setError(timeError, '', [setService, setOpen, setClose, setAbsent]);
    setError(pinError, '', [setPin]);
    $('set-pin-caption').textContent = setPin.value
      ? '초기 비밀번호를 바꾸면 새로 등록하거나 초기화한 학생부터 적용돼요.'
      : '아직 정하지 않았어요. 정해야 학생을 등록할 수 있어요.';
    setSecretVisible($('form-pin').querySelector('[data-secret-toggle]'), setPin, false);

    document.querySelectorAll('[data-feature]').forEach((input) => {
      input.checked = !!c[input.dataset.feature];
    });

    const sp = $('special-date');
    sp.min = seoulToday();
    if (!$('special-open').value) $('special-open').value = hhmm(c.open_time);
    if (!$('special-close').value) $('special-close').value = hhmm(c.close_time);
  }

  async function saveSettings(patch) {
    return call('att_admin_save_settings', { p: patch });
  }

  $('form-time').addEventListener('submit', (e) => {
    e.preventDefault();
    const btn = $('btn-time');
    if (isBusy(btn)) return;
    const weeks = Number(setAbsent.value);
    const missing = [setService, setOpen, setClose].filter((i) => !i.value);
    setError(timeError, '', [setService, setOpen, setClose, setAbsent]);
    if (missing.length) {
      setError(timeError, '시각을 모두 넣어 주세요.', missing);
      missing[0].focus();
      return;
    }
    if (setOpen.value >= setClose.value) {
      setError(timeError, '출석 시작은 종료보다 빨라야 해요.', [setOpen, setClose]);
      setOpen.focus();
      return;
    }
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) {
      setError(timeError, '장기 결석 기준은 1~12주로 넣어 주세요.', [setAbsent]);
      setAbsent.focus();
      return;
    }
    withBusy(btn, '저장하고 있어요', async () => {
      const res = await saveSettings({
        service_weekday: Number(setWeekday.value),
        service_time: setService.value,
        open_time: setOpen.value,
        close_time: setClose.value,
        absent_weeks: weeks,
      });
      if (!res.ok) {
        if (!res.auth) setError(timeError, res.message, []);
        return;
      }
      setMsg(settingsMsg, '저장했어요. 다음 예배부터 적용돼요.');
      await loadSettings(false);
    });
  });

  $('form-pin').addEventListener('submit', (e) => {
    e.preventDefault();
    const btn = $('btn-pin');
    if (isBusy(btn)) return;
    const value = setPin.value;
    if (!/^[0-9]{6}$/.test(value)) {
      setError(pinError, '숫자 6자리로 넣어 주세요.', [setPin]);
      setPin.focus();
      return;
    }
    setError(pinError, '', [setPin]);
    withBusy(btn, '저장하고 있어요', async () => {
      const res = await saveSettings({ initial_pin: value });
      if (!res.ok) {
        if (!res.auth) setError(pinError, res.message, [setPin]);
        return;
      }
      $('set-pin-caption').textContent = '초기 비밀번호를 바꾸면 새로 등록하거나 초기화한 학생부터 적용돼요.';
      setMsg(settingsMsg, '저장했어요. 새로 등록하거나 초기화한 학생부터 적용돼요.');
    });
  });

  // 기능 노출: 바꾸면 바로 저장
  document.querySelectorAll('[data-feature]').forEach((input) => {
    input.addEventListener('change', async () => {
      const key = input.dataset.feature;
      const on = input.checked;
      input.disabled = true;
      const res = await saveSettings({ [key]: on });
      input.disabled = false;
      if (!res.ok) {
        input.checked = !on;
        if (!res.auth) setMsg(settingsMsg, res.message, true);
        input.focus();
        return;
      }
      if (settings) settings[key] = on;
      const name = input.parentElement.querySelector('.att-switch__text').dataset.name;
      setMsg(settingsMsg, `${name} 기능을 ${on ? '켰어요' : '껐어요'}.`);
      input.focus();
    });
  });

  // 특정일
  const formSpecial = $('form-special');
  const specialDate = $('special-date');
  const specialRest = $('special-rest');
  const specialOpen = $('special-open');
  const specialClose = $('special-close');
  const specialError = $('special-error');

  function syncSpecialRest() {
    $('special-times').hidden = specialRest.checked;
  }
  specialRest.addEventListener('change', syncSpecialRest);

  formSpecial.addEventListener('reset', () => {
    setTimeout(() => {
      const c = settings || {};
      specialOpen.value = hhmm(c.open_time);
      specialClose.value = hhmm(c.close_time);
      syncSpecialRest();
    }, 0);
  });

  formSpecial.addEventListener('submit', (e) => {
    e.preventDefault();
    const btn = $('btn-special');
    if (isBusy(btn)) return;
    const date = specialDate.value;
    const rest = specialRest.checked;
    const c = settings || {};
    // 쉬는 날이어도 서버가 시작 < 종료를 확인하므로 기본 시간을 함께 보냄
    const open = rest ? hhmm(c.open_time) || '10:00' : specialOpen.value;
    const close = rest ? hhmm(c.close_time) || '12:00' : specialClose.value;
    setError(specialError, '', [specialDate, specialOpen, specialClose]);
    if (!date) {
      setError(specialError, '날짜를 넣어 주세요.', [specialDate]);
      specialDate.focus();
      return;
    }
    if (date < seoulToday()) {
      setError(specialError, '지난 날짜는 넣을 수 없어요.', [specialDate]);
      specialDate.focus();
      return;
    }
    if (!rest && (!open || !close || open >= close)) {
      setError(specialError, '출석 시작은 종료보다 빨라야 해요.', [specialOpen, specialClose]);
      specialOpen.focus();
      return;
    }
    withBusy(btn, '저장하고 있어요', async () => {
      const res = await call('att_admin_save_special_day', {
        p_date: date, p_is_rest: rest, p_open: open, p_close: close,
      });
      if (!res.ok) {
        if (!res.auth) setError(specialError, res.message, []);
        return;
      }
      formSpecial.reset();
      setMsg(settingsMsg, `${dateLabel(date)} 특정일을 저장했어요.`);
      await loadSettings(false);
    });
  });

  function renderSpecial() {
    const rows = $('special-rows');
    rows.replaceChildren();
    const list = settings && Array.isArray(settings.special_days) ? settings.special_days : [];
    if (list.length === 0) {
      const tr = el('tr');
      const td = el('td', 'att-table__empty', '저장한 특정일이 없어요.');
      td.colSpan = 3;
      tr.appendChild(td);
      rows.appendChild(tr);
      return;
    }
    list.forEach((d) => {
      const tr = el('tr');
      const label = dateLabel(d.date);
      const th = el('th', 'att-table__name', label);
      th.scope = 'row';
      const td = el('td');
      if (d.is_rest) td.appendChild(el('span', 'att-badge', '출석 쉼'));
      else td.appendChild(el('span', 'att-table__meta', `출석 ${d.opens_at} ~ ${d.closes_at}`));
      const tdAct = el('td', 'att-table__actions');
      const btn = button('삭제', 'danger', (b) => deleteSpecial(b, d));
      btn.classList.add('att-btn--sm');
      btn.setAttribute('aria-label', `${label} 삭제`);
      tdAct.appendChild(btn);
      tr.append(th, td, tdAct);
      rows.appendChild(tr);
    });
  }

  async function deleteSpecial(btn, d) {
    if (isBusy(btn)) return;
    const label = dateLabel(d.date);
    const ok = await confirmDialog({
      title: `${label} 특정일을 삭제할까요?`,
      desc: '평소 예배 시간대로 돌아가요.',
      ok: '삭제하기',
      danger: true,
      opener: btn,
    });
    if (!ok) return;
    await withBusy(btn, '', async () => {
      const res = await call('att_admin_delete_special_day', { p_date: d.date });
      if (!res.ok) {
        if (!res.auth) setMsg(settingsMsg, res.message, true);
        return;
      }
      setMsg(settingsMsg, `${label} 특정일을 삭제했어요.`);
      await loadSettings(false);
      specialDate.focus();
    });
  }

  // ---------------------------------------------------------
  // 시작
  // ---------------------------------------------------------
  async function start() {
    $('today').textContent = attTodayShort();
    show('loading');
    let session = null;
    try {
      const { data } = await sb.auth.getSession();
      session = data && data.session;
    } catch (e) {
      session = null;
    }
    if (!session) {
      showLogin('');
      return;
    }
    await enter();
  }

  start();
})();
