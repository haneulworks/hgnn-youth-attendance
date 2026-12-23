/* =========================================================
   학생·태블릿용 함수 호출과 화면 문구
   - 테이블은 직접 조회하지 않고 att_ 함수만 호출
   - 관리자 함수는 admin.js 에서 supabase-js 의 sb.rpc() 로 호출
========================================================= */

// 상태·오류 코드별 화면 문구 [제목, 설명]
const ATT_MESSAGES = {
  qr_expired: ['시간이 지났어요.', '태블릿의 QR을 다시 스캔해 주세요.'],
  ticket_expired: ['시간이 지났어요.', '태블릿의 QR을 다시 스캔해 주세요.'],
  before: ['아직 출석 시간이 아니에요.', '{opens_at}부터 출석할 수 있어요.'],
  ended: ['오늘 출석이 끝났어요.', '선생님께 말씀해 주세요.'],
  closed: ['오늘 출석이 끝났어요.', '선생님께 말씀해 주세요.'],
  rest: ['오늘은 출석이 없는 날이에요.', ''],
  none: ['오늘은 출석이 없는 날이에요.', ''],
  invalid: ['이름 또는 비밀번호를 확인해 주세요.', '여러 번 틀렸다면 5분 뒤에 다시 시도하거나 선생님께 말씀해 주세요.'],
  length: ['6자 이상 20자 이하로 입력해 주세요.', ''],
  chars: ['띄어쓰기와 한글은 사용할 수 없어요.', '영문, 숫자, 특수문자로 입력해 주세요.'],
  mix: ['영문, 숫자, 특수문자를 하나씩은 꼭 넣어 주세요.', ''],
  initial: ['처음 받은 비밀번호는 사용할 수 없어요.', '새로운 비밀번호를 입력해 주세요.'],
  same: ['지금 비밀번호와 다른 비밀번호를 입력해 주세요.', ''],
  tablet_key: ['QR 화면 연결이 끊겼어요.', '관리자 화면에서 QR 띄우기를 다시 눌러 주세요.'],
  feature_off: ['지금은 볼 수 없는 페이지예요.', ''],
  no_qr: ['교회 태블릿의 QR을 스캔해 주세요.', '휴대폰 카메라로 QR을 비추면 출석 화면이 열려요.'],
  // 지시서 표에 없는 코드: 인터넷이 끊기거나 서버가 응답하지 않을 때
  network: ['연결이 원활하지 않아요.', '잠시 뒤 다시 시도해 주세요.'],
};

// 코드 → { title, desc, text }. {opens_at} 같은 자리는 data 값으로 채움
function attMessage(code, data) {
  const pair = ATT_MESSAGES[code] || ATT_MESSAGES.network;
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => (data && data[k]) || '');
  const title = fill(pair[0]);
  const desc = fill(pair[1]);
  return { title, desc, text: desc ? `${title} ${desc}` : title };
}

// 새 비밀번호 규칙 (서버 attendance_private.pin_problem 과 같음). 통과하면 null, 아니면 코드
// 6~20자, 보이는 영문 기호 문자만, 영문·숫자·특수문자 각각 1개 이상
function attPinProblem(pin) {
  if (typeof pin !== 'string' || pin.length < 6 || pin.length > 20) return 'length';
  if (!/^[!-~]+$/.test(pin)) return 'chars';
  if (!/[A-Za-z]/.test(pin) || !/[0-9]/.test(pin) || !/[^A-Za-z0-9]/.test(pin)) return 'mix';
  return null;
}

// POST {SUPABASE_URL}/rest/v1/rpc/{name}
// 실패해도 예외를 던지지 않고 { ok: false, code } 로 돌려줌
async function attRpc(name, params) {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(params || {}),
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, code: 'network' };
    const data = await res.json();
    return data && typeof data === 'object' ? data : { ok: false, code: 'network' };
  } catch (e) {
    return { ok: false, code: 'network' };
  }
}

// 오늘 날짜 (예: 12월 28일 일요일), 한국 시간 기준
function attTodayLabel() {
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'long',
  }).format(new Date());
}

// 짧은 날짜 (예: 12.23 수요일). 학생 화면 상단 날짜 표시용
function attTodayShort() {
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'long',
  }).formatToParts(new Date());
  const get = (type) => (parts.find((p) => p.type === type) || {}).value || '';
  return `${get('month')}.${get('day')} ${get('weekday')}`;
}
