/* =========================================================
   태블릿: 출석 QR 표시 (qr.html#key=키, 예배 준비 화면은 qr.html?view=worship#key=키)
   - 두 화면은 모양과 문구만 다름. html.is-worship 클래스(qr.html 머리에서 붙임)로 나눔
   - #key 값은 읽은 뒤 이 탭(sessionStorage)에만 두고 주소에서 지움
     선생님 개인 폰·태블릿에서 띄우므로 탭이나 창을 닫으면 키가 사라짐 (새로고침은 유지)
   - 키는 화면과 콘솔에 출력하지 않음
   - refresh_in 초 뒤 다시 받고, 실패하면 5초 뒤 다시 시도
   - 만료된 QR은 화면에 남기지 않음
   - QR은 qrcode-generator 로 계산해 SVG 요소를 직접 만듦 (외부 QR 서비스 사용 안 함)
========================================================= */
(function () {
  const $ = (id) => document.getElementById(id);

  const KEY_STORE = 'att_tablet_key';
  const RETRY_SEC = 5;
  const QUIET = 4; // 조용한 영역 (모듈 수)
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const WORSHIP = document.documentElement.classList.contains('is-worship');
  const OPEN_TITLE = WORSHIP ? '조용히 QR을 스캔해 주세요.' : '휴대폰 카메라로 QR을 스캔해 주세요.';

  const els = {
    tablet: $('tablet'),
    today: $('today'),
    qrBox: $('qr-box'),
    qrSvg: $('qr-svg'),
    title: $('state-title'),
    desc: $('state-desc'),
    time: $('state-time'),
    timeValue: $('state-time-value'),
  };

  let key = '';
  let timer = null;
  let seq = 0;          // 늦게 도착한 응답 무시용
  let qrValue = null;   // 지금 그려진 QR 값
  let qrUntil = 0;      // 지금 QR을 보여줘도 되는 시각 (ms)
  let wakeLock = null;

  // ---------------------------------------------------------
  // 태블릿 키: 주소 → 이 탭에 저장 → 주소에서 지움
  // ---------------------------------------------------------
  // 예전 방식(localStorage)에 남은 키는 읽지 않고 지우기만 함
  try { localStorage.removeItem(KEY_STORE); } catch (e) { /* 무시 */ }

  function storeGet() {
    try { return sessionStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; }
  }
  function storeSet(v) {
    try {
      if (v) sessionStorage.setItem(KEY_STORE, v);
      else sessionStorage.removeItem(KEY_STORE);
    } catch (e) { /* 저장할 수 없으면 이번 화면에서만 씀 */ }
  }

  function takeKey() {
    const fromHash = new URLSearchParams(location.hash.slice(1)).get('key');
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    if (fromHash) {
      storeSet(fromHash);
      return fromHash;
    }
    return storeGet() || key;
  }

  // ---------------------------------------------------------
  // 화면
  // ---------------------------------------------------------
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
    el.hidden = !text;
  }

  function setStatus(title, desc) {
    if (els.title.textContent !== title) els.title.textContent = title;
    setText(els.desc, desc || '');
  }

  function setTime(opensAt, closesAt) {
    const text = opensAt && closesAt ? `${opensAt} ~ ${closesAt}` : '';
    if (els.timeValue.textContent !== text) els.timeValue.textContent = text;
    els.time.hidden = !text;
  }

  function hideQr() {
    qrValue = null;
    qrUntil = 0;
    els.qrBox.hidden = true;
    els.tablet.classList.remove('is-qr');
    while (els.qrSvg.firstChild) els.qrSvg.removeChild(els.qrSvg.firstChild);
  }

  // 학생 주소: 이 페이지 기준 index.html#qr=값
  function studentUrl(value) {
    const url = new URL('index.html', location.href);
    url.hash = `qr=${encodeURIComponent(value)}`;
    return url.href;
  }

  function drawQr(value) {
    const qr = qrcode(0, 'M');
    qr.addData(studentUrl(value));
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
    bg.setAttribute('class', 'att-tablet__qr-bg');
    bg.setAttribute('width', String(size));
    bg.setAttribute('height', String(size));

    const dots = document.createElementNS(SVG_NS, 'path');
    dots.setAttribute('class', 'att-tablet__qr-dots');
    dots.setAttribute('d', d);

    while (els.qrSvg.firstChild) els.qrSvg.removeChild(els.qrSvg.firstChild);
    els.qrSvg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    els.qrSvg.setAttribute('shape-rendering', 'crispEdges');
    els.qrSvg.appendChild(bg);
    els.qrSvg.appendChild(dots);
  }

  function showQr(value, sec) {
    if (value !== qrValue) {
      drawQr(value);
      qrValue = value;
    }
    qrUntil = Date.now() + sec * 1000;
    els.qrBox.hidden = false;
    els.tablet.classList.add('is-qr');
  }

  // ---------------------------------------------------------
  // 서버에서 QR·상태 받기
  // ---------------------------------------------------------
  function schedule(sec) {
    clearTimeout(timer);
    timer = setTimeout(load, sec * 1000);
  }

  function stop(code) {
    clearTimeout(timer);
    timer = null;
    hideQr();
    setTime('', '');
    const m = attMessage(code);
    setStatus(m.title, m.desc);
  }

  async function load() {
    clearTimeout(timer);
    timer = null;
    setText(els.today, attTodayShort());

    if (!key) { stop('tablet_key'); return; }

    const mine = ++seq;
    const res = await attRpc('att_tablet_qr', { p_key: key });
    if (mine !== seq) return;

    if (res.ok) {
      const wait = Math.min(Math.max(Number(res.refresh_in) || 60, 1), 60);
      const state = res.state;

      if (state === 'open' && res.qr) {
        showQr(res.qr, wait);
        setStatus(OPEN_TITLE, '');
      } else {
        hideQr();
        const m = attMessage(state, res);
        setStatus(m.title, m.desc);
      }
      setTime(state === 'open' || state === 'before' ? res.opens_at : '', res.closes_at);
      schedule(wait);
      return;
    }

    if (res.code === 'tablet_key') {
      // 키가 바뀌었거나 끊김: 저장한 키를 지우고 다시 연결을 기다림
      // 다른 선생님이 자기 기기에서 'QR 띄우기'를 누르면 새 키가 발급되어
      // 이 기기의 키는 무효가 되므로 이때도 'QR 화면 연결이 끊겼어요' 안내가 나옴
      storeSet('');
      key = '';
      stop('tablet_key');
      return;
    }

    // 연결 실패: 아직 쓸 수 있는 QR이면 그대로 두고, 지났으면 숨김
    if (!qrValue || Date.now() >= qrUntil) {
      hideQr();
      setTime('', '');
      const m = attMessage('network');
      setStatus(m.title, m.desc);
    }
    schedule(RETRY_SEC);
  }

  // ---------------------------------------------------------
  // 화면 꺼짐 방지 (지원하지 않거나 실패해도 조용히 넘어감)
  // ---------------------------------------------------------
  async function keepAwake() {
    if (wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch (e) {
      wakeLock = null;
    }
  }

  // ---------------------------------------------------------
  // 시작
  // ---------------------------------------------------------
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    keepAwake();
    // 숨겨진 동안 멈췄던 타이머 대신 바로 다시 받음
    if (key) load();
  });

  // 같은 창에서 새 키 주소를 열었을 때
  window.addEventListener('hashchange', () => {
    if (!new URLSearchParams(location.hash.slice(1)).get('key')) return;
    key = takeKey();
    hideQr();
    load();
  });

  key = takeKey();
  keepAwake();
  load();
})();
