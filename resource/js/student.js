/* =========================================================
   학생: 출석 입력 → 비밀번호 변경(처음일 때) → 완료 (index.html#qr=값)
   - #qr 값은 읽은 뒤 바로 주소에서 지움
   - 비밀번호는 어디에도 저장하지 않음
   - 서버에서 받은 이름은 textContent 로만 출력
========================================================= */
(function () {
  const $ = (id) => document.getElementById(id);

  const views = {
    loading: $('view-loading'),
    notice: $('view-notice'),
    form: $('view-form'),
    pin: $('view-pin'),
    done: $('view-done'),
  };

  const form = $('form-check-in');
  const inputName = $('input-name');
  const inputPin = $('input-pin');
  const btnSubmit = $('btn-check-in');
  const btnPinToggle = $('btn-pin-toggle');
  const formError = $('form-error');

  const formPin = $('form-pin');
  const inputNewPin = $('input-new-pin');
  const inputNewPinConfirm = $('input-new-pin-confirm');
  const btnPin = $('btn-pin');
  const pinError = $('pin-error');
  const pinRules = $('pin-rules');

  // 출석 현황 페이지로 넘기는 티켓 (주소에 넣지 않음)
  const STATUS_TICKET_KEY = 'att_status_ticket';

  // 이 화면에서 더 진행할 수 없는 코드 → 안내 화면으로 바꿈
  const STOP_CODES = ['qr_expired', 'ticket_expired', 'before', 'ended', 'closed', 'rest', 'none'];

  let ticket = null;   // att_start 입장권 (5분, 메모리에만 보관)
  let pinTicket = null;   // att_check_in 이 준 비밀번호 변경권 (메모리에만)
  let studentName = '';   // 완료 화면에 보여줄 이름 (서버 응답 값)
  let busy = false;

  $('today').textContent = attTodayShort();

  function show(name) {
    Object.keys(views).forEach((key) => { views[key].hidden = key !== name; });
    document.querySelectorAll('[data-foot]').forEach((el) => { el.hidden = el.dataset.foot !== name; });
  }

  // 화면을 바꾼 뒤 새 화면 제목으로 포커스를 옮겨 화면 읽기 프로그램에 알림
  function focusTitle(id) {
    $(id).focus();
  }

  function showNotice(code, data) {
    const m = attMessage(code, data);
    $('notice-title').textContent = m.title;
    $('notice-desc').textContent = m.desc;
    $('notice-desc').hidden = !m.desc;
    ticket = null;
    pinTicket = null;
    clearPinInputs();
    show('notice');
  }

  function setError(code, field) {
    formError.textContent = code ? attMessage(code).text : '';
    inputName.setAttribute('aria-invalid', String(field === 'name' || code === 'invalid'));
    inputPin.setAttribute('aria-invalid', String(field === 'pin' || code === 'invalid' || code === 'length'));
  }

  function setBusy(on) {
    busy = on;
    btnSubmit.classList.toggle('is-loading', on);
    btnSubmit.setAttribute('aria-disabled', String(on));
    btnSubmit.textContent = on ? '확인하고 있어요' : '출석하기';
  }

  // 주소의 #qr 값 읽고 지우기
  function takeQr() {
    const qr = new URLSearchParams(location.hash.slice(1)).get('qr');
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    return qr;
  }

  async function start() {
    const qr = takeQr();
    if (!qr) {
      showNotice('no_qr');
      return;
    }
    const res = await attRpc('att_start', { p_qr: qr });
    if (!res.ok) {
      showNotice(res.code, res);
      return;
    }
    ticket = res.ticket;
    show('form');
    inputName.focus();
  }

  // 이름 칸에서 Enter → 비밀번호 칸으로
  inputName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      inputPin.focus();
    }
  });

  // 비밀번호 보기/숨기기 (출석 입력, 비밀번호 변경 공통)
  function setPinVisible(btn, input, visible) {
    input.type = visible ? 'text' : 'password';
    btn.textContent = visible ? '숨기기' : '보기';
    btn.setAttribute('aria-pressed', String(visible));
  }

  function bindPinToggle(btn) {
    const input = $(btn.getAttribute('aria-controls'));
    btn.addEventListener('click', () => setPinVisible(btn, input, input.type === 'password'));
  }

  bindPinToggle(btnPinToggle);
  document.querySelectorAll('[data-pin-toggle]').forEach(bindPinToggle);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;

    const name = inputName.value.trim();
    const pin = inputPin.value;
    if (!name) {
      formError.textContent = '이름을 입력해 주세요.';
      inputName.setAttribute('aria-invalid', 'true');
      inputName.focus();
      return;
    }
    // 로그인 비밀번호는 초기 비밀번호(숫자 6자리)이거나 바꾼 비밀번호(6~20자). 길이만 먼저 확인하고 나머지는 서버가 판단
    if (pin.length < 6 || pin.length > 20) {
      setError('length', 'pin');
      inputPin.focus();
      return;
    }

    setError(null);
    setBusy(true);
    const res = await attRpc('att_check_in', { p_ticket: ticket, p_name: name, p_pin: pin });
    setBusy(false);

    if (!res.ok) {
      if (STOP_CODES.includes(res.code)) {
        showNotice(res.code, res);
        return;
      }
      setError(res.code);
      inputPin.value = '';
      inputPin.focus();
      return;
    }

    inputPin.value = '';
    onCheckedIn(res);
  });

  // 출석 확인 다음 단계
  // must_change_pin 이 true 면 아직 출석이 저장되지 않음 → 비밀번호 변경 화면만 (건너뛰기 없음)
  function onCheckedIn(res) {
    ticket = null;
    // 선생님이면 이름 뒤에 "선생님" (학생과 같은 화면, 사용자 결정 2026-12-27)
    studentName = typeof res.name === 'string' ? `${res.name}${res.teacher ? ' 선생님' : ''}` : '';
    if (res.must_change_pin) {
      pinTicket = res.pin_ticket;
      openPin();
      return;
    }
    pinTicket = null;
    showDone(res.already ? 'already' : 'recorded', res.status_ticket, res.checked_at);
  }

  /* ---------- 비밀번호 변경 ---------- */

  function openPin() {
    clearPinInputs();
    setPinError(null);
    updateRules();
    show('pin');
    focusTitle('pin-title');
  }

  function clearPinInputs() {
    inputNewPin.value = '';
    inputNewPinConfirm.value = '';
    formPin.querySelectorAll('[data-pin-toggle]').forEach((btn) => {
      setPinVisible(btn, $(btn.getAttribute('aria-controls')), false);
    });
    updateRules();
  }

  // 규칙 목록: attPinProblem 과 같은 기준으로 항목마다 지킴 표시
  function updateRules() {
    const pin = inputNewPin.value;
    const met = {
      length: pin.length >= 6 && pin.length <= 20,
      chars: pin.length > 0 && /^[!-~]+$/.test(pin),
      mix: /[A-Za-z]/.test(pin) && /[0-9]/.test(pin) && /[!-/:-@[-`{-~]/.test(pin),
    };
    pinRules.querySelectorAll('li[data-rule]').forEach((li) => {
      const on = met[li.dataset.rule];
      li.classList.toggle('is-met', on);
      li.querySelector('.sr-only').textContent = on ? ', 지켰어요' : ', 아직이에요';
    });
  }

  // text: 화면에 보여줄 문구 (없으면 지움)
  function setPinError(text, field) {
    pinError.textContent = text || '';
    inputNewPin.setAttribute('aria-invalid', String(field === 'new'));
    inputNewPinConfirm.setAttribute('aria-invalid', String(field === 'confirm'));
  }

  function setPinBusy(on) {
    busy = on;
    btnPin.classList.toggle('is-loading', on);
    btnPin.setAttribute('aria-disabled', String(on));
    btnPin.textContent = on ? '바꾸고 있어요' : '비밀번호 바꾸고 출석하기';
  }

  inputNewPin.addEventListener('input', updateRules);

  inputNewPin.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      inputNewPinConfirm.focus();
    }
  });

  formPin.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;

    // 화면에서 먼저 검사 (서버 pin_problem 과 같은 규칙)
    const problem = attPinProblem(inputNewPin.value);
    if (problem) {
      setPinError(attMessage(problem).text, 'new');
      inputNewPin.focus();
      return;
    }
    if (inputNewPin.value !== inputNewPinConfirm.value) {
      // 지시서 표에 없는 문구 (요청: requests/A02.md)
      setPinError('두 비밀번호가 일치하지 않아요. 같은 비밀번호를 입력해 주세요.', 'confirm');
      inputNewPinConfirm.value = '';
      inputNewPinConfirm.focus();
      return;
    }

    setPinError(null);
    setPinBusy(true);
    const res = await attRpc('att_change_pin', { p_ticket: pinTicket, p_new_pin: inputNewPin.value });
    setPinBusy(false);

    if (!res.ok) {
      if (STOP_CODES.includes(res.code)) {
        showNotice(res.code, res);
        return;
      }
      setPinError(attMessage(res.code).text, 'new');
      clearPinInputs();
      inputNewPin.focus();
      return;
    }

    pinTicket = null;
    showDone(res.recorded ? 'changed' : 'changed_only', res.status_ticket, res.checked_at);
    clearPinInputs();
  });

  /* ---------- 완료 ---------- */

  // [완료 문구, 설명]
  const DONE_MESSAGES = {
    recorded: ['출석했어요.', '오늘 출석이 저장됐어요.'],
    already: ['이미 출석했어요.', '오늘 출석이 저장되어 있어요.'],
    changed: ['출석했어요.', '비밀번호도 바꿨어요. 다음 출석부터 새 비밀번호를 입력해 주세요.'],
    changed_only: ['비밀번호를 바꿨어요.', '오늘 출석은 선생님께 말씀해 주세요.'],
  };

  // checkedAt: 서버가 준 출석 시각 "HH:MM" (서울 시각). 없으면 숨김
  function showDone(kind, statusTicket, checkedAt) {
    const m = DONE_MESSAGES[kind];
    $('done-name').textContent = studentName;
    $('done-name').hidden = !studentName;
    $('done-title').textContent = m[0];
    $('done-desc').textContent = m[1];
    const time = typeof checkedAt === 'string' ? checkedAt : '';
    $('done-time').textContent = time ? `${time} 출석` : '';
    $('done-time').hidden = !time;

    // 출석 현황 보기: status_ticket 이 있을 때만 만듦 (기능이 꺼져 있으면 서버가 null)
    const actions = $('done-actions');
    actions.replaceChildren();
    if (statusTicket) {
      const link = document.createElement('a');
      link.className = 'att-btn att-btn--secondary att-btn--block';
      link.href = 'status.html';
      link.textContent = '내 출석 현황 보기';
      link.addEventListener('click', () => {
        try {
          sessionStorage.setItem(STATUS_TICKET_KEY, statusTicket);
        } catch (err) {
          // 저장할 수 없으면 현황 페이지가 안내를 보여줌
        }
      });
      actions.append(link);
    }
    actions.hidden = !statusTicket;

    show('done');
    focusTitle(studentName ? 'done-name' : 'done-title');
  }

  start();
})();
