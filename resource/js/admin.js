/* =========================================================
   관리자: 로그인, 오늘의 출석, 출석 통계(2차), 학생 관리, 반 관리, 출석 설정 (admin/index.html)
   - 이름 + 비밀번호 로그인(att_staff_login). 받은 로그인 값은 sessionStorage 에 두고 x-att-staff 헤더로 보냄
     이메일을 입력하면 예전 관리자 계정(supabase-js)으로 로그인. 새 방식을 확인한 뒤 뺄 예정
   - 권한은 att_staff_me 로 확인. 최고관리자(admin)는 모두, 임원 선생님(exec)은 전체 보기(담임이면 "내 반 | 전체"), 반 선생님(teacher)은 맡은 반만. 서버가 함수마다 다시 확인함
   - 관리자 함수는 sb.rpc() 로만 호출 (테이블 직접 조회 안 함)
   - 서버 문구(error.message)는 그대로 알림에 보여줌. 권한 오류·세션 만료면 로그인 화면으로
   - 학생 이름, 서버 문구는 textContent 로만 넣음 (innerHTML 안 씀)
   - 태블릿 키, 예비 QR 값, 초기 비밀번호는 저장하지 않고 콘솔에도 출력하지 않음
   - 출석 통계는 feature_admin_stats 가 켜졌을 때만 template 에서 꺼내 탭·패널을 만듦 (꺼지면 빼냄)
   - 출석 설정의 예외 날짜 카드도 feature_special_days 가 켜졌을 때만 template 에서 꺼내 넣음
   - 학년(그룹)은 feature_groups 가 켜졌을 때만 고르기·표시·학년 올리기를 만듦. 학생 화면에는 학년이 없음
   - 반 관리는 최고관리자에게만. 반 선생님 로그인·선생님 출석은 feature_classes 가 켜졌을 때만
   - 2차 기능 중 그룹, 순위 이름 공개 화면은 만들지 않음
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
    ended: '마감 전',
    closed: '마감됨',
    rest: '쉬는 날',
    none: '예배 없음',
  };

  const NETWORK_TEXT = attMessage('network').text;
  const NO_ADMIN_TEXT = '출석 관리자 권한이 없어요.';
  const EXPIRED_TEXT = '로그인 시간이 지났어요. 다시 로그인해 주세요.';

  // 이름으로 로그인한 값 (12시간). 탭을 닫으면 사라짐
  const STAFF_KEY = 'att_staff_token';
  let staffToken = null;
  try { staffToken = sessionStorage.getItem(STAFF_KEY); } catch (e) { /* 저장소를 쓸 수 없으면 새로고침 때 다시 로그인 */ }

  function setStaffToken(token) {
    staffToken = token || null;
    try {
      if (staffToken) sessionStorage.setItem(STAFF_KEY, staffToken);
      else sessionStorage.removeItem(STAFF_KEY);
    } catch (e) { /* 무시 */ }
  }

  const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    global: {
      fetch: (url, options) => {
        const opts = options || {};
        const headers = new Headers(opts.headers);
        if (staffToken && String(url).startsWith(`${SUPABASE_URL}/rest/`)) headers.set('x-att-staff', staffToken);
        return fetch(url, { ...opts, headers });
      },
    },
  });

  const views = {
    loading: $('view-loading'),
    login: $('view-login'),
    pin: $('view-pin'),
    none: $('view-none'),
    app: $('view-app'),
  };

  let signedIn = false;     // 권한 확인까지 끝난 상태
  let me = null;            // att_staff_me 응답 { role: 'admin' | 'exec' | 'teacher', name, classes }
  let scope = 'mine';       // 담임을 맡은 임원 선생님이 보는 범위: 'mine' 내 반 | 'all' 전체
  let kind = 's';           // 전체를 볼 때 고른 명단: 's' 학생 | 't' 선생님 (오늘의 출석·출석 통계)
  let teacherClass = 'all'; // 두 반 이상 맡은 선생님이 고른 반: 'all' | class id
  let settings = null;      // att_admin_settings 응답 (initial_pin 은 지운 뒤 보관)
  let today = null;         // att_admin_today 응답
  let students = [];        // att_admin_students 응답
  let backupValue = null;   // 예비 QR 값 (창이 열려 있는 동안만)

  // ---------------------------------------------------------
  // 공통 도우미
  // ---------------------------------------------------------
  function show(name) {
    Object.keys(views).forEach((key) => { views[key].hidden = key !== name; });
    $('btn-logout').hidden = name !== 'app' && name !== 'none';
  }

  // 최고관리자가 아닌 선생님 (반·임원). 할 수 있는 일을 가를 때 씀
  function isTeacher() {
    return !!me && me.role !== 'admin';
  }

  function isExec() {
    return !!me && me.role === 'exec';
  }

  // 지금 맡은 반만 보는 중인지. 무엇이 보일지를 가를 때 씀
  function onlyMine() {
    return isTeacher() && !(isExec() && (scope === 'all' || me.classes.length === 0));
  }

  // 문구에 넣는 말. 두 말 모두 받침이 있어 뒤 조사(이·을·은)가 같음
  function word(k) {
    return k === 't' ? '선생님' : '학생';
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
      // 이름 로그인은 시간이 지나거나 배정이 바뀌면 42501 로 옴 → 다시 로그인하면 바뀐 권한으로 보임
      await expire(error.code === '42501' && !staffToken ? NO_ADMIN_TEXT : EXPIRED_TEXT);
      return { ok: false, auth: true, message: '' };
    }
    // 서버가 던진 한국어 문구는 code 가 있음. 없으면 연결 문제로 봄
    // 초기 비밀번호 카드는 학생 관리로 옮겨서, 서버 문구의 옛 위치(출석 설정)는 빼고 보여 줌
    return { ok: false, message: error.code && error.message ? error.message.replace('출석 설정에서 초기 비밀번호를', '초기 비밀번호를') : NETWORK_TEXT };
  }

  // ---------------------------------------------------------
  // 로그인 (A05)
  // ---------------------------------------------------------
  const formLogin = $('form-login');
  const loginName = $('login-name');
  const loginPassword = $('login-password');
  const loginError = $('login-error');
  const btnLogin = $('btn-login');

  function showLogin(message) {
    signedIn = false;
    clearAll();
    show('login');
    clearNewPin();
    setError(loginError, message || '', []);
    loginPassword.value = '';
    setSecretVisible(formLogin.querySelector('[data-secret-toggle]'), loginPassword, false);
  }

  // 로그아웃하거나 권한이 없을 때: 받아 둔 내용을 모두 지움
  function clearAll() {
    settings = null;
    me = null;
    kind = 's';
    scope = 'mine';
    teacherClass = 'all';
    applyRole();
    syncClasses();
    syncStats();
    syncSpecial();
    syncGroups();
    today = null;
    resetTodayAuto();
    students = [];
    closeAllDialogs();
    ['today-rows', 'students-rows', 'unclosed-dates', 'today-tools', 'today-more-tools', 'today-guide'].forEach((id) => $(id).replaceChildren());
    specialRows.replaceChildren();
    $('set-pin').value = '';
    setSecretVisible($('form-pin').querySelector('[data-secret-toggle]'), $('set-pin'), false);
    ['today-msg', 'students-msg', 'settings-msg'].forEach((id) => setMsg($(id), ''));
    $('form-add').reset();
    formSpecial.reset();
    setError(specialError, '', [specialDate, specialOpen, specialClose]);
    $('students-search').value = '';
  }

  async function expire(message) {
    signedIn = false;
    setStaffToken(null);
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* 무시 */ }
    showLogin(message);
  }

  formLogin.addEventListener('submit', (e) => {
    e.preventDefault();
    if (isBusy(btnLogin)) return;
    const name = loginName.value.trim();
    const password = loginPassword.value;
    if (!name || !password) {
      setError(loginError, '이름과 비밀번호를 입력해 주세요.', [
        ...(name ? [] : [loginName]), ...(password ? [] : [loginPassword]),
      ]);
      (name ? loginPassword : loginName).focus();
      return;
    }
    setError(loginError, '', [loginName, loginPassword]);
    withBusy(btnLogin, '확인하고 있어요', () => (name.includes('@') ? emailLogin(name, password) : staffLogin(name, password)));
  });

  function loginFailed(text, wrong) {
    setError(loginError, text, wrong ? [loginName, loginPassword] : []);
    loginPassword.focus();
  }

  // 예전 관리자 계정 (이메일)
  async function emailLogin(email, password) {
    setStaffToken(null);
    let res;
    try {
      res = await sb.auth.signInWithPassword({ email, password });
    } catch (err) {
      res = { error: { status: 0 } };
    }
    if (res.error) {
      const wrong = res.error.status === 400;
      loginFailed(wrong ? '이메일 또는 비밀번호를 확인해 주세요.' : NETWORK_TEXT, wrong);
      return;
    }
    loginPassword.value = '';
    await enter();
  }

  // 이름 + 비밀번호. 임시 비밀번호면 새 비밀번호를 만든 뒤 들어감
  async function staffLogin(name, password) {
    setStaffToken(null);
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* 무시 */ }
    const res = await call('att_staff_login', { p_name: name, p_pin: password });
    if (!res.ok) {
      if (!res.auth) loginFailed(res.message);
      return;
    }
    const d = res.data || {};
    if (!d.ok) {
      if (d.code === 'feature_off') loginFailed('아직 선생님 로그인을 사용하지 않아요. 최고관리자에게 말씀해 주세요.');
      else loginFailed('이름 또는 비밀번호를 확인해 주세요. 여러 번 틀렸다면 5분 뒤에 다시 시도해 주세요.', true);
      return;
    }
    loginPassword.value = '';
    if (d.must_change_pin) {
      openNewPin(d.name, d.pin_ticket);
      return;
    }
    setStaffToken(d.token);
    await enter();
  }

  // 새 비밀번호 만들기 (규칙은 학생 화면과 같음: api.js attPinProblem)
  const formNewPin = $('form-new-pin');
  const newPin = $('new-pin');
  const newPinConfirm = $('new-pin-confirm');
  const newPinError = $('new-pin-error');
  let newPinTicket = null; // 비밀번호 변경권 (10분, 메모리에만)

  function clearNewPin() {
    newPinTicket = null;
    $('new-pin-user').value = '';
    resetNewPin();
    setError(newPinError, '', [newPin, newPinConfirm]);
  }

  function resetNewPin() {
    [newPin, newPinConfirm].forEach((input) => {
      input.value = '';
      setSecretVisible(formNewPin.querySelector(`[aria-controls="${input.id}"]`), input, false);
    });
    renderPinRules();
  }

  function renderPinRules() {
    const pin = newPin.value;
    const met = {
      length: pin.length >= 6 && pin.length <= 20,
      chars: pin.length > 0 && /^[!-~]+$/.test(pin),
      mix: /[A-Za-z]/.test(pin) && /[0-9]/.test(pin) && /[!-/:-@[-`{-~]/.test(pin),
    };
    $('new-pin-rules').querySelectorAll('li[data-rule]').forEach((li) => {
      const on = met[li.dataset.rule];
      li.classList.toggle('is-met', on);
      li.querySelector('.sr-only').textContent = on ? ', 지켰어요' : ', 아직이에요';
    });
  }

  function openNewPin(name, ticket) {
    clearNewPin();
    newPinTicket = ticket;
    $('new-pin-user').value = name || '';
    show('pin');
    $('new-pin-title').focus();
  }

  newPin.addEventListener('input', renderPinRules);

  formNewPin.addEventListener('submit', (e) => {
    e.preventDefault();
    const btn = $('btn-new-pin');
    if (isBusy(btn)) return;
    setError(newPinError, '', [newPin, newPinConfirm]);
    const problem = attPinProblem(newPin.value);
    if (problem) {
      setError(newPinError, attMessage(problem).text, [newPin]);
      newPin.focus();
      return;
    }
    if (newPin.value !== newPinConfirm.value) {
      setError(newPinError, '두 비밀번호가 일치하지 않아요. 같은 비밀번호를 입력해 주세요.', [newPinConfirm]);
      newPinConfirm.value = '';
      newPinConfirm.focus();
      return;
    }
    withBusy(btn, '바꾸고 있어요', async () => {
      const res = await call('att_staff_change_pin', { p_ticket: newPinTicket, p_new_pin: newPin.value });
      if (!res.ok) {
        if (!res.auth) setError(newPinError, res.message, []);
        return;
      }
      const d = res.data || {};
      if (d.ok) {
        clearNewPin();
        setStaffToken(d.token);
        await enter();
        return;
      }
      if (d.code === 'ticket_expired') {
        showLogin(EXPIRED_TEXT);
        loginName.focus();
        return;
      }
      resetNewPin();
      setError(newPinError, attMessage(d.code).text, [newPin]);
      newPin.focus();
    });
  });

  // 로그인된 세션 → 권한 확인 → 설정 불러오기 → 앱 화면
  async function enter() {
    const who = await call('att_staff_me');
    if (!who.ok) {
      if (!who.auth) showLogin(who.message);
      return;
    }
    const d = who.data || {};
    if (!['admin', 'exec', 'teacher'].includes(d.role)) {
      await expire(staffToken ? EXPIRED_TEXT : NO_ADMIN_TEXT);
      return;
    }
    me = { role: d.role, name: d.name || '', classes: Array.isArray(d.classes) ? d.classes : [] };
    if (me.role === 'teacher' && me.classes.length === 0) {
      show('none');
      $('none-title').focus();
      return;
    }
    applyRole();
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
    if (staffToken) {
      try { await sb.rpc('att_staff_logout'); } catch (e) { /* 아래에서 화면은 바꿈 */ }
      setStaffToken(null);
    }
    try { await sb.auth.signOut(); } catch (e) { /* 아래에서 화면은 바꿈 */ }
    showLogin('로그아웃했어요.');
    $('login-title').focus();
  });

  // 다른 탭에서 로그아웃하거나 세션을 새로 받지 못했을 때
  sb.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && signedIn && !staffToken) {
      setTimeout(() => showLogin(EXPIRED_TEXT), 0);
    }
  });

  // ---------------------------------------------------------
  // 권한에 맞춘 화면 (반 선생님이면 맡은 반만, 최고관리자용 조작은 숨김)
  // ---------------------------------------------------------
  // 내 반 | 전체: 담임을 맡은 임원 선생님만. 메뉴 바로 아래에 있어 모든 메뉴에 이어짐
  const scopeBox = el('div', 'att-admin__scope');
  scopeBox.setAttribute('role', 'group');
  scopeBox.setAttribute('aria-label', '볼 범위 고르기');
  [['mine', '내 반'], ['all', '전체']].forEach(([value, label]) => {
    const btn = button(label, 'secondary', () => pickScope(value));
    btn.classList.add('att-btn--sm');
    btn.dataset.scope = value;
    scopeBox.appendChild(btn);
  });

  function pickScope(value) {
    if (value === scope) return;
    scope = value;
    if (onlyMine()) kind = 's';
    setMsg(todayMsg, '');
    setMsg(studentsMsg, '');
    applyRole();
    syncGroups();
    const tab = currentTab();
    renderKind(tab);
    if (today) renderToday(today);
    renderStudents();
    if (tab === 'stats') loadStats();
  }

  // 메뉴(밑줄)·내 반|전체(진한 파랑)와 헷갈리지 않게 회색 틀 안에서 고른 쪽만 흰색
  const kindBox = el('div', 'att-admin__kind');
  kindBox.setAttribute('role', 'group');
  kindBox.setAttribute('aria-label', '명단 고르기');
  [['s', '학생'], ['t', '선생님']].forEach(([value, label]) => {
    const btn = button(label, 'secondary', () => pickKind(value));
    btn.className = 'att-admin__kind-item';
    btn.dataset.kind = value;
    kindBox.appendChild(btn);
  });

  function applyRole() {
    const t = isTeacher();
    document.querySelectorAll('[data-admin-only]').forEach((n) => { n.hidden = t; });
    $('tabs').querySelector('[data-tab="students"]').textContent = t && !isExec() ? '우리 반 학생' : '학생 관리';
    const mine = onlyMine();
    const listName = mine ? '우리 반 학생' : (t ? '전체 학생' : '학생 목록');
    $('students-title').textContent = t ? listName : '학생 관리';
    $('list-label').textContent = listName;
    $('students-tools').hidden = mine; // 이름 검색·학년: 전체를 볼 때만
    ['students-desc', 'students-note', 'today-note'].forEach((id) => { $(id).hidden = !t; });
    // QR 카드: 최고관리자는 맨 위, 반 선생님은 맨 아래 (필요할 때만 누르게)
    if (t) $('panel-today').appendChild($('today-qr'));
    else $('unclosed').after($('today-qr'));
    $('btn-qr-open').classList.toggle('att-btn--primary', !t);
    $('btn-qr-open').classList.toggle('att-btn--secondary', t);

    $('who').hidden = !t;
    const many = mine && me.classes.length > 1;
    const place = isExec() ? '임원' : (many ? '' : me && me.classes.map((c) => c.name).join(''));
    $('who-name').textContent = t ? `${me.name} 선생님${place ? ` · ${place}` : ''}` : '';
    if (isExec() && me.classes.length) {
      if (!scopeBox.isConnected) $('tabs').after(scopeBox);
      scopeBox.querySelectorAll('[data-scope]').forEach((btn) => {
        const picked = btn.dataset.scope === scope;
        btn.setAttribute('aria-pressed', String(picked));
        btn.classList.toggle('att-btn--primary', picked);
        btn.classList.toggle('att-btn--secondary', !picked);
      });
    } else {
      scopeBox.remove();
    }
    if (many) {
      // 임원은 "전체" 버튼과 헷갈리지 않게 다른 말로
      whoSelect.setOptions([{ value: 'all', label: isExec() ? '내 반 모두' : '전체' }, ...me.classes.map((c) => ({ value: c.id, label: c.name }))], teacherClass);
      $('who').appendChild(whoSelect.field);
    } else {
      whoSelect.field.remove();
    }
  }

  // 지금 보는 범위의 학생인지 (임원 선생님에게는 서버가 전체를 주므로 "내 반"은 여기서 거름)
  function inScope(s) {
    if (!onlyMine()) return true;
    return teacherClass === 'all' ? me.classes.some((c) => c.id === s.class_id) : s.class_id === teacherClass;
  }

  // 지금 보는 반 이름 (인쇄 머리)
  function teacherClassLabel() {
    if (!onlyMine()) return '';
    return me.classes.filter((c) => teacherClass === 'all' || c.id === teacherClass).map((c) => c.name).join(', ');
  }

  function pickTeacherClass(v) {
    teacherClass = v;
    if (today) renderToday(today);
    renderStudents();
    if (currentTab() === 'stats') loadStats();
  }

  // 학생·선생님 고르기: 전체를 볼 때, 반 기능이 켜졌을 때, 오늘의 출석·출석 통계에서만
  function renderKind(tab) {
    const on = classesOn() && !onlyMine() && (tab === 'today' || tab === 'stats');
    if (!classesOn()) kind = 's';
    if (!on) {
      kindBox.remove();
      return;
    }
    if (!kindBox.isConnected) (scopeBox.isConnected ? scopeBox : $('tabs')).after(kindBox);
    kindBox.querySelectorAll('[data-kind]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.kind === kind));
    });
  }

  function pickKind(value) {
    if (value === kind) return;
    kind = value;
    const tab = currentTab();
    renderKind(tab);
    setMsg(todayMsg, '');
    if (tab === 'stats') loadStats();
    else if (today) renderToday(today);
  }

  // ---------------------------------------------------------
  // 탭 (#today, #students, #settings). 새로고침해도 주소로 유지
  // ---------------------------------------------------------
  // #stats 는 출석 통계가 켜져 있을 때만, #classes·#settings 는 최고관리자만. 아니면 오늘의 출석
  function currentTab() {
    const name = location.hash.slice(1);
    if (name === 'stats') return statsOn() ? 'stats' : 'today';
    if (name === 'classes') return classesReady() ? 'classes' : 'today';
    if (name === 'settings' && isTeacher()) return 'today';
    return TABS.includes(name) ? name : 'today';
  }

  function route(moveFocus) {
    if (!signedIn) return;
    const tab = currentTab();
    if (['#stats', '#classes', '#settings'].includes(location.hash) && location.hash !== `#${tab}`) history.replaceState(null, '', '#today');
    document.querySelectorAll('[data-tab]').forEach((a) => {
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== tab; });
    renderKind(tab);
    if (moveFocus) $(`${tab}-title`).focus();

    if (tab === 'today') loadToday();
    else scheduleAuto(); // 다른 탭이면 자동 갱신 멈춤
    if (tab === 'students') { loadStudents(); if (!isTeacher()) loadPin(); }
    if (tab === 'settings') loadSettings(true);
    if (tab === 'stats') loadStats();
    if (tab === 'classes') loadClasses();
  }

  window.addEventListener('hashchange', () => route(true));

  // ---------------------------------------------------------
  // 확인창 (<dialog>): 닫으면 연 버튼으로 포커스를 돌려줌
  // ---------------------------------------------------------
  const openers = new WeakMap();
  const typedDialogs = new WeakSet(); // 열고 나서 입력하거나 고른 창 (바깥을 눌러도 닫지 않음)

  function openDialog(dialog, opener) {
    openers.set(dialog, opener || document.activeElement);
    typedDialogs.delete(dialog);
    dialog.showModal();
    // 첫 포커스는 X 가 아니라 아래 버튼 줄의 첫 버튼 (autofocus 가 있는 창은 그대로)
    if (document.activeElement && document.activeElement.classList.contains('att-admin__dialog-close')) {
      dialog.querySelector('.att-dialog__actions button').focus();
    }
  }

  function closeAllDialogs() {
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  }

  // 나중에 문서에 넣는 창(출석 통계의 학생 상세)도 같은 방식으로 연결
  // 모든 창: 오른쪽 위 X, 바깥(어두운 곳) 누르면 닫기 (사용자 요청 2026-12-26)
  function wireDialog(dialog) {
    const x = el('button', 'att-admin__dialog-close att-admin__no-print');
    x.type = 'button';
    x.setAttribute('aria-label', '닫기');
    x.setAttribute('data-dialog-cancel', '');
    dialog.prepend(x);

    // 누르기 시작한 곳과 뗀 곳이 모두 바깥일 때만 (글자를 끌어 고르다 밖에서 떼면 닫지 않음)
    // 입력한 내용이 있거나 처리 중이면 닫지 않음
    const outside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.target === dialog
        && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    };
    let downOutside = false;
    dialog.addEventListener('pointerdown', (e) => { downOutside = outside(e); });
    dialog.addEventListener('click', (e) => {
      if (e.target.closest('[role="option"]')) typedDialogs.add(dialog);
      if (downOutside && outside(e) && !typedDialogs.has(dialog) && !dialog.querySelector('.is-loading')) dialog.close();
      downOutside = false;
    });
    dialog.addEventListener('input', () => { if (dialog !== $('dialog-confirm')) typedDialogs.add(dialog); });
    dialog.addEventListener('reset', () => typedDialogs.delete(dialog)); // 등록을 마쳐 칸을 비웠을 때

    dialog.addEventListener('close', () => {
      const opener = openers.get(dialog);
      openers.delete(dialog);
      if (opener && document.contains(opener) && typeof opener.focus === 'function') opener.focus();
    });
    dialog.querySelectorAll('[data-dialog-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => dialog.close());
    });
  }

  document.querySelectorAll('dialog').forEach(wireDialog);

  // 묻고 확인하면 true. opts.notice 면 "취소" 없이 알리기만 함 (바깥을 눌러도 닫지 않음). opts.check 가 있으면 체크박스를 보이고, 고른 값은 confirmChecked() 로 읽음
  const dialogConfirm = $('dialog-confirm');
  function confirmDialog(opts) {
    $('confirm-title').textContent = opts.title;
    // 줄을 나누려면 \n
    $('confirm-desc').replaceChildren(...String(opts.desc || '').split('\n').flatMap((t, i) => (i ? [el('br'), t] : [t])));
    $('confirm-desc').hidden = !opts.desc;
    const ok = $('confirm-ok');
    ok.textContent = opts.ok;
    ok.className = `att-btn ${opts.danger ? 'att-btn--danger' : 'att-btn--primary'}`;
    $('confirm-cancel').hidden = !!opts.notice;
    $('confirm-check').checked = false;
    $('confirm-check-label').textContent = opts.check || '';
    $('confirm-check-box').hidden = !opts.check;
    dialogConfirm.returnValue = '';
    return new Promise((resolve) => {
      dialogConfirm.addEventListener('close', () => resolve(dialogConfirm.returnValue === 'confirm'), { once: true });
      openDialog(dialogConfirm, opts.opener);
      if (opts.notice) {
        typedDialogs.add(dialogConfirm);
        ok.focus();
      }
    });
  }

  function confirmChecked() {
    return $('confirm-check').checked;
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

  // ---------- 예배 없는 날: 다음 예배 안내 ----------
  function addDays(iso, days) {
    return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  }

  // 'YYYY-MM-DD' → '1월 3일 일요일'
  function longDate(iso) {
    return new Intl.DateTimeFormat('ko-KR', { timeZone: 'UTC', month: 'long', day: 'numeric', weekday: 'long' })
      .format(new Date(`${iso}T00:00:00Z`));
  }

  // date 다음에 오는 첫 예배 날짜. 예외 날짜(쉬는 날·따로 정한 날)는 최고관리자 설정에만 있음
  function nextService(date) {
    const weekday = settings ? Number(settings.service_weekday) : NaN;
    if (!(weekday >= 0 && weekday <= 6)) return '';
    const special = new Map((Array.isArray(settings.special_days) ? settings.special_days : []).map((s) => [s.date, s]));
    for (let i = 1; i <= 60; i += 1) {
      const d = addDays(date, i);
      const s = special.get(d);
      if (s ? !s.is_rest : new Date(`${d}T00:00:00Z`).getUTCDay() === weekday) return d;
    }
    return '';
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
    return ['today-rows', 'today-tools', 'today-more-tools'].some((id) => $(id).contains(a)) ? a.dataset.focusKey : '';
  }

  function focusKey(btn, key) {
    btn.dataset.focusKey = String(key);
    return btn;
  }

  function restoreFocus(key) {
    if (!key) return;
    const target = [...document.querySelectorAll('#today-rows [data-focus-key], #today-tools [data-focus-key], #today-more-tools [data-focus-key]')]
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
    // 반 선생님 안내: 고칠 수 있는 날과 없는 날
    $('today-note').textContent = !isToday ? '지난 예배는 볼 수만 있어요.'
      : kind === 't' ? '선생님 출석은 볼 수만 있어요.'
      : t.state === 'closed' ? '마감한 뒤에도 오늘 출석은 고칠 수 있어요.' : '출석 마감은 최고관리자가 해요.';
    const kids = (Array.isArray(t.students) ? t.students : []).filter(inScope);
    const teachers = Array.isArray(t.teachers) ? t.teachers : null; // 반 기능이 꺼졌거나 반 선생님이면 null
    const list = kind === 't' ? (teachers || []) : kids;

    renderUnclosed(Array.isArray(t.unclosed_dates) ? t.unclosed_dates : []);

    // QR 화면: 오늘 출석할 수 있을 때만 (시작 전·출석 중)
    const qrTime = isToday && (t.state === 'before' || t.state === 'open');
    $('today-qr').hidden = !qrTime;
    renderGuide(t, isToday, qrTime);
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
    $('today-rest').hidden = !empty;
    $('today-empty').textContent = empty
      ? (isToday ? '오늘은 출석이 없는 날이에요.' : '이날은 출석이 없는 날이에요.') : '';
    const next = empty && isToday ? nextService(t.date) : '';
    $('today-next').hidden = !next;
    $('today-next').textContent = next ? `다음 예배는 ${longDate(next)}이에요.` : '';
    $('today-body').hidden = empty;
    $('today-list-card').hidden = empty;
    $('today-tools').replaceChildren();
    $('today-more-tools').replaceChildren();
    $('today-more').hidden = true;
    $('today-rows').replaceChildren();
    $('today-backup').hidden = true;
    if (empty) return;

    // 숫자 요약
    const countOf = (people) => {
      const c = { present: 0, absent: 0, none: 0 };
      people.forEach((s) => { if (c[s.status] !== undefined) c[s.status] += 1; });
      return c;
    };
    const count = countOf(list);
    $('stat-present').textContent = String(count.present);
    $('stat-none').textContent = String(count.none);
    $('stat-absent').textContent = String(count.absent);
    $('stat-total').textContent = String(list.length);

    // 도구: 마감은 숫자 아래, 종료 시각 변경·예비 QR 은 명단 아래 카드
    const closed = t.state === 'closed';
    const tools = $('today-tools');
    if (isToday && !closed && !isTeacher()) {
      $('today-more').hidden = false;
      $('today-more-tools').appendChild(focusKey(button('종료 시각 변경', 'secondary', (btn) => openExtend(btn)), 'tool:extend'));
      $('today-backup').hidden = false;
      $('backup-on').checked = !!t.backup_qr_enabled;
      setBackupView(!!t.backup_qr_enabled);
    }
    if (!isTeacher() && (t.state === 'open' || t.state === 'ended')) {
      // 출석 중에는 흰 버튼, 시간이 끝나면 파란 버튼 (일찍 마감하는 실수 줄이기, 사용자 결정 2026-12-25)
      tools.appendChild(focusKey(button(isToday ? '출석 마감하기' : '이날 출석 마감하기', t.state === 'open' ? 'secondary' : 'primary', (btn) => closeSession(btn, countOf(kids), teachers && countOf(teachers))), 'tool:close'));
    }

    renderTodayRows(list, closed);
  }

  // 지금 할 일 한 줄. 할 일이 없으면 비움 (같은 글이면 다시 쓰지 않아 자동 갱신 때 또 읽지 않음)
  function renderGuide(t, isToday, qrTime) {
    let text = '';
    if (isToday && t.state === 'ended') text = isTeacher() ? (onlyMine() ? '우리 반 명단을 확인해 주세요.' : '명단을 확인해 주세요.') : '명단을 확인하고 마감해 주세요.';
    else if (!isTeacher() && qrTime && !t.tablet_online && !t.backup_qr_enabled) text = 'QR을 띄워 주세요.';
    if ($('today-guide').textContent !== text) $('today-guide').textContent = text;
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
    none: ['att-badge att-badge--none', '출석 전'],
  };

  // 학년 거르기는 명단 보기만 바꿈 (위 숫자 요약·마감 인원은 전체 기준)
  // 두 묶음 (사용자 결정 2026-12-26 B안): 위 "출석 전"(마감 뒤 "결석"), 아래 "출석". 묶음 안 순서는 받은 명단 순서
  // 정정 버튼을 누르면 다시 그릴 때 학생이 다른 묶음으로 옮겨 가고, 포커스는 같은 data-focus-key(row:학생 id) 버튼으로 돌아감
  function renderTodayRows(all, closed) {
    const rows = $('today-rows');
    const w = word(kind);
    const filtering = kind === 's' && groupsActive && todayGrade !== 'all';
    const list = filtering ? all.filter((s) => matchGrade(s, todayGrade)) : all;
    // 반·임원 선생님은 오늘 학생 출석만 고칠 수 있음 (서버와 같음)
    const opts = { k: kind, viewOnly: isTeacher() && (kind === 't' || today.date !== seoulToday()) };
    todayTools.hidden = kind === 't';
    $('today-count').textContent = filtering ? `${gradeLabel(todayGrade)} ${list.length}명` : '';
    if (list.length === 0) {
      // 묶음 없이 한 줄만 (지금처럼)
      rows.appendChild(rosterTable('출석 명단', [], filtering && all.length ? '고른 학년의 학생이 없어요.' : `등록된 ${w}이 없어요.`, closed, opts));
      return;
    }
    const waiting = list.filter((s) => s.status !== 'present');
    const present = list.filter((s) => s.status === 'present');
    const waitName = closed ? '결석' : '출석 전';
    rows.append(
      rosterGroup(waitName, waiting, closed ? `결석한 ${w}이 없어요.` : '모두 출석했어요.', closed, opts),
      rosterGroup('출석', present, `아직 출석한 ${w}이 없어요.`, closed, opts),
    );
  }

  // opts.k: 's' 학생 | 't' 선생님. opts.viewOnly: 정정 버튼 없이 보기만
  // opts.dialog: 출석 통계의 날짜별 명단 창 (제목 단계 h3)
  function rosterGroup(name, list, emptyText, closed, opts) {
    const box = el('section', 'att-admin__roster-group');
    const title = el(opts.dialog ? 'h3' : 'h4', 'att-admin__roster-title', `${name} `);
    title.appendChild(el('span', 'att-admin__roster-count', `${list.length}명`));
    box.appendChild(title);
    if (list.length === 0) {
      box.appendChild(el('p', 'att-table__empty att-admin__roster-empty', emptyText));
      return box;
    }
    box.appendChild(rosterTable(`${name} 명단`, list, '', closed, opts));
    return box;
  }

  // 표 하나: 학년(켜졌을 때) · 이름 · 출석 시각 · 정정. 비었으면 emptyText 한 줄
  function rosterTable(caption, list, emptyText, closed, opts) {
    const table = el('table', 'att-table att-admin__roster-table');
    table.appendChild(el('caption', '', caption));
    const head = el('tr');
    // 출석 시각 열은 두 표에서 같은 폭 (묶음마다 표가 따로라 열 위치가 어긋나지 않게)
    const cols = [['이름'], ['출석 시각', false, 'att-admin__roster-time'], ['정정', true]];
    if (opts.viewOnly) cols.pop();
    cols.forEach(([text, hidden, cls]) => {
      const th = el('th', cls || '', hidden ? '' : text);
      th.scope = 'col';
      if (hidden) th.appendChild(el('span', 'sr-only', text));
      head.appendChild(th);
    });
    table.createTHead().appendChild(head);
    const body = el('tbody');
    table.appendChild(body);
    syncLeadHead(body, opts.k);
    if (list.length === 0) {
      const tr = el('tr');
      const td = el('td', 'att-table__empty', emptyText);
      td.colSpan = cols.length + leadCols(opts.k);
      tr.appendChild(td);
      body.appendChild(tr);
      return table;
    }
    list.forEach((s) => body.appendChild(rosterRow(s, closed, opts)));
    return table;
  }

  // 출석 방법 글자
  function methodText(r) {
    if (r.method === 'qr') return 'QR 출석';
    if (r.method === 'admin') return r.by_teacher ? '선생님 수동 입력' : '관리자 수동 입력';
    return '';
  }

  function rosterRow(s, closed, opts) {
    const tr = el('tr');
    const name = nameCell(s, opts.k);

    const meta = s.status === 'present' ? [s.checked_at, methodText(s)].filter(Boolean) : [];
    const tdMeta = el('td', 'att-table__meta', meta.join(' · '));
    if (opts.viewOnly) {
      tr.append(...leadCells(s, opts.k), name, tdMeta);
      return tr;
    }

    // 정정 (사용자 결정 2026-12-26): 출석 전·결석은 "출석 처리", 출석은 "출석 취소"(마감 뒤 "결석 처리")
    const present = s.status === 'present';
    const label = present ? (closed ? '결석 처리' : '출석 취소') : '출석 처리';
    const tdAct = el('td', 'att-table__actions');
    // 색 (사용자 결정 2026-12-26 4안): 출석 처리는 초록, 출석 취소·결석 처리는 빨강 (공통 수식어)
    const btn = button(label, present ? 'danger-soft' : 'success-soft', (b) => setRecord(b, s, !present, opts.k));
    btn.classList.add('att-btn--sm');
    btn.setAttribute('aria-label', `${s.name} ${label}`);
    focusKey(btn, `row:${s.id}`);
    tdAct.appendChild(btn);

    tr.append(...leadCells(s, opts.k), name, tdMeta, tdAct);
    return tr;
  }

  function setRecord(btn, s, present, k) {
    if (!today) return;
    const sessionId = today.session_id;
    const closed = today.state === 'closed';
    withBusy(btn, '', async () => {
      const res = k === 't'
        ? await call('att_admin_set_teacher_record', { p_session: sessionId, p_teacher: s.id, p_present: present })
        : await call('att_admin_set_record', { p_session: sessionId, p_student: s.id, p_present: present });
      if (!res.ok) {
        if (!res.auth) setMsg(todayMsg, res.message, true);
        return;
      }
      const who = `${s.name} ${word(k)}`;
      const msg = present ? `${who}을 출석 처리했어요.`
        : (closed ? `${who}을 결석 처리했어요.` : `${who}의 출석을 취소했어요.`);
      setMsg(todayMsg, msg);
      await loadToday(today.date);
    });
  }

  // teachers: 선생님 인원 (반 기능이 켜졌을 때만). 학생과 선생님을 함께 마감함
  async function closeSession(btn, count, teachers) {
    if (!today || isBusy(btn)) return;
    const t = today;
    const ok = await confirmDialog({
      title: t.date === seoulToday() ? '오늘 출석을 마감할까요?' : `${dateLabel(t.date)} 출석을 마감할까요?`,
      desc: `${teachers
        ? `출석 전인 학생 ${count.none}명과 선생님 ${teachers.none}명이 결석으로 저장돼요.`
        : `출석 ${count.present}명, 출석 전 ${count.none}명이에요. 출석 전 학생은 결석으로 바뀌어요.`}${t.state === 'open' ? ' 마감하면 QR로 출석할 수 없어요.' : ''}`,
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
      const n = (x) => Number(x) || 0;
      setMsg(todayMsg, teachers
        ? `마감했어요. 학생은 출석 ${n(r.present)}명, 결석 ${n(r.absent)}명이고 선생님은 출석 ${n(r.teacher_present)}명, 결석 ${n(r.teacher_absent)}명이에요.`
        : `마감했어요. 출석 ${n(r.present)}명, 결석 ${n(r.absent)}명이에요.`);
      await loadToday(t.date);
    });
  }

  // 종료 시각 변경 (오늘만, att_admin_extend)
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
      setError(extendError, '새 종료 시각을 입력해 주세요.', [extendTime]);
      extendTime.focus();
      return;
    }
    if (today.opens_at && value <= today.opens_at) {
      setError(extendError, `출석 시작(${today.opens_at})보다 늦은 시각을 입력해 주세요.`, [extendTime]);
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
    renderGuide(today, today.date === seoulToday(), !$('today-qr').hidden);
    setBackupView(on);
    setMsg(todayMsg, on ? '오늘 예비 QR을 켰어요.' : '오늘 예비 QR을 껐어요.');
  });

  // 이 기기에서 QR 띄우기: 키는 변수에 잠깐만 두고 이동
  $('btn-qr-open').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (isBusy(btn)) return;
    const ok = await confirmDialog({
      title: '이 기기에서 QR 화면을 열까요?',
      desc: today && today.tablet_online
        ? '지금 다른 기기에 QR이 켜져 있어요. 여기서 열면 그 화면의 QR이 끊겨요.'
        : '다른 기기에 띄운 QR은 끊겨요.',
      ok: 'QR 띄우기',
      check: isTeacher() ? '' : '예배 준비 화면',
      opener: btn,
    });
    if (!ok) return;
    const worship = confirmChecked();
    await withBusy(btn, '열고 있어요', async () => {
      const res = await call('att_admin_connect_tablet');
      if (!res.ok || typeof res.data !== 'string' || !res.data) {
        if (!res.auth) setMsg(todayMsg, res.message || NETWORK_TEXT, true);
        return;
      }
      let key = res.data;
      const url = new URL('../qr.html', location.href);
      if (worship) url.searchParams.set('view', 'worship');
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
      desc: '이전에 인쇄한 예비 QR은 사용할 수 없게 돼요.',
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
    const teacher = isTeacher(); // 최고관리자가 아니면 비밀번호 초기화만
    const q = onlyMine() ? '' : nameKey(search.value);
    // 학년 거르기 → 이름 검색. 인원 수는 학년 거르기 결과 기준
    const filtering = groupsActive && studentsGrade !== 'all';
    const mine = students.filter(inScope);
    const inGrade = filtering ? mine.filter((s) => matchGrade(s, studentsGrade)) : mine;
    const list = q ? inGrade.filter((s) => nameKey(s.name).includes(q)) : inGrade;
    $('students-count').textContent = `${inGrade.length}명`;

    const rows = $('students-rows');
    syncLeadHead(rows);
    $('students-table').classList.toggle('att-admin__table--badge-below', teacher);
    rows.replaceChildren();
    if (list.length === 0) {
      const tr = el('tr');
      const td = el('td', 'att-table__empty',
        q && inGrade.length ? '찾는 이름이 없어요.' : (filtering && students.length ? '고른 학년의 학생이 없어요.' : '등록된 학생이 없어요.'));
      td.colSpan = 3 + leadCols();
      tr.appendChild(td);
      rows.appendChild(tr);
      return;
    }

    list.forEach((s) => {
      const tr = el('tr');
      const name = nameCell(s);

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
      // 줄에는 수정만. 비밀번호 초기화·삭제는 수정 창 안 (사용자 결정 2026-12-25)
      const act = teacher ? '비밀번호 초기화' : '수정';
      const btn = button(act, 'secondary', (b) => (teacher ? resetPin(b, s) : openEdit(b, s)));
      btn.classList.add('att-btn--sm');
      btn.setAttribute('aria-label', `${s.name} ${act}`);
      btn.dataset.studentId = s.id;
      tdAct.appendChild(btn);

      tr.append(...leadCells(s), name, tdState, tdAct);
      rows.appendChild(tr);
    });
  }

  search.addEventListener('input', renderStudents);

  // 등록
  const formAdd = $('form-add');
  const addName = $('add-name');
  const addConfirm = $('add-confirm');
  const addError = $('add-error');
  const addMsg = $('add-msg');
  const dialogAdd = $('dialog-add');

  $('btn-add-open').addEventListener('click', (e) => {
    setMsg(addMsg, '');
    setError(addError, '', [addName]);
    openDialog(dialogAdd, e.currentTarget);
  });

  dialogAdd.addEventListener('close', () => {
    addGrade.close();
    formAdd.reset();
  });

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
    setMsg(addMsg, '');
    withBusy(btn, '등록하고 있어요', async () => {
      const useGrade = groupsActive && addGrade.field.isConnected;
      const grade = useGrade ? (addGrade.value || '') : '';
      const res = await call('att_admin_add_student', {
        p_name: name, p_confirmed: true, p_group: grade || null, p_rank_name_public: false,
      });
      if (!res.ok) {
        if (!res.auth) setError(addError, res.message, [addName]);
        return;
      }
      formAdd.reset();
      // 같은 학년을 이어서 등록하기 쉽게 고른 학년은 남겨 둠
      if (useGrade) addGrade.value = grade;
      setMsg(dialogAdd.open ? addMsg : studentsMsg, `${name} 학생을 등록했어요. 처음 출석할 때 초기 비밀번호를 입력해요.`);
      await loadStudents();
      if (dialogAdd.open) addName.focus();
    });
  });

  // 수정 (이름, 학년, 활동 중/쉬는 중). 순위 이름 공개는 기존 값 유지
  // 학년 기능이 꺼져 있거나 학년 목록을 못 받았으면 학년은 기존 값을 그대로 보냄 (지워지지 않게)
  const dialogEdit = $('dialog-edit');
  const editName = $('edit-name');
  const editActive = $('edit-active');
  const editError = $('edit-error');
  let editing = null;
  let editKeepGroup = true; // true 면 기존 group_id 그대로 보냄

  function openEdit(btn, s) {
    editing = s;
    editName.value = s.name;
    editActive.checked = !!s.is_active;
    const known = !s.group_id || groups.some((g) => g.id === s.group_id);
    editKeepGroup = !(groupsActive && editGrade.field.isConnected && known);
    if (!editKeepGroup) editGrade.value = s.group_id || '';
    setError(editError, '', [editName]);
    openDialog(dialogEdit, btn);
  }

  dialogEdit.addEventListener('close', () => {
    editing = null;
    editGrade.close();
  });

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
        p_group: editKeepGroup ? (s.group_id || null) : (editGrade.value || null),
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

  // 수정 창 안 버튼. 끝나면 수정 창도 닫음
  $('btn-edit-reset').addEventListener('click', (e) => { if (editing) resetPin(e.currentTarget, editing); });
  $('btn-edit-delete').addEventListener('click', (e) => { if (editing) deleteStudent(e.currentTarget, editing); });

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
        if (!res.auth && isTeacher()) setMsg(studentsMsg, res.message, true);
        else if (!res.auth) setError(editError, res.message, []);
        return;
      }
      dialogEdit.close();
      setMsg(studentsMsg, `${s.name} 학생의 비밀번호를 초기화했어요.`);
      await loadStudents();
      // 명단을 다시 그려도 누르던 자리에 포커스가 남게
      const again = [...$('students-rows').querySelectorAll('[data-student-id]')].find((b) => b.dataset.studentId === s.id);
      if (again) again.focus({ preventScroll: true });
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
        if (!res.auth) setError(editError, res.message, []);
        return;
      }
      dialogEdit.close();
      setMsg(studentsMsg, `${s.name} 학생을 삭제했어요.`);
      await loadStudents();
      search.focus();
    });
  }

  // ---------------------------------------------------------
  // 커스텀 셀렉트 (공통 .att-select 모양 + 동작). 기본 <select> 대신 씀
  // customSelect({ label, value, onChange, onToggle, size: 'sm', inline, hideLabel })
  //   onToggle(open): 목록을 열고 닫을 때 (확인창 안에서 목록이 잘리지 않게 할 때 씀)
  //   .field: 라벨까지 묶은 .att-field, .value: 고른 값 읽기·쓰기,
  //   .setOptions(items, value): 항목 다시 채우기 (items: [{ value, label }], label 은 textContent)
  // 키보드: 단추 Enter·Space·↑↓ 열기, 목록 ↑↓·Home·End 이동, Enter·Space 고르기, Esc 닫기, Tab 닫고 다음으로
  // ---------------------------------------------------------
  let selectSeq = 0;
  function customSelect({ label, value = null, onChange, onToggle, size, inline, hideLabel }) {
    selectSeq += 1;
    const base = `att-select-${selectSeq}`;
    const field = el('div', inline ? 'att-field att-field--inline' : 'att-field');
    const lab = el('span', hideLabel ? 'att-field__label sr-only' : 'att-field__label', label);
    lab.id = `${base}-label`;
    const root = el('div', size === 'sm' ? 'att-select att-select--sm' : 'att-select');
    const btn = el('button', 'att-select__button');
    btn.type = 'button';
    btn.id = `${base}-btn`;
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', `${base}-list`);
    btn.setAttribute('aria-labelledby', `${lab.id} ${btn.id}`);
    const shown = el('span', 'att-select__value');
    btn.appendChild(shown);
    const list = el('ul', 'att-select__list');
    list.id = `${base}-list`;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-labelledby', lab.id);
    list.tabIndex = -1;
    list.hidden = true;
    root.append(btn, list);
    field.append(lab, root);

    let items = [];
    let current = value;
    let active = -1;

    function render() {
      list.replaceChildren();
      items.forEach((it, i) => {
        const li = el('li', 'att-select__option', it.label);
        li.id = `${base}-o${i}`;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', String(it.value === current));
        li.addEventListener('click', () => choose(i));
        list.appendChild(li);
      });
      const cur = items.find((it) => it.value === current);
      shown.textContent = cur ? cur.label : '';
    }

    function setActive(i) {
      const opts = [...list.children];
      opts.forEach((o) => o.classList.remove('is-active'));
      active = opts.length ? (i + opts.length) % opts.length : -1;
      if (active < 0) {
        list.removeAttribute('aria-activedescendant');
        return;
      }
      opts[active].classList.add('is-active');
      list.setAttribute('aria-activedescendant', opts[active].id);
      opts[active].scrollIntoView({ block: 'nearest' });
    }

    function isOpen() {
      return !list.hidden;
    }

    function open() {
      if (!items.length || btn.disabled) return;
      if (onToggle) onToggle(true);
      list.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      list.focus();
      setActive(Math.max(0, items.findIndex((it) => it.value === current)));
    }

    function close(focusButton) {
      if (!isOpen()) return;
      list.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      [...list.children].forEach((o) => o.classList.remove('is-active'));
      list.removeAttribute('aria-activedescendant');
      active = -1;
      if (onToggle) onToggle(false);
      if (focusButton) btn.focus();
    }

    function choose(i) {
      const it = items[i];
      close(true);
      if (!it || it.value === current) return;
      current = it.value;
      render();
      if (onChange) onChange(current);
    }

    btn.addEventListener('click', () => (isOpen() ? close(true) : open()));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        open();
      }
    });
    list.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') setActive(active + 1);
      else if (e.key === 'ArrowUp') setActive(active - 1);
      else if (e.key === 'Home') setActive(0);
      else if (e.key === 'End') setActive(items.length - 1);
      else if (e.key === 'Enter' || e.key === ' ') choose(active);
      else if (e.key === 'Escape') {
        e.stopPropagation(); // 확인창 안에서는 창이 아니라 목록만 닫음
        close(true);
      } else if (e.key === 'Tab') {
        close(false);
        return;
      } else return;
      e.preventDefault();
    });
    document.addEventListener('pointerdown', (e) => {
      if (isOpen() && !root.contains(e.target)) close(false);
    });

    return {
      field,
      button: btn,
      close: () => close(false),
      get value() { return current; },
      set value(v) { current = v; render(); },
      setOptions(next, v) {
        close(false);
        items = next.slice();
        current = items.some((it) => it.value === v) ? v : (items[0] ? items[0].value : null);
        render();
      },
    };
  }

  // ---------------------------------------------------------
  // 출석 설정 (A08)
  // ---------------------------------------------------------
  const settingsMsg = $('settings-msg');
  // 예배 요일: 커스텀 셀렉트 (값은 요일 숫자 문자열 '0'~'6', 0 = 일요일)
  const setWeekday = customSelect({ label: '예배 요일', value: '0' });
  setWeekday.setOptions(['일', '월', '화', '수', '목', '금', '토'].map((d, i) => ({ value: String(i), label: `${d}요일` })), '0');
  $('set-weekday-slot').replaceWith(setWeekday.field);
  const setService = $('set-service');
  const setOpen = $('set-open');
  const setClose = $('set-close');
  const setAbsent = $('set-absent');
  const setPin = $('set-pin');
  const timeError = $('time-error');
  const pinError = $('pin-error');

  // 초기 비밀번호는 입력칸에만 넣고 변수에는 남기지 않음
  function keepSettings(data, fillPin) {
    const c = data && typeof data === 'object' ? data : {};
    if (fillPin) setPin.value = typeof c.initial_pin === 'string' ? c.initial_pin : '';
    delete c.initial_pin;
    settings = c;
    syncClasses();
    syncStats();
    syncSpecial();
    syncGroups();
  }

  async function loadSettings(fill) {
    const res = await call('att_admin_settings');
    if (!res.ok) {
      if (!res.auth) setMsg(settingsMsg, res.message, true);
      return;
    }
    keepSettings(res.data);
    if (fill) fillSettings();
    renderSpecial();
  }

  // 초기 비밀번호 카드 (학생 관리 탭, 사용자 결정 2026-12-25)
  async function loadPin() {
    const res = await call('att_admin_settings');
    if (!res.ok) {
      if (!res.auth) setMsg(studentsMsg, res.message, true);
      return;
    }
    keepSettings(res.data, true);
    setError(pinError, '', [setPin]);
    $('set-pin-caption').textContent = setPin.value
      ? '바꾸면 그다음 등록·초기화부터 적용돼요.'
      : '아직 정하지 않았어요. 정해야 학생을 등록할 수 있어요.';
    setSecretVisible($('form-pin').querySelector('[data-secret-toggle]'), setPin, false);
  }

  function fillSettings() {
    const c = settings || {};
    setWeekday.value = String(c.service_weekday ?? 0);
    setService.value = hhmm(c.service_time);
    setOpen.value = hhmm(c.open_time);
    setClose.value = hhmm(c.close_time);
    setAbsent.value = c.absent_weeks != null ? String(c.absent_weeks) : '';
    setError(timeError, '', [setService, setOpen, setClose, setAbsent]);

    document.querySelectorAll('[data-feature]').forEach((input) => {
      input.checked = !!c[input.dataset.feature];
    });

    specialDate.min = seoulToday();
    if (!specialOpen.value) specialOpen.value = hhmm(c.open_time);
    if (!specialClose.value) specialClose.value = hhmm(c.close_time);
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
      setError(timeError, '시각을 모두 입력해 주세요.', missing);
      missing[0].focus();
      return;
    }
    if (setOpen.value >= setClose.value) {
      setError(timeError, '출석 시작은 종료보다 빨라야 해요.', [setOpen, setClose]);
      setOpen.focus();
      return;
    }
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) {
      setError(timeError, '장기 결석 기준은 1~12주로 입력해 주세요.', [setAbsent]);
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
      setError(pinError, '숫자 6자리로 입력해 주세요.', [setPin]);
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
      $('set-pin-caption').textContent = '바꾸면 그다음 등록·초기화부터 적용돼요.';
      setMsg(studentsMsg, '저장했어요. 그다음 등록·초기화부터 적용돼요.');
      studentsMsg.scrollIntoView({ block: 'nearest' });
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
      if (key === 'feature_admin_stats') syncStats();
      if (key === 'feature_special_days') syncSpecial();
      if (key === 'feature_groups') syncGroups();
      if (key === 'feature_classes') renderKind(currentTab());
      const name = input.parentElement.querySelector('.att-switch__text').dataset.name;
      setMsg(settingsMsg, `${name} 기능을 ${on ? '켰어요' : '껐어요'}.`);
      input.focus();
    });
  });

  // 예외 날짜 (feature_special_days, 평소 꺼 둠)
  // - 카드는 template 안에만 있고, 켜졌을 때만 template 앞에 넣음 (꺼지면 빼냄, CSS 로 가리지 않음)
  // - 응답에 값이 없으면(SQL 실행 전) 꺼진 것으로 봄
  const tplSpecial = $('tpl-special');
  const specialCard = tplSpecial.content.firstElementChild.cloneNode(true);
  const sq = (id) => specialCard.querySelector(`#${id}`);
  const formSpecial = sq('form-special');
  const specialDate = sq('special-date');
  const specialRest = sq('special-rest');
  const specialOpen = sq('special-open');
  const specialClose = sq('special-close');
  const specialError = sq('special-error');
  const specialRows = sq('special-rows');

  function specialOn() {
    return !!(settings && settings.feature_special_days === true);
  }

  function syncSpecial() {
    const on = specialOn();
    const inDoc = document.contains(specialCard);
    if (on && !inDoc) tplSpecial.before(specialCard);
    else if (!on && inDoc) specialCard.remove();
  }

  function syncSpecialRest() {
    sq('special-times').hidden = specialRest.checked;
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
    const btn = sq('btn-special');
    if (isBusy(btn)) return;
    const date = specialDate.value;
    const rest = specialRest.checked;
    const c = settings || {};
    // 쉬는 날이어도 서버가 시작 < 종료를 확인하므로 기본 시간을 함께 보냄
    const open = rest ? hhmm(c.open_time) || '10:00' : specialOpen.value;
    const close = rest ? hhmm(c.close_time) || '12:00' : specialClose.value;
    setError(specialError, '', [specialDate, specialOpen, specialClose]);
    if (!date) {
      setError(specialError, '날짜를 입력해 주세요.', [specialDate]);
      specialDate.focus();
      return;
    }
    if (date < seoulToday()) {
      setError(specialError, '지난 날짜는 입력할 수 없어요.', [specialDate]);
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
      setMsg(settingsMsg, `${dateLabel(date)} 예외 날짜를 저장했어요.`);
      await loadSettings(false);
    });
  });

  function renderSpecial() {
    const rows = specialRows;
    rows.replaceChildren();
    const list = settings && Array.isArray(settings.special_days) ? settings.special_days : [];
    if (list.length === 0) {
      const tr = el('tr');
      const td = el('td', 'att-table__empty', '저장한 예외 날짜가 없어요.');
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
      title: `${label} 예외 날짜를 삭제할까요?`,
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
      setMsg(settingsMsg, `${label} 예외 날짜를 삭제했어요.`);
      await loadSettings(false);
      specialDate.focus();
    });
  }

  // ---------------------------------------------------------
  // 출석 통계 (A10, 2차 기능 feature_admin_stats)
  // - 꺼져 있으면 탭·패널·상세 창을 문서에 넣지 않음 (template 안에만 있음)
  // - 켜지면 처음 한 번 template 을 복사해 이벤트를 연결하고, 켜고 끌 때 문서에 넣거나 뺌
  // - att_admin_stats(p_from, p_to, p_group=null), att_admin_student_detail(p_id) 만 호출
  // ---------------------------------------------------------
  const STATS_SORTS = ['grade', 'name', 'present'];
  let stats = null;         // 복사한 요소 묶음 (처음 켤 때 만듦)
  let statsData = null;     // att_admin_stats 응답 (선생님을 보면 att_admin_teacher_stats, 모양 같음)
  let statsKind = 's';      // statsData 가 학생('s')인지 선생님('t')인지
  let statsSeq = 0;
  let detailSeq = 0;
  let daySeq = 0;
  let statsPeriod = 'year'; // year(기본) | half | month | custom(기간 설정). 버튼 순서도 같음 (사용자 결정 2026-12-25)
  let statsRange = null;     // [from, to] 'YYYY-MM-DD'
  // 학생별 기록 정렬. null = 기본 (학년 기능 켜짐 → 학년순, 꺼짐 → 이름순, 사용자 결정 2026-12-25)
  let statsSort = null;
  // 날짜별 출석은 처음에 최근 DAYS_SHOWN 개만. 기간을 다시 불러오면 접힘
  const DAYS_SHOWN = 5;
  let daysOpen = false;

  function statsOn() {
    return !!(settings && settings.feature_admin_stats);
  }

  function buildStats() {
    const frag = $('tpl-stats').content.cloneNode(true);
    const q = (id) => frag.getElementById(id);
    const s = {
      tab: el('li'),
      panel: q('panel-stats'),
      dialog: q('dialog-detail'),
      perfectDialog: q('dialog-perfect'),
      dayDialog: q('dialog-day'),
      printDialog: q('dialog-print'),
      printBtn: q('btn-stats-print'),
      dayTitle: q('day-title'),
      dayDesc: q('day-desc'),
      dayError: q('day-error'),
      dayRows: q('day-rows'),
      perfectValue: q('stats-perfect-value'),
      perfectMore: el('dd', 'att-admin__stat-more'),
      perfectBtn: el('button', 'att-text-btn', '명단 보기'),
      perfectTitle: q('perfect-title'),
      perfectDesc: q('perfect-desc'),
      perfectRows: q('perfect-rows'),
      msg: q('stats-msg'),
      range: q('stats-range'),
      conditions: q('stats-conditions'),
      periods: [...frag.querySelectorAll('[data-period]')],
      custom: q('stats-custom'),
      customError: q('stats-custom-error'),
      from: q('stats-from'),
      to: q('stats-to'),
      empty: q('stats-empty'),
      summary: q('stats-summary'),
      sessions: q('stats-sessions'),
      weeks: q('stats-weeks'),
      avg: q('stats-avg'),
      rate: q('stats-rate'),
      rateUnit: q('stats-rate-unit'),
      perfect: q('stats-perfect'),
      charts: q('stats-charts'),
      days: q('stats-days'),
      months: q('stats-months'),
      daysMore: el('div', 'att-admin__more'),
      daysBtn: el('button', 'att-text-btn'),
      absentDesc: q('stats-absent-desc'),
      absentRows: q('stats-absent-rows'),
      scope: q('stats-scope'),
      studentsLabel: q('stats-students-label'),
      count: q('stats-students-count'),
      sorts: [...frag.querySelectorAll('[data-sort]')],
      rows: q('stats-students-rows'),
      detailTitle: q('detail-title'),
      detailDesc: q('detail-desc'),
      detailError: q('detail-error'),
      detailTable: q('detail-table'),
      detailRows: q('detail-rows'),
    };

    const link = el('a', 'att-tabs__item', '출석 통계');
    link.href = '#stats';
    link.dataset.tab = 'stats';
    s.tab.appendChild(link);

    s.periods.forEach((btn) => {
      btn.addEventListener('click', () => pickPeriod(btn.dataset.period));
      // 좁은 폭에서 버튼 줄이 가로로 넘칠 때, 키보드로 옮겨 간 버튼이 반쯤 가려지지 않게 (포커스 테두리까지 보이게)
      btn.addEventListener('focus', () => btn.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    });

    s.custom.addEventListener('submit', (e) => {
      e.preventDefault();
      const from = s.from.value;
      const to = s.to.value;
      const missing = [s.from, s.to].filter((i) => !i.value);
      setError(s.customError, '', [s.from, s.to]);
      if (missing.length) {
        setError(s.customError, '시작 날짜와 끝 날짜를 모두 입력해 주세요.', missing);
        missing[0].focus();
        return;
      }
      if (from > to) {
        setError(s.customError, '시작 날짜는 끝 날짜와 같거나 빨라야 해요.', [s.from, s.to]);
        s.from.focus();
        return;
      }
      statsRange = [from, to];
      withBusy($('btn-stats-custom'), '불러오고 있어요', () => loadStats());
    });

    s.sorts.forEach((btn) => {
      btn.addEventListener('click', () => {
        statsSort = STATS_SORTS.includes(btn.dataset.sort) ? btn.dataset.sort : null;
        renderStatsStudents();
      });
    });

    s.daysBtn.type = 'button';
    s.daysBtn.setAttribute('aria-controls', 'stats-days');
    s.daysMore.appendChild(s.daysBtn);
    s.daysBtn.addEventListener('click', () => {
      daysOpen = !daysOpen;
      renderDays();
      // 접으면 목록이 짧아지므로 버튼이 화면 밖으로 밀리지 않게
      if (!daysOpen) s.daysBtn.scrollIntoView({ block: 'nearest' });
    });

    s.perfectBtn.type = 'button';
    s.perfectMore.appendChild(s.perfectBtn);
    s.perfectBtn.setAttribute('aria-haspopup', 'dialog');
    s.perfectBtn.addEventListener('click', () => openPerfect());

    wireDialog(s.perfectDialog);
    s.perfectDialog.addEventListener('close', () => s.perfectRows.replaceChildren());

    wireDialog(s.dayDialog);
    s.dayDialog.addEventListener('close', () => {
      daySeq += 1;
      s.dayRows.replaceChildren();
    });

    buildPrint(s);

    wireDialog(s.dialog);
    s.dialog.addEventListener('close', () => {
      detailSeq += 1;
      s.detailRows.replaceChildren();
      s.detailTable.hidden = true;
    });
    return s;
  }

  // 설정값에 맞춰 탭·패널·상세 창을 넣거나 뺌 (새로고침 없이)
  function syncStats() {
    const on = statsOn();
    if (on && !stats) stats = buildStats();
    if (!stats) return;
    const inDoc = document.contains(stats.panel);
    if (on && !inDoc) {
      const tabs = document.querySelector('.att-tabs__list');
      const todayLi = tabs.querySelector('[data-tab="today"]').closest('li');
      todayLi.after(stats.tab);
      $('panel-today').after(stats.panel);
      document.body.insertBefore(stats.perfectDialog, $('tpl-stats'));
      document.body.insertBefore(stats.dayDialog, $('tpl-stats'));
      document.body.insertBefore(stats.dialog, $('tpl-stats'));
      document.body.insertBefore(stats.printDialog, $('tpl-stats'));
      stats.panel.hidden = currentTab() !== 'stats';
      placeStatsGrade();
    } else if (!on && inDoc) {
      if (stats.dialog.open) stats.dialog.close();
      if (stats.perfectDialog.open) stats.perfectDialog.close();
      if (stats.dayDialog.open) stats.dayDialog.close();
      if (stats.printDialog.open) stats.printDialog.close();
      statsSeq += 1;
      statsData = null;
      stats.tab.remove();
      stats.panel.remove();
      stats.dialog.remove();
      stats.perfectDialog.remove();
      stats.dayDialog.remove();
      stats.printDialog.remove();
      stats.perfectMore.remove();
      stats.daysMore.remove();
      [stats.days, stats.months, stats.absentRows, stats.rows].forEach((n) => n.replaceChildren());
      setMsg(stats.msg, '');
      if (signedIn && location.hash === '#stats') route(false);
    }
  }

  // 서울 날짜 기준 기간. 반기는 1~6월 / 7~12월 (서버 period_from·period_to 와 같은 규칙)
  function periodRange(kind) {
    const t = seoulToday();
    const y = t.slice(0, 4);
    const m = Number(t.slice(5, 7));
    const pad = (n) => String(n).padStart(2, '0');
    if (kind === 'year') return [`${y}-01-01`, `${y}-12-31`];
    if (kind === 'half') return m <= 6 ? [`${y}-01-01`, `${y}-06-30`] : [`${y}-07-01`, `${y}-12-31`];
    const last = new Date(Date.UTC(Number(y), m, 0)).getUTCDate();
    return [`${y}-${pad(m)}-01`, `${y}-${pad(m)}-${pad(last)}`];
  }

  // 'YYYY-MM-DD' → '2026.12.1'
  function fullDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? `${m[1]}.${Number(m[2])}.${Number(m[3])}` : (iso || '');
  }

  // 'YYYY-MM-DD' → '12.21' (올해가 아니면 '2025.12.21')
  function shortDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return iso || '';
    const md = `${Number(m[2])}.${Number(m[3])}`;
    return m[1] === seoulToday().slice(0, 4) ? md : `${m[1]}.${md}`;
  }

  // 'YYYY-MM' → '12월' (올해가 아니면 '2025년 12월')
  function monthLabel(ym) {
    const [y, m] = ym.split('-');
    return y === seoulToday().slice(0, 4) ? `${Number(m)}월` : `${y}년 ${Number(m)}월`;
  }

  function oneDecimal(n) {
    return (Math.round(n * 10) / 10).toFixed(1);
  }

  function pickPeriod(kind) {
    statsPeriod = kind;
    syncPeriodButtons();
    if (kind === 'custom') {
      // 지금 보던 기간을 칸에 채워 두고, "이 기간 보기"를 누르면 불러옴
      if (statsRange) {
        stats.from.value = statsRange[0];
        stats.to.value = statsRange[1];
      }
      setError(stats.customError, '', [stats.from, stats.to]);
      stats.from.focus();
      return;
    }
    statsRange = periodRange(kind);
    loadStats();
  }

  function syncPeriodButtons() {
    stats.periods.forEach((btn) => {
      const on = btn.dataset.period === statsPeriod;
      btn.setAttribute('aria-pressed', String(on));
    });
    stats.custom.hidden = statsPeriod !== 'custom';
  }

  async function loadStats() {
    if (!stats) return;
    daysOpen = false;
    if (statsPeriod !== 'custom' || !statsRange) {
      if (statsPeriod === 'custom') statsPeriod = 'year';
      statsRange = periodRange(statsPeriod);
    }
    syncPeriodButtons();
    const [from, to] = statsRange;
    stats.range.textContent = `${fullDate(from)} ~ ${fullDate(to)}`;
    const mine = ++statsSeq;
    const group = groupsActive && statsGrade !== 'all' ? statsGrade : null;
    const k = kind;
    const res = await callStats(k, from, to, group);
    if (mine !== statsSeq || !document.contains(stats.panel)) return;
    if (!res.ok) {
      if (!res.auth) setMsg(stats.msg, res.message, true);
      return;
    }
    setMsg(stats.msg, '');
    statsData = res.data && typeof res.data === 'object' ? res.data : {};
    statsKind = k;
    placeStatsGrade();
    renderStats();
  }

  // 반 선생님이면 고른 반만 (전체는 서버가 맡은 반만 줌)
  function callStats(k, from, to, group) {
    if (k === 't') return call('att_admin_teacher_stats', { p_from: from, p_to: to });
    const params = { p_from: from, p_to: to, p_group: group };
    if (onlyMine() && teacherClass !== 'all') params.p_class = teacherClass;
    else if (onlyMine() && isExec()) params.p_mine = true;
    return call('att_admin_stats', params);
  }

  function callDetail(k, id) {
    return call(k === 't' ? 'att_admin_teacher_detail' : 'att_admin_student_detail', { p_id: id });
  }

  function renderStats() {
    const d = statsData || {};
    const sessions = Array.isArray(d.sessions) ? d.sessions : [];
    const has = sessions.length > 0;

    stats.scope.textContent = onlyMine() ? '우리 반 학생만 계산해요.' : (classesOn() ? '학생과 선생님은 따로 계산해요.' : '');
    stats.empty.hidden = has;
    stats.summary.hidden = !has;
    stats.charts.hidden = !has;
    stats.months.replaceChildren();
    if (!has) renderDays();

    if (has) {
      const sum = sessions.reduce((n, x) => n + (Number(x.present) || 0), 0);
      stats.sessions.textContent = String(sessions.length);
      // 고른 기간의 총 주 수 (예배 요일을 모르면 숨김)
      const weeks = totalWeeks();
      stats.weeks.textContent = weeks ? `총 ${weeks}주` : '';
      stats.weeks.hidden = !weeks;
      stats.avg.textContent = oneDecimal(sum / sessions.length);
      const rate = d.average_rate;
      const hasRate = rate !== null && rate !== undefined && rate !== '';
      stats.rate.textContent = hasRate ? String(Number(rate)) : '-';
      stats.rateUnit.hidden = !hasRate;
      // 칸 숫자는 서버 perfect, 명단은 students 에서 같은 기준으로 계산 (perfectList)
      stats.perfect.textContent = String(Number(d.perfect) || 0);
      renderDays();
      renderMonths(sessions);
    }

    // 개근 1명 이상일 때만 "명단 보기" 버튼을 넣음 (0명이면 만들지 않음)
    if (has && perfectList().length > 0) {
      if (!document.contains(stats.perfectMore)) stats.perfectValue.after(stats.perfectMore);
    } else {
      if (document.activeElement === stats.perfectBtn) stats.panel.querySelector('[data-period][aria-pressed="true"]').focus();
      stats.perfectMore.remove();
    }

    renderAbsent(Array.isArray(d.consecutive_absent) ? d.consecutive_absent : [], d.absent_weeks);
    renderStatsStudents();
  }

  // 막대 한 줄: 이름 / 막대(장식, 읽지 않음) / 숫자 글자
  // 막대는 <progress> 로 그려 인라인 style 을 쓰지 않음
  function barRow(label, value, max, text) {
    const li = el('li', 'att-admin__bar-row');
    const bar = el('progress', 'att-admin__bar');
    bar.max = max > 0 ? max : 1;
    bar.value = Math.max(0, Math.min(value, bar.max));
    bar.setAttribute('aria-hidden', 'true');
    li.append(el('span', 'att-admin__bar-label', label), bar, el('span', 'att-admin__bar-value', text));
    return li;
  }

  // 날짜별: 최근 예배가 위. 막대는 그날 기록(출석+결석) 가운데 출석
  // DAYS_SHOWN 개를 넘으면 최근 것만 보이고 "전체 보기" 버튼으로 펼침 (같은 자리에서 다시 그림)
  function renderDays() {
    const d = statsData || {};
    const all = (Array.isArray(d.sessions) ? d.sessions : []).slice().reverse();
    const many = all.length > DAYS_SHOWN;
    const list = many && !daysOpen ? all.slice(0, DAYS_SHOWN) : all;
    stats.days.replaceChildren();
    list.forEach((x) => {
      const p = Number(x.present) || 0;
      const a = Number(x.absent) || 0;
      const row = barRow(dateLabel(x.date), p, p + a, `출석 ${p}명 · 결석 ${a}명`);
      const btn = el('button', 'att-text-btn att-admin__bar-more', '명단');
      btn.type = 'button';
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-label', `${dateLabel(x.date)} 명단`);
      btn.addEventListener('click', () => openDay(btn, x.date));
      row.appendChild(btn);
      stats.days.appendChild(row);
    });
    if (many) {
      stats.daysBtn.textContent = daysOpen ? '접기' : `전체 보기 (${all.length}개)`;
      stats.daysBtn.setAttribute('aria-expanded', String(daysOpen));
      if (!document.contains(stats.daysMore)) stats.days.after(stats.daysMore);
    } else {
      if (document.activeElement === stats.daysBtn) stats.panel.querySelector('[data-period][aria-pressed="true"]').focus();
      stats.daysMore.remove();
    }
  }

  // 날짜별 명단 창: 그날 결석한 학생이 위, 출석한 학생이 아래 (보기만, 정정은 오늘의 출석에서)
  // 통계에서 고른 학년이 있으면 막대 숫자와 맞게 그 학년만
  async function openDay(btn, date) {
    const mine = ++daySeq;
    stats.dayTitle.textContent = `${dateLabel(date)} 명단`;
    stats.dayDesc.textContent = '불러오고 있어요.';
    stats.dayError.textContent = '';
    stats.dayRows.replaceChildren();
    openDialog(stats.dayDialog, btn);
    const res = await call('att_admin_today', { p_date: date });
    if (mine !== daySeq || !stats.dayDialog.open) return;
    const people = res.ok && res.data ? (statsKind === 't' ? res.data.teachers : res.data.students) : null;
    if (!Array.isArray(people)) {
      stats.dayDesc.textContent = '';
      if (!res.auth) stats.dayError.textContent = res.ok ? '명단을 찾을 수 없어요. 새로고침해 주세요.' : res.message;
      return;
    }
    const filtering = statsKind === 's' && groupsActive && statsGrade !== 'all';
    const list = people.filter((s) => (!filtering || matchGrade(s, statsGrade)) && (statsKind === 't' || inScope(s)));
    const absent = list.filter((s) => s.status === 'absent');
    const present = list.filter((s) => s.status === 'present');
    stats.dayDesc.textContent = `${filtering ? `${gradeLabel(statsGrade)} ` : ''}출석 ${present.length}명, 결석 ${absent.length}명`;
    stats.dayRows.append(
      rosterGroup('결석', absent, `결석한 ${word(statsKind)}이 없어요.`, true, { k: statsKind, viewOnly: true, dialog: true }),
      rosterGroup('출석', present, `출석한 ${word(statsKind)}이 없어요.`, true, { k: statsKind, viewOnly: true, dialog: true }),
    );
  }

  // 월별 평균 출석 인원: 최근 달이 위. 막대는 가장 높은 달 기준
  function renderMonths(sessions) {
    const map = new Map();
    sessions.forEach((x) => {
      const key = String(x.date || '').slice(0, 7);
      const m = map.get(key) || { sum: 0, n: 0 };
      m.sum += Number(x.present) || 0;
      m.n += 1;
      map.set(key, m);
    });
    const months = [...map.entries()].map(([key, m]) => ({ key, n: m.n, avg: m.sum / m.n }));
    const top = Math.max(...months.map((m) => m.avg), 0);
    months.reverse().forEach((m) => {
      stats.months.appendChild(barRow(monthLabel(m.key), m.avg, top, `평균 ${oneDecimal(m.avg)}명 · 예배 ${m.n}회`));
    });
  }

  function detailButton(s) {
    const btn = button('자세히', 'secondary', (b) => openDetail(b, s));
    btn.classList.add('att-btn--sm');
    btn.setAttribute('aria-label', `${s.name} 자세히`);
    return btn;
  }

  function emptyRow(tbody, text, cols) {
    const tr = el('tr');
    const td = el('td', 'att-table__empty', text);
    td.colSpan = cols;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  // 장기 결석: 기간과 상관없이 최근 예배부터 연속으로 빠진 주
  function renderAbsent(list, weeks) {
    const w = Number(weeks) || 0;
    stats.absentDesc.textContent = w
      ? `${w}주 이상 연속으로 빠진 ${word(statsKind)}이에요.`
      : `연속으로 빠진 ${word(statsKind)}이에요.`; // 기간과 상관없다는 안내는 기간 카드 안내 글에 있음
    const rows = stats.absentRows;
    rows.replaceChildren();
    if (list.length === 0) {
      emptyRow(rows, `장기 결석 ${word(statsKind)}이 없어요.`, 3);
      return;
    }
    list.forEach((s) => {
      const tr = el('tr');
      const name = el('th', 'att-table__name', s.name);
      name.scope = 'row';
      const tdState = el('td');
      tdState.appendChild(el('span', 'att-badge att-badge--absent', `${Number(s.weeks) || 0}주 연속 결석`));
      const tdAct = el('td', 'att-table__actions');
      tdAct.appendChild(detailButton(s));
      tr.append(name, tdState, tdAct);
      rows.appendChild(tr);
    });
  }

  function hasRate(s) {
    return s.rate !== null && s.rate !== undefined;
  }

  // 통계 표의 이름 칸. 쉬는 중인 학생(is_active false)은 이름 옆에 학생 관리와 같은 회색 배지
  function statsNameCell(s) {
    const th = nameCell(s, statsKind);
    if (s.is_active === false) th.appendChild(el('span', 'att-badge att-admin__name-badge', statsKind === 't' ? '배정 해제' : '쉬는 중'));
    return th;
  }

  // 지금 쓰는 정렬. 학년순을 고른 채 학년 기능이 꺼지면 이름순으로 바꿈
  function currentStatsSort() {
    if (statsSort === 'grade' && !leadOn(statsKind)) return 'name';
    return statsSort || (leadOn(statsKind) ? 'grade' : 'name');
  }

  // 학년 순서 (groups 는 sort_order 순). 학년이 없으면 맨 뒤
  function gradeRank(s) {
    const order = onlyMine() ? me.classes : groups;
    const i = order.findIndex((g) => g.id === leadKey(s));
    return i < 0 ? order.length : i;
  }

  // 학생별 기록: 학년순(중1 → 고3, 학년 없음 맨 뒤, 같은 학년은 이름순), 이름순, 출석순(출석 많은 순 → 이름)
  function renderStatsStudents() {
    if (!stats) return;
    stats.studentsLabel.textContent = `${word(statsKind)}별 기록`;
    const sort = currentStatsSort();
    stats.sorts.forEach((btn) => {
      if (btn.dataset.sort === 'grade') {
        btn.hidden = !leadOn(statsKind);
        btn.textContent = `${leadHead()}순`;
      }
      const on = btn.dataset.sort === sort;
      btn.setAttribute('aria-pressed', String(on));
    });

    const list = statsData && Array.isArray(statsData.students) ? [...statsData.students] : [];
    const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'ko');
    if (sort === 'grade') list.sort((a, b) => gradeRank(a) - gradeRank(b) || byName(a, b));
    else if (sort === 'name') list.sort(byName);
    else list.sort((a, b) => (Number(b.present) || 0) - (Number(a.present) || 0) || byName(a, b));

    syncLeadHead(stats.rows, statsKind);
    stats.count.textContent = statsData ? `${list.length}명` : '';
    const rows = stats.rows;
    rows.replaceChildren();
    if (!statsData) return;
    if (list.length === 0) {
      emptyRow(rows, statsKind === 's' && groupsActive && statsGrade !== 'all' ? '고른 학년의 학생이 없어요.' : `등록된 ${word(statsKind)}이 없어요.`, 6 + leadCols(statsKind));
      return;
    }
    // 공통 --cols 칸: 라벨(목록 모양에서만 보임) + 값. 값이 없으면 "-"
    const numCell = (label, value) => {
      const td = el('td', 'att-table__num');
      td.append(el('span', 'att-table__label', `${label} `), document.createTextNode(value));
      return td;
    };
    list.forEach((s) => {
      const tr = el('tr');
      const name = statsNameCell(s);

      const p = Number(s.present) || 0;
      const a = Number(s.absent) || 0;
      const tdAct = el('td', 'att-table__actions');
      tdAct.appendChild(detailButton(s));

      tr.append(
        ...leadCells(s, statsKind),
        name,
        numCell('출석', `${p}회`),
        numCell('결석', `${a}회`),
        numCell('출석률', hasRate(s) ? `${Number(s.rate)}%` : '-'),
        numCell('마지막 출석', s.last_present ? shortDate(s.last_present) : '-'),
        tdAct,
      );
      rows.appendChild(tr);
    });
  }

  // 개근: 서버 perfect 와 같은 기준 (고른 기간에 출석 1회 이상, 결석 0회). 이름순
  function perfectList() {
    const list = statsData && Array.isArray(statsData.students) ? statsData.students : [];
    return list
      .filter((s) => (Number(s.present) || 0) > 0 && (Number(s.absent) || 0) === 0)
      .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ko'));
  }

  // 고른 기간의 총 주 수: 예배 요일(출석 설정)이 몇 번 있는지. 아직 오지 않은 주도 셈 (올해면 52주 또는 53주)
  function totalWeeks() {
    const [from, to] = statsRange || periodRange(statsPeriod === 'custom' ? 'year' : statsPeriod);
    const day = settings ? Number(settings.service_weekday) : NaN;
    const start = Date.parse(`${from}T00:00:00Z`);
    const end = Date.parse(`${to}T00:00:00Z`);
    if (!(day >= 0 && day <= 6) || !(start <= end)) return 0;
    const first = (day - new Date(start).getUTCDay() + 7) % 7;
    const days = Math.round((end - start) / 86400000);
    return days < first ? 0 : Math.floor((days - first) / 7) + 1;
  }

  // 개근 창 설명: "올해 총 52주 · 지금까지 예배 4회" (사용자 결정 2026-12-26 A안)
  // 학생 줄은 드린 예배 기준이라 52주와 비교하지 않음
  function perfectSummary() {
    const label = { year: '올해', half: Number(seoulToday().slice(5, 7)) <= 6 ? '상반기' : '하반기', month: '이번 달' }[statsPeriod]
      || stats.range.textContent;
    const held = `지금까지 예배 ${((statsData && statsData.sessions) || []).length}회`;
    const weeks = totalWeeks();
    return weeks ? `${label} 총 ${weeks}주 · ${held}` : `${label} ${held}`;
  }

  function openPerfect() {
    const list = perfectList();
    stats.perfectTitle.textContent = `개근 ${word(statsKind)} ${list.length}명`;
    stats.perfectDesc.textContent = perfectSummary();
    const rows = stats.perfectRows;
    rows.replaceChildren();
    list.forEach((s) => {
      const tr = el('tr');
      const name = statsNameCell(s);
      const tdMeta = el('td', 'att-table__meta', `${Number(s.present) || 0}회 개근`);
      const tdAct = el('td', 'att-table__actions');
      // 자세히: 개근 창을 닫고 상세 창을 엶. 상세 창을 닫으면 "명단 보기"로 포커스
      const btn = button('자세히', 'secondary', () => {
        openers.delete(stats.perfectDialog);
        stats.perfectDialog.close();
        openDetail(stats.perfectBtn, s);
      });
      btn.classList.add('att-btn--sm');
      btn.setAttribute('aria-label', `${s.name} 자세히`);
      tdAct.appendChild(btn);
      tr.append(name, tdMeta, tdAct);
      rows.appendChild(tr);
    });
    openDialog(stats.perfectDialog, stats.perfectBtn);
  }

  // 학생 상세 창: 통계에서 고른 기간(연 시점의 from~to)의 기록만 (최근이 위)
  // att_admin_student_detail 은 전체 기록을 주므로 화면에서 거름 (출결은 연도별 관리, 사용자 결정 2026-12-24)
  async function openDetail(btn, s) {
    if (!stats) return;
    const [from, to] = statsRange || periodRange(statsPeriod === 'custom' ? 'year' : statsPeriod);
    const mine = ++detailSeq;
    stats.detailTitle.textContent = `${s.name} 출석 기록`;
    stats.detailDesc.textContent = '불러오고 있어요.';
    stats.detailError.textContent = '';
    stats.detailRows.replaceChildren();
    stats.detailTable.hidden = true;
    openDialog(stats.dialog, btn);
    // 기다리는 동안 창을 닫으면 close 에서 detailSeq 가 올라가 그리지 않음
    const res = await callDetail(statsKind, s.id);
    if (mine !== detailSeq || !stats.dialog.open) return;
    if (!res.ok || !res.data || typeof res.data !== 'object') {
      stats.detailDesc.textContent = '';
      if (!res.auth) {
        stats.detailError.textContent = res.ok
          ? `${word(statsKind)} 정보를 찾을 수 없어요. 새로고침해 주세요.`
          : res.message;
      }
      return;
    }
    const d = res.data;
    const all = Array.isArray(d.records) ? d.records : [];
    const records = all.filter((r) => typeof r.date === 'string' && r.date >= from && r.date <= to);
    const p = records.filter((r) => r.status === 'present').length;
    const a = records.filter((r) => r.status === 'absent').length;
    const range = `${shortDate(from)} ~ ${shortDate(to)}`;
    stats.detailTitle.textContent = `${d.name || s.name} 출석 기록`;
    stats.detailDesc.textContent = d.registered_on
      ? `등록일 ${fullDate(d.registered_on)} · ${range} 출석 ${p}회, 결석 ${a}회`
      : `${range} 출석 ${p}회, 결석 ${a}회`;
    stats.detailTable.hidden = false;
    if (records.length === 0) {
      emptyRow(stats.detailRows, '이 기간에는 기록이 없어요.', 3);
      return;
    }
    records.forEach((r) => {
      const tr = el('tr');
      const th = el('th', 'att-table__name', dateLabel(r.date));
      th.scope = 'row';
      const badge = STATUS_BADGE[r.status] || STATUS_BADGE.none;
      const tdState = el('td');
      tdState.appendChild(el('span', badge[0], badge[1]));
      const meta = [];
      if (r.status === 'present') {
        if (r.checked_at) meta.push(r.checked_at);
        if (methodText(r)) meta.push(methodText(r));
      }
      tr.append(th, tdState, el('td', 'att-table__meta', meta.join(' · ')));
      stats.detailRows.appendChild(tr);
    });
  }

  // ---------------------------------------------------------
  // 통계 인쇄 (사용자 결정 2026-12-26)
  //   출석부(A4 가로, 달 아래 주별 O·/), 개근 명단·출석 요약·보고서(A4 세로, 보고서는 요약+학년별 출석률+개근)
  // - 형식·기간·학년을 고르면 바로 미리보기. 인쇄할 때 같은 종이를 body 바로 아래에 복사해 그것만 인쇄
  // - 마감한 예배만 셈. 날짜 목록은 att_admin_stats, 학생별 날짜 기록은 att_admin_student_detail (SQL 변경 없음)
  // - 받은 기록은 창이 열려 있는 동안만 들고 있음
  // ---------------------------------------------------------
  const BOOK_ROWS = 25;      // 출석부 한 장 학생 수
  const PERFECT_ROWS = 44;   // 개근 명단 한 장 학생 수
  const PERFECT_COLS = 15;   // 개근 학생이 이보다 많으면 두 줄로 나란히
  const PRINT_TITLES = { book: '출석부', perfect: '개근 명단', report: '출석 보고서' };
  // 선생님 통계에서 연 창이면 앞에 "선생님"
  const printTitle = (format) => `${print.kind === 't' ? '선생님 ' : ''}${PRINT_TITLES[format]}`;
  const BOOK_DENSE = 27;     // 주가 이보다 많으면 촘촘한 표 (연도)
  const REPORT_DAYS = 14;    // 예배가 이보다 많으면 보고서 표를 월별 평균으로
  const REPORT_ROWS = 20;    // 보고서 표를 이 줄 수마다 나눔 (장이 넘어갈 때)
  const PRINT_CALLS = 6;     // 학생별 기록을 한 번에 부르는 수
  const PRINT_YEAR_MIN = 2026; // 온라인출석을 시작한 해
  let print = null;          // 인쇄 창 요소와 고른 값
  let printSeq = 0;

  function buildPrint(s) {
    const d = s.printDialog;
    const q = (id) => d.querySelector(`#${id}`);
    const p = {
      dialog: d,
      picks: q('print-picks'),
      custom: q('print-custom'),
      from: q('print-from'),
      to: q('print-to'),
      msg: q('print-msg'),
      pages: q('print-pages'),
      view: q('print-view'),
      pager: q('print-pager'),
      count: q('print-count'),
      prev: q('btn-print-prev'),
      next: q('btn-print-next'),
      go: q('btn-print-go'),
      formats: [...d.querySelectorAll('[data-print-format]')],
      periods: [...d.querySelectorAll('[data-print-period]')],
      year: customSelect({ label: '연도', hideLabel: true, onChange: () => drawPrint() }),
      part: customSelect({ label: '기간 고르기', hideLabel: true, onChange: () => drawPrint() }),
      grade: customSelect({ label: '학년', onChange: () => drawPrint() }),
      kind: 's',           // 연 시점에 보던 명단
      format: 'book',
      period: 'year',
      stats: new Map(),    // '시작|끝|학년' → att_admin_stats 응답
      records: new Map(),  // 학생 id → Map(날짜 → 상태)
      title: '',
    };
    p.picks.append(p.year.field, p.part.field);
    q('print-options').appendChild(p.grade.field);
    p.formats.forEach((btn) => btn.addEventListener('click', () => {
      p.format = btn.dataset.printFormat;
      drawPrint();
    }));
    p.periods.forEach((btn) => btn.addEventListener('click', () => {
      if (p.period === btn.dataset.printPeriod) return;
      setPrintPeriod(btn.dataset.printPeriod);
      drawPrint();
    }));
    [p.from, p.to].forEach((i) => i.addEventListener('change', () => drawPrint()));
    p.go.addEventListener('click', () => printPages());
    p.prev.addEventListener('click', () => turnPrintPage(-1));
    p.next.addEventListener('click', () => turnPrintPage(1));
    p.view.addEventListener('scroll', () => syncPrintPager(), { passive: true });
    s.printBtn.addEventListener('click', () => openPrint(s.printBtn));
    wireDialog(d);
    d.addEventListener('close', () => {
      printSeq += 1;
      p.stats.clear();
      p.records.clear();
      p.pages.replaceChildren();
      removePrintCopy();
    });
    print = p;
  }

  // 통계 화면에서 보던 기간과 학년을 미리 골라 둠
  function openPrint(btn) {
    const p = print;
    const thisYear = Number(seoulToday().slice(0, 4));
    const years = [];
    for (let y = thisYear; y >= Math.min(PRINT_YEAR_MIN, thisYear); y -= 1) years.push({ value: String(y), label: `${y}년` });
    p.year.setOptions(years, String(thisYear));
    [p.from.value, p.to.value] = statsRange || periodRange('month');
    p.kind = statsKind;
    const useGrade = p.kind === 's' && groupsActive && groups.length > 0;
    p.grade.field.hidden = !useGrade;
    p.grade.setOptions(filterItems(), useGrade ? statsGrade : 'all');
    p.formats.forEach((b) => {
      const note = b.querySelector('span');
      const base = note.dataset.base || (note.dataset.base = note.textContent);
      // 학년별 표는 전체 학생을 볼 때만 보고서에 나옴
      note.textContent = (useGrade && !onlyMine() ? base : base.replace('학년별 출석률, ', '')).replace('학생', word(p.kind));
    });
    setPrintPeriod(statsPeriod);
    openDialog(p.dialog, btn);
    drawPrint();
  }

  function setPrintPeriod(kind) {
    const p = print;
    p.period = kind;
    const m = Number(seoulToday().slice(5, 7));
    const make = (n, fn) => Array.from({ length: n }, (_, i) => ({ value: String(i), label: fn(i) }));
    const parts = {
      month: make(12, (i) => `${i + 1}월`),
      quarter: make(4, (i) => `${i + 1}분기`),
      half: make(2, (i) => (i ? '하반기' : '상반기')),
    }[kind];
    if (parts) p.part.setOptions(parts, String(Math.floor((m - 1) / (12 / parts.length))));
    p.part.field.hidden = !parts;
    p.picks.hidden = kind === 'custom';
    p.custom.hidden = kind !== 'custom';
  }

  // 고른 기간: { from, to, label }. 날짜가 비었거나 거꾸로면 { error }
  function printRange() {
    const p = print;
    if (p.period === 'custom') {
      const from = p.from.value;
      const to = p.to.value;
      if (!from || !to) return { error: '시작 날짜와 끝 날짜를 모두 입력해 주세요.' };
      if (from > to) return { error: '시작 날짜는 끝 날짜와 같거나 빨라야 해요.' };
      return { from, to, label: `${fullDate(from)} ~ ${fullDate(to)}` };
    }
    const y = Number(p.year.value);
    const size = { month: 1, quarter: 3, half: 6, year: 12 }[p.period];
    const n = p.period === 'year' ? 0 : Number(p.part.value);
    const iso = (month, day) => new Date(Date.UTC(y, month, day)).toISOString().slice(0, 10);
    const name = { month: ` ${n + 1}월`, quarter: ` ${n + 1}분기`, half: n ? ' 하반기' : ' 상반기', year: '' }[p.period];
    return { from: iso(n * size, 1), to: iso((n + 1) * size, 0), label: `${y}년${name}` };
  }

  function printNotice(text, isError) {
    print.msg.textContent = text;
    print.msg.classList.toggle('is-error', !!isError);
    print.msg.hidden = !text;
  }

  async function drawPrint() {
    const p = print;
    const mine = ++printSeq;
    const stale = () => mine !== printSeq || !p.dialog.open;
    p.formats.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.printFormat === p.format)));
    p.periods.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.printPeriod === p.period)));
    p.go.disabled = true;
    p.pager.hidden = true;
    const range = printRange();
    const fail = (text, isError) => {
      p.pages.replaceChildren();
      printNotice(text, isError);
    };
    if (range.error) { fail(range.error, true); return; }
    printNotice('불러오고 있어요.');

    const grade = p.grade.value || 'all';
    const group = p.kind === 's' && groupsActive && grade !== 'all' ? grade : null;
    const key = `${range.from}|${range.to}|${group || ''}`;
    if (!p.stats.has(key)) {
      const res = await callStats(p.kind, range.from, range.to, group);
      if (stale()) return;
      if (!res.ok || !res.data) {
        if (!res.auth) fail(res.message || '불러오지 못했어요. 다시 시도해 주세요.', true);
        return;
      }
      p.stats.set(key, res.data);
    }
    const data = p.stats.get(key);
    const sessions = Array.isArray(data.sessions) ? data.sessions : [];
    const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'ko');
    // 쉬는 중인 학생은 이 기간에 기록이 있을 때만
    const students = (Array.isArray(data.students) ? data.students : [])
      .filter((s) => (!group || s.group_id === group)
        && (s.is_active !== false || Number(s.present) + Number(s.absent) > 0))
      .sort((a, b) => (leadOn(p.kind) ? gradeRank(a) - gradeRank(b) : 0) || byName(a, b));
    if (!students.length) { fail(group ? '고른 학년의 학생이 없어요.' : `등록된 ${word(p.kind)}이 없어요.`); return; }

    const info = { label: range.label, grade: teacherClassLabel() || (leadOn(p.kind) ? (group ? gradeLabel(group) : '전체 학년') : '') };
    if (p.format === 'book') {
      const error = await loadPrintRecords(students, stale);
      if (stale()) return;
      if (error) { fail(error, true); return; }
      p.pages.replaceChildren(...bookPages(students, sessions, range, info));
    } else {
      if (!sessions.length) { fail('이 기간에 마감된 예배가 없어요.'); return; }
      if (p.format === 'perfect') p.pages.replaceChildren(...perfectPages(students, sessions, info));
      else drawReport(students, sessions, data, info);
    }
    const sheets = [...p.pages.children];
    sheets.forEach((sheet, i) => { sheet.querySelector('.att-print__page').textContent = `${i + 1} / ${sheets.length}`; });
    p.title = `${range.label} ${printTitle(p.format)}`;
    printNotice('');
    p.go.disabled = false;
    p.pager.hidden = false;
    p.view.scrollTop = 0;
    syncPrintPager();
  }

  // 미리보기에서 지금 보는 장 (0부터). 맨 위는 첫 장, 맨 아래는 마지막 장
  function printPageIndex() {
    const { view, pages } = print;
    const sheets = [...pages.children];
    if (view.scrollTop <= 1) return 0;
    if (view.scrollTop + view.clientHeight >= view.scrollHeight - 1) return sheets.length - 1;
    const line = view.getBoundingClientRect().top + view.clientHeight / 3;
    return Math.max(0, sheets.findIndex((x) => x.getBoundingClientRect().bottom > line));
  }

  // 끝에 닿은 버튼은 aria-disabled (disabled 로 하면 키보드 포커스가 사라짐)
  function syncPrintPager() {
    const p = print;
    const total = p.pages.children.length;
    if (!total) return;
    const now = printPageIndex();
    p.prev.hidden = total < 2;
    p.next.hidden = total < 2;
    p.count.textContent = total < 2 ? '총 1장' : `${now + 1} / ${total}장`;
    p.prev.setAttribute('aria-disabled', String(now === 0));
    p.next.setAttribute('aria-disabled', String(now === total - 1));
  }

  function turnPrintPage(step) {
    const sheet = print.pages.children[printPageIndex() + step];
    if (!sheet) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const { view } = print;
    const gap = parseFloat(getComputedStyle(view).paddingTop) || 0;
    const top = view.scrollTop + sheet.getBoundingClientRect().top - view.getBoundingClientRect().top - gap;
    view.scrollTo({ top, behavior: calm ? 'auto' : 'smooth' });
  }

  // 아직 받지 않은 학생의 날짜별 기록. 실패하면 문구를 돌려줌
  async function loadPrintRecords(students, stale) {
    const queue = students.filter((s) => !print.records.has(s.id));
    let error = '';
    const work = async () => {
      while (queue.length && !error && !stale()) {
        const s = queue.shift();
        const res = await callDetail(print.kind, s.id);
        if (stale()) return;
        if (!res.ok || !res.data) {
          error = res.message || '불러오지 못했어요. 다시 시도해 주세요.';
          return;
        }
        const list = Array.isArray(res.data.records) ? res.data.records : [];
        print.records.set(s.id, new Map(list.map((r) => [r.date, r.status])));
      }
    };
    await Promise.all(Array.from({ length: PRINT_CALLS }, work));
    return error;
  }

  // 종이 한 장: 머리(교회 이름, 제목, 기간·학년), 본문, 꼬리(인쇄한 날, 쪽)
  function printSheet(title, info, landscape) {
    const sheet = el('article', `att-print__sheet${landscape ? ' att-print__sheet--land' : ''}`);
    const head = el('header', 'att-print__head');
    const left = el('div');
    left.append(el('p', 'att-print__org', '향기나는교회 청소년부'), el('h3', 'att-print__title', title));
    const right = el('div', 'att-print__info');
    right.appendChild(el('p', '', info.label));
    if (info.grade) right.appendChild(el('p', '', info.grade));
    head.append(left, right);
    const body = el('div', 'att-print__body');
    const foot = el('footer', 'att-print__foot');
    foot.append(el('span', '', `${fullDate(seoulToday())} 인쇄`), el('span', 'att-print__page'));
    sheet.append(head, body, foot);
    return { sheet, body };
  }

  function printTable(className, heads) {
    const table = el('table', `att-print__table ${className}`.trim());
    const tr = el('tr');
    heads.forEach((h) => {
      const th = el('th', '', h);
      th.scope = 'col';
      tr.appendChild(th);
    });
    const thead = el('thead');
    thead.appendChild(tr);
    const tbody = el('tbody');
    table.append(thead, tbody);
    return { table, tbody };
  }

  // 출석부 세로 칸: 기간 안의 예배 요일 전부 + 다른 요일에 드린 예배. no 는 그해 몇째 주인지 (다른 요일은 없음)
  function bookDays(sessions, range) {
    const held = new Set(sessions.map((x) => x.date));
    const weekday = settings ? Number(settings.service_weekday) : 0;
    const days = [];
    const end = Date.parse(`${range.to}T00:00:00Z`);
    for (let t = Date.parse(`${range.from}T00:00:00Z`); t <= end; t += 86400000) {
      const d = new Date(t);
      const date = d.toISOString().slice(0, 10);
      const onDay = d.getUTCDay() === weekday;
      if (onDay || held.has(date)) {
        const dayOfYear = (t - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000;
        days.push({
          date,
          year: date.slice(0, 4),
          month: d.getUTCMonth() + 1,
          day: d.getUTCDate(),
          no: onDay ? Math.floor(dayOfYear / 7) + 1 : 0,
          held: held.has(date),
        });
      }
    }
    return days;
  }

  // 여러 해에 걸치면 해마다, 학생이 많으면 BOOK_ROWS 명 안쪽으로 고르게 나눠 여러 장
  function bookPages(students, sessions, range, info) {
    const days = bookDays(sessions, range);
    const years = [...new Set(days.map((d) => d.year))];
    const count = Math.ceil(students.length / BOOK_ROWS);
    const per = Math.ceil(students.length / count);
    const pages = [];
    (years.length ? years : ['']).forEach((year) => {
      const cols = days.filter((d) => d.year === year);
      const label = years.length > 1 ? `${info.label} (${year}년)` : info.label;
      for (let i = 0; i < count; i += 1) {
        const { sheet, body } = printSheet(printTitle('book'), { ...info, label }, true);
        body.append(
          bookTable(students.slice(i * per, (i + 1) * per), cols, i === count - 1 ? students : null),
          el('p', 'att-print__note', 'O 출석   / 결석   빈칸은 기록 없음'),
        );
        pages.push(sheet);
      }
    });
    return pages;
  }

  function bookTable(rows, cols, all) {
    const dense = cols.length > BOOK_DENSE;
    const lead = leadOn(print.kind);
    const status = (s, d) => (d.held ? (print.records.get(s.id) || new Map()).get(d.date) : '');
    const newMonth = (d, i) => i > 0 && cols[i - 1].month !== d.month;
    const table = el('table', `att-print__table att-print__book${dense ? ' att-print__book--dense' : ''}`);

    const top = el('tr');
    const sub = el('tr');
    const tall = (className, text) => {
      const th = el('th', className, text);
      th.rowSpan = 2;
      th.scope = 'col';
      top.appendChild(th);
    };
    if (lead) tall('att-print__grade', leadHead());
    tall('att-print__name', '이름');
    [...new Set(cols.map((d) => d.month))].forEach((m, i) => {
      const n = cols.filter((d) => d.month === m).length;
      const th = el('th', i ? 'is-month' : '', dense && n === 1 ? String(m) : `${m}월`);
      th.colSpan = n;
      th.scope = 'colgroup';
      top.appendChild(th);
    });
    tall('att-print__total is-month', '출석');
    cols.forEach((d, i) => {
      const th = el('th', newMonth(d, i) ? 'is-month' : '', d.no ? `${d.no}${dense ? '' : '주'}` : '');
      th.scope = 'col';
      th.appendChild(el('small', '', `${d.day}${dense ? '' : '일'}`));
      sub.appendChild(th);
    });
    const thead = el('thead');
    thead.append(top, sub);

    const tbody = el('tbody');
    rows.forEach((s, r) => {
      const tr = el('tr', lead && r > 0 && leadKey(rows[r - 1]) !== leadKey(s) ? 'is-grade' : '');
      if (lead) tr.appendChild(el('td', '', leadText(s)));
      const name = el('th', 'att-print__name', s.name);
      name.scope = 'row';
      tr.appendChild(name);
      let sum = 0;
      cols.forEach((d, i) => {
        const v = status(s, d);
        if (v === 'present') sum += 1;
        tr.appendChild(el('td', newMonth(d, i) ? 'is-month' : '', { present: 'O', absent: '/' }[v] || ''));
      });
      tr.appendChild(el('td', 'att-print__strong is-month', String(sum)));
      tbody.appendChild(tr);
    });
    table.append(thead, tbody);

    if (all) {
      const tr = el('tr');
      const th = el('th', '', '출석 인원');
      th.scope = 'row';
      th.colSpan = lead ? 2 : 1;
      tr.appendChild(th);
      cols.forEach((d, i) => {
        const n = all.filter((s) => status(s, d) === 'present').length;
        tr.appendChild(el('td', newMonth(d, i) ? 'is-month' : '', d.held ? String(n) : ''));
      });
      tr.appendChild(el('td', 'is-month'));
      const tfoot = el('tfoot');
      tfoot.appendChild(tr);
      table.appendChild(tfoot);
    }
    return table;
  }

  // 인쇄용 막대. 배경색이 아니라 그림이라 "배경 그래픽"을 꺼도 인쇄됨
  function printBar(percent) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'att-print__bar');
    svg.setAttribute('viewBox', '0 0 100 4');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('width', String(Math.max(0, Math.min(100, percent))));
    rect.setAttribute('height', '4');
    svg.appendChild(rect);
    return svg;
  }

  // 개근: 화면의 개근 명단과 같은 기준 (출석 1회 이상, 결석 0회)
  function printPerfect(students) {
    return students.filter((s) => (Number(s.present) || 0) > 0 && (Number(s.absent) || 0) === 0);
  }

  function perfectPages(students, sessions, info) {
    const all = printPerfect(students);
    const pages = [];
    for (let i = 0; i < Math.max(all.length, 1); i += PERFECT_ROWS) {
      const list = all.slice(i, i + PERFECT_ROWS);
      const { sheet, body } = printSheet(printTitle('perfect'), info, false);
      const lead = el('p', 'att-print__lead', `예배 ${sessions.length}회에 빠지지 않은 ${word(print.kind)} `);
      lead.appendChild(el('strong', '', `${all.length}명`));
      body.appendChild(lead);
      const cols = el('div', 'att-print__cols');
      const per = list.length > PERFECT_COLS ? Math.ceil(list.length / 2) : list.length;
      for (let c = 0; c < list.length; c += per) {
        const { table, tbody } = printTable('att-print__perfect', [...(leadOn(print.kind) ? [leadHead()] : []), '이름', '출석']);
        list.slice(c, c + per).forEach((s) => {
          const tr = el('tr');
          if (leadOn(print.kind)) tr.appendChild(el('td', '', leadText(s)));
          tr.append(el('td', 'att-print__strong', s.name), el('td', '', `${Number(s.present) || 0}회`));
          tbody.appendChild(tr);
        });
        cols.appendChild(table);
      }
      body.appendChild(cols);
      pages.push(sheet);
    }
    return pages;
  }

  // 보고서: 묶음을 차례로 넣고 한 장을 넘으면 다음 장으로 옮김 (미리보기 안에서 높이를 잼)
  function drawReport(students, sessions, data, info) {
    const pages = print.pages;
    pages.replaceChildren();
    let page = null;
    const add = (block) => {
      if (!page) {
        page = printSheet(printTitle(print.format), info, false);
        pages.appendChild(page.sheet);
      }
      page.body.appendChild(block);
      if (page.body.scrollHeight > page.body.clientHeight + 1 && page.body.children.length > 1) {
        page = null;
        add(block);
      }
    };
    const num = (x) => Number(x) || 0;
    const percent = (p, a) => (p + a ? Math.round((100 * p) / (p + a)) : null);
    const rateText = (r) => (r === null ? '-' : `${r}%`);
    const perfect = printPerfect(students);

    const nums = el('dl', 'att-print__nums');
    const rate = data.average_rate;
    [
      ['예배 횟수', `${sessions.length}회`],
      ['평균 출석 인원', `${oneDecimal(sessions.reduce((n, x) => n + num(x.present), 0) / sessions.length)}명`],
      ['평균 출석률', rateText(rate === null || rate === undefined ? null : Number(rate))],
      ['개근', `${perfect.length}명`],
    ].forEach(([label, value]) => {
      const box = el('div');
      box.append(el('dt', '', label), el('dd', '', value));
      nums.appendChild(box);
    });
    add(nums);

    // 예배가 많으면 월별 평균
    const monthly = sessions.length > REPORT_DAYS;
    let lines = sessions.map((x) => ({
      label: `${Number(x.date.slice(5, 7))}월 ${Number(x.date.slice(8, 10))}일`, p: num(x.present), a: num(x.absent),
    }));
    if (monthly) {
      const map = new Map();
      sessions.forEach((x) => {
        const m = map.get(x.date.slice(0, 7)) || { n: 0, p: 0, a: 0 };
        map.set(x.date.slice(0, 7), { n: m.n + 1, p: m.p + num(x.present), a: m.a + num(x.absent) });
      });
      const oneYear = new Set(sessions.map((x) => x.date.slice(0, 4))).size === 1;
      lines = [...map].map(([ym, m]) => ({
        label: `${oneYear ? '' : `${ym.slice(0, 4)}년 `}${Number(ym.slice(5))}월 (${m.n}회)`, p: m.p / m.n, a: m.a / m.n,
      }));
    }
    for (let i = 0; i < lines.length; i += REPORT_ROWS) {
      const { table, tbody } = printTable('att-print__days', [monthly ? '월별 평균' : '날짜', '출석', '결석', '출석률', '그래프']);
      lines.slice(i, i + REPORT_ROWS).forEach((x) => {
        const tr = el('tr');
        const r = percent(x.p, x.a);
        const text = (n) => (monthly ? oneDecimal(n) : String(n));
        const bar = el('td');
        bar.appendChild(printBar(r || 0));
        tr.append(el('td', '', x.label), el('td', 'att-print__strong', text(x.p)), el('td', '', text(x.a)), el('td', '', rateText(r)), bar);
        tbody.appendChild(tr);
      });
      add(table);
    }

    // 학년별 출석률 (학년을 하나만 골랐으면 뺌)
    const grades = !onlyMine() && leadOn(print.kind) ? groups.filter((g) => students.some((s) => s.group_id === g.id)) : [];
    if (grades.length > 1) {
      const box = el('section', 'att-print__part');
      const { table, tbody } = printTable('', grades.map((g) => g.name));
      const tr = el('tr');
      grades.forEach((g) => {
        const list = students.filter((s) => s.group_id === g.id);
        const sum = (k) => list.reduce((n, s) => n + num(s[k]), 0);
        tr.appendChild(el('td', 'att-print__strong', rateText(percent(sum('present'), sum('absent')))));
      });
      tbody.appendChild(tr);
      box.append(el('h4', 'att-print__sub', '학년별 출석률'), table);
      add(box);
    }

    const box = el('section', 'att-print__part');
    box.appendChild(el('h4', 'att-print__sub', `개근 ${word(print.kind)} ${perfect.length}명`));
    if (perfect.length) {
      const names = el('ul', 'att-print__names');
      perfect.forEach((s) => {
        const li = el('li', '', s.name);
        const g = leadOn(print.kind) ? leadText(s) : '';
        if (g) li.append(' ', el('small', '', g));
        names.appendChild(li);
      });
      box.appendChild(names);
    }
    add(box);
  }

  function removePrintCopy() {
    document.querySelectorAll('body > .att-print').forEach((n) => n.remove());
  }

  // PDF 로 저장할 때 파일 이름이 되도록 인쇄하는 동안만 문서 제목을 바꿈
  function printPages() {
    removePrintCopy();
    const copy = print.pages.cloneNode(true);
    copy.removeAttribute('id');
    copy.setAttribute('aria-hidden', 'true');
    document.body.appendChild(copy);
    const before = document.title;
    window.addEventListener('afterprint', () => { document.title = before; }, { once: true });
    document.title = print.title;
    window.print();
  }

  // ---------------------------------------------------------
  // 학년 (그룹, 2차 기능 feature_groups). 관리자 화면에서만 보임
  // - 꺼져 있으면 학년 고르기·이름 앞 학년·등록/수정의 학년 칸·학년 올리기를 문서에 만들지 않음
  //   (켜고 끌 때 새로고침 없이 넣거나 뺌. 응답에 값이 없으면 꺼진 것으로 봄)
  // - 학년 목록은 att_admin_groups() 를 sort_order 순으로. SQL 이 중1~고3 6개를 만들어 두고 화면에서 바꾸지 않음
  // ---------------------------------------------------------
  const GRADE_ORDER = ['중1', '중2', '중3', '고1', '고2', '고3']; // 학년 올리기 순서 (SQL 과 같음)
  let groups = [];            // att_admin_groups 응답 (sort_order 순)
  let groupsActive = false;   // 학년 화면을 쓰는 중인지 (스위치 켜짐)
  let groupsSeq = 0;
  let studentsGrade = 'all';  // 'all' | 'none' | group id
  let todayGrade = 'all';     // 'all' | 'none' | group id
  let statsGrade = 'all';     // 'all' | group id (서버 p_group 은 학년 하나만 받음)

  function groupsOn() {
    return !onlyMine() && !!(settings && settings.feature_groups === true);
  }

  function groupName(id) {
    if (!groupsActive || !id) return '';
    const g = groups.find((x) => x.id === id);
    return g ? String(g.name) : '';
  }

  function matchGrade(s, value) {
    if (value === 'all') return true;
    if (value === 'none') return !s.group_id;
    return s.group_id === value;
  }

  function gradeLabel(value) {
    if (value === 'none') return '학년 없음';
    return groupName(value) || '전체';
  }

  // 이름 앞 칸 (공통 __lead): 전체를 볼 때는 학년(기능이 켜졌을 때), 맡은 반만 볼 때는 반(두 반 이상일 때)
  // 넓은 화면(표)은 __lead 칸, 좁은 화면(목록)은 이름 칸 안 __lead-inline 이 보임 (공통 규칙)
  // k 가 't'(선생님 명단)면 없음
  function leadOn(k) {
    if (k === 't') return false;
    return onlyMine() ? me.classes.length > 1 : groupsActive && groups.length > 0;
  }

  function leadHead() {
    return onlyMine() ? '반' : '학년';
  }

  function leadKey(s) {
    return onlyMine() ? s.class_id : s.group_id;
  }

  // 반은 이름 앞에서 "반" 글자를 뺌 ("중2 김믿음", 사용자 결정 2026-12-27)
  function leadText(s) {
    if (!onlyMine()) return groupName(s.group_id);
    const c = me.classes.find((x) => x.id === s.class_id);
    return c ? c.name.replace(/반(?=·|$)/g, '') : '';
  }

  function leadCols(k) {
    return leadOn(k) ? 1 : 0;
  }

  function syncLeadHead(tbody, k) {
    const table = tbody && tbody.closest('table');
    const row = table && table.tHead && table.tHead.rows[0];
    if (!row) return;
    const th = row.querySelector('.att-table__lead');
    if (th) th.remove();
    if (!leadOn(k)) return;
    const head = el('th', 'att-table__lead', leadHead());
    head.scope = 'col';
    row.prepend(head);
  }

  function leadCells(s, k) {
    return leadOn(k) ? [el('td', 'att-table__lead', leadText(s))] : [];
  }

  // 명단 이름 칸: 학년(반)이 있으면 이름 앞에 글자 (좁은 화면에서만 보임, "중2 홍길동")
  function nameCell(s, k) {
    const th = el('th', 'att-table__name');
    th.scope = 'row';
    const g = leadOn(k) ? leadText(s) : '';
    if (g) th.appendChild(el('span', 'att-table__lead-inline', g));
    th.appendChild(document.createTextNode(s.name));
    return th;
  }

  // 학년 거르기 항목: 전체 + 학년 (거르기에는 "학년 없음"을 넣지 않음)
  function filterItems() {
    return [{ value: 'all', label: '전체' }, ...groups.map((g) => ({ value: g.id, label: String(g.name) }))];
  }

  // 학년 입력 항목: 학년 없음('') + 학년
  function gradeItems() {
    return [{ value: '', label: '학년 없음' }, ...groups.map((g) => ({ value: g.id, label: String(g.name) }))];
  }

  // 두 반 이상 맡은 선생님의 반 고르기 (이름 줄 오른쪽)
  const whoSelect = customSelect({ label: '반', value: 'all', size: 'sm', inline: true, onChange: (v) => pickTeacherClass(v) });
  const studentsFilter = customSelect({ label: '학년', value: 'all', size: 'sm', inline: true, onChange: (v) => pickStudentsGrade(v) });
  // 휴대폰은 이름 검색칸이 너무 좁아져(390에서 약 97px) 두 칸 모두 라벨 위로 (공통 예외 --stack-sm, 묶음 단위)
  studentsFilter.field.classList.add('att-admin__grade-filter', 'att-field--stack-sm');
  const studentsTool = el('div', 'att-admin__tool');
  studentsTool.appendChild(studentsFilter.field);
  const todayFilter = customSelect({ label: '학년', value: 'all', size: 'sm', inline: true, onChange: (v) => pickTodayGrade(v) });
  todayFilter.field.classList.add('att-admin__grade-filter');
  const todayTools = el('div', 'att-admin__head-tools att-admin__head-tools--auto');
  todayTools.appendChild(todayFilter.field);
  // 출석 통계 학년: 기간 카드 안 기간 버튼 줄 옆 (고르면 아래 통계가 모두 그 학년 기준)
  const statsFilter = customSelect({ label: '학년', value: 'all', size: 'sm', inline: true, onChange: (v) => pickStatsGrade(v) });
  statsFilter.field.classList.add('att-admin__grade-filter');

  // 학생 등록·수정 학년 칸. 켜지면 이름 칸과 한 줄(.att-field-row: 태블릿 이상 2열, 휴대폰 위아래)
  const addGrade = customSelect({
    label: '학년', value: '', onToggle: (open) => dialogAdd.classList.toggle('att-admin__menu-open', open),
  });
  const addRow = el('div', 'att-field-row');
  // 목록이 열린 동안만 창의 overflow 를 풀어 목록이 창 밖까지 보이게 함 (창 안 스크롤로 잘리지 않게)
  const editGrade = customSelect({
    label: '학년', value: '', onToggle: (open) => dialogEdit.classList.toggle('att-admin__menu-open', open),
  });
  const editRow = el('div', 'att-field-row');

  function pairWithName(row, nameInput, gradeField) {
    if (row.isConnected && row.contains(gradeField)) return;
    const nameField = nameInput.closest('.att-field');
    nameField.before(row);
    row.append(nameField, gradeField);
  }

  function unpairName(row, nameInput, gradeField) {
    if (row.isConnected) {
      row.before(nameInput.closest('.att-field'));
      row.remove();
    }
    gradeField.remove();
  }

  // 학년 올리기 카드·확인창 (template 을 한 번 복사해 둠)
  const tplPromote = $('tpl-promote');
  const promoteFrag = tplPromote.content.cloneNode(true);
  const promoteCard = promoteFrag.querySelector('section');
  const promoteDialog = promoteFrag.getElementById('dialog-promote');
  const pq = (id) => promoteCard.querySelector(`#${id}`) || promoteDialog.querySelector(`#${id}`);
  const promoteBtn = pq('btn-promote');
  const promoteOk = pq('btn-promote-ok');
  const promoteError = pq('promote-error');
  wireDialog(promoteDialog);

  function panelMsg() {
    const tab = currentTab();
    if (tab === 'students') return studentsMsg;
    if (tab === 'settings') return settingsMsg;
    if (tab === 'classes' && cls) return cls.msg;
    if (tab === 'stats' && stats) return stats.msg;
    return todayMsg;
  }

  async function loadGroups() {
    const mine = ++groupsSeq;
    const res = await call('att_admin_groups');
    if (mine !== groupsSeq || !groupsActive) return;
    if (!res.ok) {
      if (!res.auth) setMsg(panelMsg(), res.message, true);
      return;
    }
    groups = (Array.isArray(res.data) ? res.data : []).slice()
      .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
    const exists = (v) => v === 'all' || groups.some((g) => g.id === v);
    if (!exists(studentsGrade)) studentsGrade = 'all';
    if (!exists(todayGrade)) todayGrade = 'all';
    const statsLost = statsGrade !== 'all' && !groups.some((g) => g.id === statsGrade);
    if (statsLost) statsGrade = 'all';
    renderGroupUi();
    if (statsLost && stats && statsData) loadStats();
  }

  function syncGroups() {
    const on = groupsOn();
    if (on === groupsActive) return;
    groupsActive = on;
    groupsSeq += 1;
    groups = [];
    if (on) {
      loadGroups();
      return;
    }
    const reloadStats = statsGrade !== 'all';
    studentsGrade = 'all';
    todayGrade = 'all';
    statsGrade = 'all';
    renderGroupUi();
    if (reloadStats && stats && statsData) loadStats();
  }

  function pickStudentsGrade(v) {
    studentsGrade = v;
    renderStudents();
  }

  function pickTodayGrade(v) {
    todayGrade = v;
    if (today) renderToday(today);
  }

  function pickStatsGrade(v) {
    statsGrade = v;
    loadStats();
  }

  // 출석 통계 학년 셀렉트: 기간 카드 안 (통계와 학년이 둘 다 켜졌을 때만)
  function placeStatsGrade() {
    if (!stats) return;
    const on = groupsActive && groups.length > 0 && statsKind === 's';
    if (on && !statsFilter.field.isConnected) stats.conditions.appendChild(statsFilter.field);
    if (!on) statsFilter.field.remove();
  }

  // 학년 화면을 넣거나 빼고 명단을 다시 그림
  function renderGroupUi() {
    const on = groupsActive && groups.length > 0;
    if (on) {
      studentsFilter.setOptions(filterItems(), studentsGrade);
      todayFilter.setOptions(filterItems(), todayGrade);
      statsFilter.setOptions(filterItems(), statsGrade);
      addGrade.setOptions(gradeItems(), addGrade.value);
      editGrade.setOptions(gradeItems(), editGrade.value);
      if (!studentsTool.isConnected) search.closest('.att-field').before(studentsTool);
      if (!todayTools.isConnected) $('today-list-title').after(todayTools);
      pairWithName(addRow, addName, addGrade.field);
      pairWithName(editRow, editName, editGrade.field);
      if (!isTeacher() && !document.contains(promoteCard)) {
        tplPromote.before(promoteCard);
        document.body.appendChild(promoteDialog);
      }
    } else {
      if (promoteDialog.open) promoteDialog.close();
      [studentsFilter, todayFilter, statsFilter, addGrade, editGrade].forEach((c) => c.close());
      unpairName(addRow, addName, addGrade.field);
      unpairName(editRow, editName, editGrade.field);
      addGrade.value = '';
      [studentsTool, todayTools, promoteCard, promoteDialog].forEach((n) => n.remove());
      $('today-count').textContent = '';
    }
    placeStatsGrade();
    renderStudents();
    if (today) renderToday(today);
    if (stats) renderStatsStudents(); // 데이터가 없어도 머리 칸·학년순 버튼은 맞춤
  }

  // 학년 올리기: 최신 명단을 받아 지워질 고3과 학년별 인원을 보여 준 뒤 실행
  function promoteRow(rows, head, text, badge) {
    const tr = el('tr');
    const th = el('th', 'att-table__name', head);
    th.scope = 'row';
    const td = el('td');
    if (badge) td.appendChild(el('span', 'att-badge', badge));
    else if (text) td.textContent = text; // 인원은 이름과 같은 줄 (보조 줄로 내리지 않음)
    tr.append(th, td);
    rows.appendChild(tr);
  }

  promoteBtn.addEventListener('click', () => {
    if (isBusy(promoteBtn)) return;
    withBusy(promoteBtn, '명단을 확인하고 있어요', async () => {
      const res = await call('att_admin_students');
      if (!res.ok) {
        if (!res.auth) setMsg(studentsMsg, res.message, true);
        return;
      }
      students = Array.isArray(res.data) ? res.data : [];
      renderStudents();

      const byName = new Map(groups.map((g) => [String(g.name), g.id]));
      const ids = GRADE_ORDER.map((n) => byName.get(n));
      const ready = ids.every(Boolean);
      setError(promoteError, ready ? '' : '학년(중1~고3)이 모두 있어야 학년을 올릴 수 있어요.', []);
      promoteOk.disabled = !ready;

      const byKo = (a, b) => String(a.name).localeCompare(String(b.name), 'ko');
      const leaving = ready ? students.filter((s) => s.group_id === ids[5]).sort(byKo) : [];
      pq('promote-delete-title').textContent = `지워질 고3 학생 ${leaving.length}명`;
      const delRows = pq('promote-delete-rows');
      delRows.replaceChildren();
      if (leaving.length === 0) {
        const tr = el('tr');
        const td = el('td', 'att-table__empty', '지울 고3 학생이 없어요.');
        td.colSpan = 2;
        tr.appendChild(td);
        delRows.appendChild(tr);
      }
      leaving.forEach((s) => promoteRow(delRows, s.name, '', s.is_active === false ? '쉬는 중' : ''));

      const moveRows = pq('promote-move-rows');
      moveRows.replaceChildren();
      let moving = 0;
      for (let i = 4; i >= 0; i -= 1) {
        const n = ready ? students.filter((s) => s.group_id === ids[i]).length : 0;
        moving += n;
        promoteRow(moveRows, `${GRADE_ORDER[i]} → ${GRADE_ORDER[i + 1]}`, `${n}명`);
      }
      pq('promote-move-title').textContent = `학년이 올라가는 학생 ${moving}명`;
      const noGrade = students.filter((s) => !s.group_id).length;
      const hasClass = students.some((s) => s.class_id);
      pq('promote-none').textContent = `${noGrade
        ? `학년이 없는 학생 ${noGrade}명은 그대로예요.`
        : '학년이 없는 학생은 그대로예요.'}${hasClass ? ' 반 배정은 비워지니 반 관리에서 다시 배정해 주세요.' : ''}`;
      openDialog(promoteDialog, promoteBtn);
    });
  });

  promoteOk.addEventListener('click', () => {
    if (isBusy(promoteOk)) return;
    withBusy(promoteOk, '올리고 있어요', async () => {
      const hadClass = students.some((s) => s.class_id);
      const res = await call('att_admin_promote_grades');
      if (!res.ok) {
        if (res.auth) return;
        const lost = res.message === NETWORK_TEXT;
        setError(promoteError, lost
          ? '연결이 끊겨 결과를 확인하지 못했어요. 이 창을 닫고 새로고침한 뒤, 학년이 올라갔는지 먼저 확인해 주세요.' : res.message, []);
        if (lost) promoteOk.disabled = true; // 서버에서는 끝났을 수 있어 바로 다시 누르지 못하게
        promoteDialog.scrollTop = 0;
        return;
      }
      const d = res.data && typeof res.data === 'object' ? res.data : {};
      promoteDialog.close();
      // 버튼이 화면 맨 아래라 위쪽 알림은 안 보임. 두 번 누르지 않게 창으로 알림
      confirmDialog({
        title: '학년을 올렸어요',
        desc: `고3 ${Number(d.deleted) || 0}명을 지우고 ${Number(d.moved) || 0}명의 학년을 올렸어요.\n다시 누르지 마세요.${
          hadClass ? '\n이제 반 관리에서 학생을 다시 배정해 주세요.' : ''}`,
        ok: '확인',
        notice: true,
        opener: promoteBtn,
      });
      await loadStudents();
      loadGroups();
    });
  });

  // ---------------------------------------------------------
  // 반 관리 (최고관리자만)
  // - 기능(feature_classes)이 꺼져 있어도 미리 등록할 수 있게 탭은 늘 보임. 꺼져 있으면 안내 한 줄
  // - 반은 학년과 별개. 학생이 있는 반은 지울 수 없고, 지워도 출석 기록은 학생에게 남음
  // - 임시 비밀번호는 창이 열려 있는 동안만 화면에 있고 저장하지 않음
  // ---------------------------------------------------------
  let cls = null;          // 복사한 요소 묶음 (처음 한 번)
  let classes = [];        // att_admin_classes 응답
  let teachers = [];       // att_admin_teachers 응답
  let classesSeq = 0;
  let editingClass = null; // 수정하는 반 (null 이면 새로 만들기)
  let editingTeacher = null;
  let assigning = null;    // 학생을 배정하는 반
  let picked = new Set();  // 배정 창에서 체크한 학생 id
  let assignGrade = 'all';

  // 최고관리자이고 서버에 반 기능이 있으면 탭을 보임
  function classesAllowed() {
    return !!settings && !!me && !isTeacher() && 'feature_classes' in settings;
  }

  function classesOn() {
    return !!settings && settings.feature_classes === true;
  }

  function classesReady() {
    return !!cls && cls.panel.isConnected;
  }

  function className(id) {
    const c = classes.find((x) => x.id === id);
    return c ? c.name : '';
  }

  function buildClasses() {
    const frag = $('tpl-classes').content.cloneNode(true);
    const q = (id) => frag.getElementById(id);
    const c = {
      tab: el('li'),
      panel: q('panel-classes'),
      msg: q('classes-msg'),
      guide: q('classes-guide'),
      classCount: q('class-count'),
      classRows: q('class-rows'),
      teacherCount: q('teacher-count'),
      teacherRows: q('teacher-rows'),
      assign: q('dialog-assign'),
      assignTitle: q('assign-title'),
      assignError: q('assign-error'),
      assignBar: q('assign-bar'),
      assignAll: q('assign-all'),
      assignAllBox: q('assign-all-box'),
      assignList: q('assign-list'),
      assignSum: q('assign-sum'),
      assignOk: q('btn-assign'),
      grade: customSelect({ label: '학년', value: 'all', size: 'sm', inline: true, onChange: (v) => { assignGrade = v; renderAssign(); } }),
      classDialog: q('dialog-class'),
      classTitle: q('class-title'),
      classError: q('class-error'),
      className: q('class-name'),
      classMore: q('class-more'),
      classOk: q('btn-class'),
      classDelete: q('btn-class-delete'),
      teacherDialog: q('dialog-teacher'),
      teacherTitle: q('teacher-title'),
      teacherError: q('teacher-error'),
      teacherName: q('teacher-name'),
      teacherCaption: q('teacher-name-caption'),
      roles: [...frag.querySelectorAll('[name="teacher-role"]')],
      teacherSet: q('teacher-class-set'),
      teacherClasses: q('teacher-classes'),
      teacherClassCaption: q('teacher-class-caption'),
      teacherTakesSet: q('teacher-takes-set'),
      teacherTakes: q('teacher-takes'),
      teacherMore: q('teacher-more'),
      teacherOk: q('btn-teacher'),
      teacherPin: q('btn-teacher-pin'),
      teacherRelease: q('btn-teacher-release'),
      teacherDelete: q('btn-teacher-delete'),
      temp: q('dialog-temp'),
      tempTitle: q('temp-title'),
      tempPin: q('temp-pin'),
      tempMsg: q('temp-msg'),
      tempCopy: q('btn-temp-copy'),
    };
    c.dialogs = [c.assign, c.classDialog, c.teacherDialog, c.temp];
    c.dialogs.forEach(wireDialog);

    const link = el('a', 'att-tabs__item', '반 관리');
    link.href = '#classes';
    link.dataset.tab = 'classes';
    c.tab.appendChild(link);

    q('btn-class-add').addEventListener('click', (e) => openClass(e.currentTarget, null));
    q('btn-teacher-add').addEventListener('click', (e) => openTeacher(e.currentTarget, null));
    c.classDialog.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); saveClass(); });
    c.classDelete.addEventListener('click', () => deleteClass());
    c.teacherDialog.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); saveTeacher(); });
    c.roles.forEach((r) => r.addEventListener('change', syncTeacherRole));
    c.teacherPin.addEventListener('click', () => resetTeacherPin());
    c.teacherRelease.addEventListener('click', () => releaseTeacher());
    c.teacherDelete.addEventListener('click', () => deleteTeacher());
    c.assignAll.addEventListener('change', () => {
      freeStudents().forEach((s) => (c.assignAll.checked ? picked.add(s.id) : picked.delete(s.id)));
      renderAssign();
    });
    c.assignOk.addEventListener('click', () => saveAssign());
    c.assign.addEventListener('close', () => {
      c.grade.close();
      assigning = null;
      c.assignList.replaceChildren();
    });
    c.temp.addEventListener('close', () => {
      c.tempPin.textContent = '';
      c.tempMsg.textContent = '';
    });
    c.tempCopy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(c.tempPin.textContent);
        c.tempMsg.textContent = '복사했어요.';
      } catch (e) {
        c.tempMsg.textContent = '복사하지 못했어요. 직접 적어 주세요.';
      }
    });
    return c;
  }

  // 권한·설정에 맞춰 탭·패널·창을 넣거나 뺌
  function syncClasses() {
    const on = classesAllowed();
    if (on && !cls) cls = buildClasses();
    if (!cls) return;
    if (on && !classesReady()) {
      $('tabs').querySelector('[data-tab="settings"]').closest('li').before(cls.tab);
      $('tabs').classList.add('att-tabs--dense');
      $('panel-settings').before(cls.panel);
      document.body.append(...cls.dialogs);
      cls.panel.hidden = currentTab() !== 'classes';
    } else if (!on && classesReady()) {
      classesSeq += 1;
      classes = [];
      teachers = [];
      cls.dialogs.forEach((d) => { if (d.open) d.close(); d.remove(); });
      cls.tab.remove();
      cls.panel.remove();
      $('tabs').classList.remove('att-tabs--dense');
      [cls.classRows, cls.teacherRows].forEach((n) => n.replaceChildren());
      setMsg(cls.msg, '');
      cls.guide.textContent = '';
    }
  }

  async function loadClasses() {
    const mine = ++classesSeq;
    const [c, t, s] = await Promise.all([call('att_admin_classes'), call('att_admin_teachers'), call('att_admin_students')]);
    if (mine !== classesSeq || !classesReady()) return;
    const failed = [c, t, s].find((r) => !r.ok);
    if (failed) {
      if (!failed.auth) setMsg(cls.msg, failed.message, true);
      return;
    }
    classes = Array.isArray(c.data) ? c.data : [];
    teachers = Array.isArray(t.data) ? t.data : [];
    students = Array.isArray(s.data) ? s.data : [];
    renderClasses();
  }

  function smallButton(text, name, onClick) {
    const btn = button(text, 'secondary', onClick);
    btn.classList.add('att-btn--sm');
    btn.setAttribute('aria-label', `${name} ${text}`);
    return btn;
  }

  function noteCell(text) {
    const td = el('td');
    td.appendChild(el('span', 'att-table__meta att-table__meta--lg', text));
    return td;
  }

  function renderClasses() {
    const none = students.filter((s) => s.is_active && !s.class_id).length;
    let guide = '';
    if (classes.length && none) guide = `아직 반이 없는 학생이 ${none}명 있어요. "학생 배정"을 눌러 넣어 주세요.`;
    else if (!classesOn()) guide = '준비를 마치면 출석 설정에서 "반 선생님"을 켜 주세요. 켜기 전에는 선생님이 사용할 수 없어요.';
    cls.guide.textContent = guide;

    cls.classCount.textContent = `${classes.length}개`;
    cls.classRows.replaceChildren();
    if (!classes.length) emptyRow(cls.classRows, '아직 반이 없어요. "반 만들기"를 눌러 주세요.', 4);
    classes.forEach((c) => {
      const tr = el('tr');
      const th = el('th', 'att-table__name', c.name);
      th.scope = 'row';
      const act = el('td', 'att-table__actions');
      act.append(
        smallButton('학생 배정', c.name, (b) => openAssign(b, c)),
        smallButton('수정', c.name, (b) => openClass(b, c)),
      );
      const names = Array.isArray(c.teachers) ? c.teachers : [];
      tr.append(th, el('td', '', `${Number(c.members) || 0}명`), noteCell(names.length ? `${names.join(', ')} 선생님` : '선생님 없음'), act);
      cls.classRows.appendChild(tr);
    });

    cls.teacherCount.textContent = `${teachers.filter((t) => t.is_active).length}명`;
    cls.teacherRows.replaceChildren();
    if (!teachers.length) emptyRow(cls.teacherRows, '아직 선생님이 없어요. "선생님 등록"을 눌러 주세요.', 4);
    teachers.forEach((t) => {
      const tr = el('tr');
      const th = el('th', 'att-table__name', t.name);
      th.scope = 'row';
      const state = el('td');
      const badges = el('span', 'att-admin__badges');
      if (!t.is_active) badges.appendChild(el('span', 'att-badge', '배정 해제'));
      else if (t.role === 'admin') badges.appendChild(el('span', 'att-badge att-badge--info', '최고관리자'));
      else badges.appendChild(el('span', 'att-badge', t.role === 'exec' ? '임원 선생님' : '반 선생님'));
      state.appendChild(badges);
      let note = '기록만 남아 있어요.';
      if (t.is_active) {
        const mine = classes.filter((c) => (t.class_ids || []).includes(c.id)).map((c) => c.name).join(', ');
        note = t.role === 'admin' ? '모든 반' : (mine || (t.role === 'exec' ? '담임 없음' : '맡은 반 없음'));
        if (t.role === 'exec' && t.takes_attendance === false) note += ' · 출석 안 함';
        if (t.must_change_pin) note += ' · 비밀번호 변경 전';
      }
      const act = el('td', 'att-table__actions');
      act.appendChild(smallButton(t.is_active ? '수정' : '다시 배정', t.name, (b) => openTeacher(b, t)));
      tr.append(th, state, noteCell(note), act);
      cls.teacherRows.appendChild(tr);
    });
  }

  // 저장한 뒤: 창을 닫고 알림을 보인 다음 목록을 다시 받음
  async function classesSaved(dialog, text) {
    dialog.close();
    setMsg(cls.msg, text);
    cls.msg.scrollIntoView({ block: 'nearest' });
    await loadClasses();
  }

  // --- 반 만들기·수정·삭제 ---
  function openClass(btn, c) {
    editingClass = c;
    cls.classTitle.textContent = c ? '반 수정' : '반 만들기';
    cls.className.value = c ? c.name : '';
    cls.classMore.hidden = !c;
    setError(cls.classError, '', [cls.className]);
    openDialog(cls.classDialog, btn);
  }

  function saveClass() {
    if (isBusy(cls.classOk)) return;
    const c = editingClass;
    const name = cls.className.value.trim();
    setError(cls.classError, name ? '' : '반 이름을 입력해 주세요.', [cls.className]);
    if (!name) {
      cls.className.focus();
      return;
    }
    withBusy(cls.classOk, '저장하고 있어요', async () => {
      const res = await call('att_admin_save_class', { p_id: c ? c.id : null, p_name: name });
      if (!res.ok) {
        if (!res.auth) setError(cls.classError, res.message, [cls.className]);
        return;
      }
      await classesSaved(cls.classDialog, c ? `반 이름을 저장했어요. (${name})` : `반을 만들었어요. (${name})`);
    });
  }

  async function deleteClass() {
    const c = editingClass;
    if (!c || isBusy(cls.classDelete)) return;
    if (Number(c.members) > 0) {
      setError(cls.classError, `학생 ${c.members}명이 있어요. 학생을 다른 반으로 옮긴 뒤 삭제해 주세요.`, []);
      return;
    }
    const ok = await confirmDialog({
      title: '반을 삭제할까요?',
      desc: `반 이름: ${c.name}. 학생의 출석 기록은 그대로 남아요.`,
      ok: '삭제하기',
      danger: true,
      opener: cls.classDelete,
    });
    if (!ok) return;
    await withBusy(cls.classDelete, '', async () => {
      const res = await call('att_admin_delete_class', { p_id: c.id });
      if (!res.ok) {
        if (!res.auth) setError(cls.classError, res.message, []);
        return;
      }
      await classesSaved(cls.classDialog, `반을 삭제했어요. (${c.name})`);
    });
  }

  // --- 학생 배정 ---
  // 순서: 지금 이 반, 반 없음, 다른 반
  function assignStudents() {
    const order = (s) => (s.class_id === assigning.id ? 0 : (s.class_id ? 2 : 1));
    return students
      .filter((s) => assignGrade === 'all' || s.group_id === assignGrade)
      .sort((a, b) => order(a) - order(b) || String(a.name).localeCompare(String(b.name), 'ko'));
  }

  function freeStudents() {
    return assignStudents().filter((s) => !s.class_id);
  }

  function openAssign(btn, c) {
    assigning = c;
    picked = new Set(students.filter((s) => s.class_id === c.id).map((s) => s.id));
    // 반 이름에 학년이 하나만 들어 있으면 그 학년을 먼저 보임 (중1-A반 → 중1)
    const inName = groupsActive ? groups.filter((g) => c.name.includes(g.name)) : [];
    assignGrade = inName.length === 1 ? inName[0].id : 'all';
    if (groupsActive && groups.length) {
      cls.grade.setOptions(filterItems(), assignGrade);
      cls.assignBar.prepend(cls.grade.field);
    } else {
      cls.grade.field.remove();
    }
    cls.assignTitle.textContent = `${c.name} 학생 배정`;
    setError(cls.assignError, '', []);
    renderAssign();
    openDialog(cls.assign, btn);
  }

  function assignNote(s) {
    const on = picked.has(s.id);
    if (s.class_id === assigning.id) return [on ? '지금 이 반' : '반에서 뺌', !on];
    const now = className(s.class_id) || '반 없음';
    return on && s.class_id ? [`${now}에서 옮김`, true] : [now, false];
  }

  function renderAssign() {
    cls.assignList.replaceChildren();
    const list = assignStudents();
    if (!list.length) cls.assignList.appendChild(el('li', 'att-table__empty', students.length ? '고른 학년의 학생이 없어요.' : '등록된 학생이 없어요.'));
    list.forEach((s) => {
      const li = el('li');
      const label = el('label', 'att-admin__pick');
      const box = el('input', 'att-checkbox__input');
      box.type = 'checkbox';
      box.checked = picked.has(s.id);
      const name = el('span', 'att-admin__pick-name');
      const g = groupName(s.group_id);
      if (g) name.appendChild(el('span', 'att-admin__pick-grade', g));
      name.append(s.name);
      if (!s.is_active) name.appendChild(el('span', 'att-badge att-admin__name-badge', '쉬는 중'));
      const note = el('span', 'att-admin__pick-note');
      const paint = () => {
        const [text, changed] = assignNote(s);
        note.textContent = text;
        note.classList.toggle('is-changed', changed);
      };
      paint();
      box.addEventListener('change', () => {
        if (box.checked) picked.add(s.id);
        else picked.delete(s.id);
        paint();
        syncAssign();
      });
      label.append(box, name, note);
      li.appendChild(label);
      cls.assignList.appendChild(li);
    });
    syncAssign();
  }

  function syncAssign() {
    cls.assignSum.textContent = `${picked.size}명 선택`;
    const free = freeStudents();
    const n = free.filter((s) => picked.has(s.id)).length;
    cls.assignAllBox.hidden = !free.length;
    cls.assignAll.checked = free.length > 0 && n === free.length;
    cls.assignAll.indeterminate = n > 0 && n < free.length;
  }

  function saveAssign() {
    const c = assigning;
    if (!c || isBusy(cls.assignOk)) return;
    const add = students.filter((s) => picked.has(s.id) && s.class_id !== c.id).map((s) => s.id);
    const remove = students.filter((s) => !picked.has(s.id) && s.class_id === c.id).map((s) => s.id);
    if (!add.length && !remove.length) {
      cls.assign.close();
      return;
    }
    const total = picked.size;
    withBusy(cls.assignOk, '저장하고 있어요', async () => {
      const res = await call('att_admin_assign_class', { p_class: c.id, p_add: add, p_remove: remove });
      if (!res.ok) {
        if (!res.auth) setError(cls.assignError, res.message, []);
        return;
      }
      await classesSaved(cls.assign, `${c.name} 학생을 저장했어요. 모두 ${total}명이에요.`);
    });
  }

  // --- 선생님 등록·수정 ---
  function teacherRole() {
    const r = cls.roles.find((x) => x.checked);
    return r ? r.value : 'teacher';
  }

  function syncTeacherRole() {
    const role = teacherRole();
    cls.teacherSet.hidden = role === 'admin';
    cls.teacherClassCaption.textContent = role === 'exec'
      ? '담임을 맡은 반만 골라 주세요. 없으면 비워 두세요.'
      : '맡은 반이 없으면 비워 두세요. 선생님 출석 명단에는 나와요.';
    cls.teacherTakesSet.hidden = role !== 'exec';
  }

  function openTeacher(btn, t) {
    editingTeacher = t;
    const back = !!t && !t.is_active; // 배정을 해제한 선생님
    cls.teacherTitle.textContent = t ? (back ? '선생님 다시 배정' : '선생님 정보 수정') : '선생님 등록';
    cls.teacherName.value = t ? t.name : '';
    cls.teacherCaption.textContent = t
      ? '이름을 바꾸면 출석할 때도 새 이름을 입력해야 해요.'
      : '이 이름으로 출석하고 로그인해요.';
    cls.roles.forEach((r) => {
      r.checked = r.value === (t ? t.role : 'teacher');
      if (r.value === 'admin') r.closest('label').hidden = !r.checked; // 최고관리자는 화면에서 새로 고를 수 없음
    });
    cls.teacherTakes.checked = !t || t.takes_attendance !== false;
    syncTeacherRole();
    cls.teacherClasses.replaceChildren();
    if (!classes.length) cls.teacherClasses.appendChild(el('p', 'att-field__caption', '아직 만든 반이 없어요.'));
    classes.forEach((c) => {
      const label = el('label', 'att-checkbox');
      const box = el('input', 'att-checkbox__input');
      box.type = 'checkbox';
      box.value = c.id;
      box.checked = !!t && (t.class_ids || []).includes(c.id);
      label.append(box, el('span', 'att-checkbox__label', c.name));
      cls.teacherClasses.appendChild(label);
    });
    cls.teacherMore.hidden = !t;
    cls.teacherPin.hidden = back;
    cls.teacherRelease.hidden = back;
    cls.teacherDelete.hidden = !back;
    setError(cls.teacherError, '', [cls.teacherName]);
    openDialog(cls.teacherDialog, btn);
  }

  function showTempPin(name, pin) {
    cls.tempTitle.textContent = `${name} 선생님 임시 비밀번호`;
    cls.tempPin.textContent = pin;
    cls.tempMsg.textContent = '';
    openDialog(cls.temp, $('btn-teacher-add'));
    typedDialogs.add(cls.temp); // 바깥을 잘못 눌러 닫히지 않게 (다시 볼 수 없음)
  }

  function saveTeacher() {
    if (isBusy(cls.teacherOk)) return;
    const t = editingTeacher;
    const name = cls.teacherName.value.trim();
    const role = teacherRole();
    setError(cls.teacherError, name ? '' : '이름을 입력해 주세요.', [cls.teacherName]);
    if (!name) {
      cls.teacherName.focus();
      return;
    }
    const ids = role === 'admin' ? [] : [...cls.teacherClasses.querySelectorAll('input:checked')].map((i) => i.value);
    withBusy(cls.teacherOk, '저장하고 있어요', async () => {
      const params = { p_id: t ? t.id : null, p_name: name, p_role: role, p_classes: ids };
      if (role === 'exec') params.p_takes = cls.teacherTakes.checked;
      const res = await call('att_admin_save_teacher', params);
      if (!res.ok) {
        if (!res.auth) setError(cls.teacherError, res.message, []);
        return;
      }
      const pin = res.data && res.data.temp_pin;
      await classesSaved(cls.teacherDialog, t ? `${name} 선생님 정보를 저장했어요.` : `${name} 선생님을 등록했어요.`);
      if (pin && signedIn) showTempPin(name, pin);
    });
  }

  // 수정 창 안 버튼 공통: 확인 → 호출 → 목록 다시 받기
  async function teacherAction(btn, confirm, fn, done, after) {
    const t = editingTeacher;
    if (!t || isBusy(btn)) return;
    const ok = await confirmDialog({ ...confirm(t), danger: true, opener: btn });
    if (!ok) return;
    await withBusy(btn, '', async () => {
      const res = await call(fn, { p_id: t.id });
      if (!res.ok) {
        if (!res.auth) setError(cls.teacherError, res.message, []);
        return;
      }
      await classesSaved(cls.teacherDialog, done(t));
      if (after && signedIn) after(t, res.data);
    });
  }

  function resetTeacherPin() {
    teacherAction(cls.teacherPin, (t) => ({
      title: `${t.name} 선생님의 비밀번호를 초기화할까요?`,
      desc: '새 임시 비밀번호를 만들어요. 지금 비밀번호는 사용할 수 없게 돼요.',
      ok: '초기화하기',
    }), 'att_admin_reset_teacher_pin', (t) => `${t.name} 선생님의 비밀번호를 초기화했어요.`, (t, pin) => showTempPin(t.name, pin));
  }

  function releaseTeacher() {
    teacherAction(cls.teacherRelease, (t) => ({
      title: `${t.name} 선생님의 배정을 해제할까요?`,
      desc: '바로 로그인과 출석을 할 수 없게 돼요. 출석 기록은 남아요.',
      ok: '해제하기',
    }), 'att_admin_release_teacher', (t) => `${t.name} 선생님의 배정을 해제했어요.`);
  }

  function deleteTeacher() {
    teacherAction(cls.teacherDelete, (t) => ({
      title: `${t.name} 선생님을 삭제할까요?`,
      desc: '잘못 등록했을 때만 사용해 주세요. 출석 기록이 있으면 삭제되지 않아요.',
      ok: '삭제하기',
    }), 'att_admin_delete_teacher', (t) => `${t.name} 선생님을 삭제했어요.`);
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
    if (!session && !staffToken) {
      showLogin('');
      return;
    }
    await enter();
  }

  start();
})();
