-- =========================================================
-- 청소년부 온라인출석 DB
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여넣고 Run
-- 출석 전용 Supabase 프로젝트(hgnn-youth-attendance)에서 실행 (여러 번 실행해도 안전)
--
-- 구조
--   브라우저는 테이블을 직접 읽거나 쓸 수 없고, 아래 att_ 함수만 호출함
--   학생·태블릿용 : att_tablet_qr, att_start, att_check_in, att_change_pin, att_my_status
--   관리자용      : att_admin_*  (attendance_admins 에 등록된 계정만 가능)
-- =========================================================

create extension if not exists pgcrypto with schema extensions;

-- 내부 함수 전용 스키마 (API 로 노출되지 않음)
create schema if not exists attendance_private;
revoke all on schema attendance_private from public, anon, authenticated;

-- 비밀번호와 QR 서명에 쓰는 비밀값 (Supabase Vault 에 한 번만 생성)
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'attendance_pepper') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'), 'attendance_pepper', '온라인출석 비밀번호·QR 서명용'
    );
  end if;
end;
$$;

-- ---------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------

-- 출석 관리자 (auth.users 중 출석 관리 권한이 있는 계정)
create table if not exists public.attendance_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 출석 설정 (항상 1행)
create table if not exists public.attendance_settings (
  id                     smallint primary key default 1 check (id = 1),
  service_weekday        smallint not null default 0 check (service_weekday between 0 and 6), -- 0 = 일요일
  service_time           time not null default '11:00',   -- 예배 시각 (안내용)
  open_time              time not null default '10:00',   -- 출석 시작
  close_time             time not null default '12:00',   -- 출석 종료
  rank_period            text not null default 'half' check (rank_period in ('month', 'half', 'year')),
  absent_weeks           smallint not null default 2 check (absent_weeks between 1 and 12),
  -- 기능 노출 (2차 기능은 만들어 두고 숨김)
  feature_student_status boolean not null default false,  -- 학생: 출석 현황 페이지
  feature_rank           boolean not null default false,  -- 학생: 출석 순위
  feature_admin_stats    boolean not null default false,  -- 관리자: 출석 통계, 학생 상세
  feature_groups         boolean not null default false,  -- 관리자: 그룹
  -- 태블릿, 예비 고정 QR
  tablet_key_hash        text,
  tablet_seen_at         timestamptz,
  backup_qr_version      integer not null default 1,
  check (open_time < close_time)
);
-- 공통 초기 비밀번호. 저장소가 공개되어 있으므로 값은 이 파일에 적지 않고 맨 아래 안내대로 따로 저장
alter table public.attendance_settings
  add column if not exists initial_pin text check (initial_pin ~ '^[0-9]{6}$');
-- 관리자: 출석 설정의 특정일 카드 (평소 꺼 둠, 테스트·행사 때만 켬. 사용자 결정 2026-12-24)
alter table public.attendance_settings
  add column if not exists feature_special_days boolean not null default false;
insert into public.attendance_settings (id) values (1) on conflict (id) do nothing;

-- 그룹
create table if not exists public.attendance_groups (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (char_length(btrim(name)) between 1 and 20),
  sort_order integer not null default 0
);
-- 학년 6개 고정 (사용자 결정 2026-12-25). 이미 있으면 그대로
insert into public.attendance_groups (name, sort_order)
values ('중1', 1), ('중2', 2), ('중3', 3), ('고1', 4), ('고2', 5), ('고3', 6)
on conflict (name) do nothing;

-- 학생
create table if not exists public.students (
  id               uuid primary key default gen_random_uuid(),
  student_no       text not null unique,                    -- 의미 없는 임의 고유번호
  name             text not null check (char_length(name) between 1 and 20),
  name_key         text generated always as (upper(replace(name, ' ', ''))) stored unique, -- 공백·대소문자 무시
  group_id         uuid references public.attendance_groups (id) on delete set null,
  registered_on    date not null default ((now() at time zone 'Asia/Seoul')::date),
  is_active        boolean not null default true,
  rank_name_public boolean not null default false,          -- 순위에 이름 공개
  created_at       timestamptz not null default now()
);

-- 비밀번호
create table if not exists public.student_credentials (
  student_id   uuid primary key references public.students (id) on delete cascade,
  pin_hash     text not null,
  must_change  boolean not null default true,
  fail_count   smallint not null default 0,
  locked_until timestamptz
);

-- 예배 (출석 1회 = 1행)
create table if not exists public.attendance_sessions (
  id                uuid primary key default gen_random_uuid(),
  service_date      date not null unique,
  opens_at          timestamptz not null,
  closes_at         timestamptz not null,
  is_rest           boolean not null default false,   -- 출석 쉼
  is_special        boolean not null default false,   -- 특정일 시간
  backup_qr_enabled boolean not null default false,   -- 예비 고정 QR 사용
  finalized_at      timestamptz,                      -- 마감 시각 (마감된 예배만 통계에 반영)
  check (opens_at < closes_at)
);

-- 출석 기록 (결석은 마감할 때 저장)
create table if not exists public.attendance_records (
  session_id uuid not null references public.attendance_sessions (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  status     text not null check (status in ('present', 'absent')),
  method     text not null check (method in ('qr', 'admin')),
  checked_at timestamptz,
  edited_by  uuid references auth.users (id) on delete set null,
  primary key (session_id, student_id)
);
create index if not exists attendance_records_student_idx on public.attendance_records (student_id);

-- 모든 테이블 직접 접근 차단 (RLS 사용 + 정책 없음 + 권한 회수)
do $$
declare t text;
begin
  foreach t in array array[
    'attendance_admins', 'attendance_settings', 'attendance_groups', 'students',
    'student_credentials', 'attendance_sessions', 'attendance_records'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------
-- 2. 내부 함수
-- ---------------------------------------------------------

create or replace function attendance_private.today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Seoul')::date;
$$;

create or replace function attendance_private.pepper()
returns text language plpgsql stable set search_path = '' as $$
declare v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = 'attendance_pepper';
  if v is null then raise exception 'attendance_pepper 가 없습니다. attendance.sql 을 다시 실행해 주세요.'; end if;
  return v;
end;
$$;

create or replace function attendance_private.sign(p text)
returns text language sql stable set search_path = '' as $$
  select left(encode(extensions.hmac(p, attendance_private.pepper(), 'sha256'), 'hex'), 32);
$$;

-- 짧은 시간만 쓰는 입장권: 종류.대상id.만료시각.서명
create or replace function attendance_private.issue_ticket(p_kind text, p_id uuid, p_seconds integer)
returns text language plpgsql stable set search_path = '' as $$
declare v text := p_kind || '.' || p_id || '.' || (extract(epoch from now())::bigint + p_seconds);
begin
  return v || '.' || attendance_private.sign(v);
end;
$$;

-- 유효하면 대상 id, 아니면 null
create or replace function attendance_private.read_ticket(p_ticket text, p_kind text)
returns uuid language plpgsql stable set search_path = '' as $$
declare v_body text;
begin
  if p_ticket is null or p_ticket !~ '^[a-z]+\.[0-9a-f-]{36}\.[0-9]{1,12}\.[0-9a-f]{32}$' then return null; end if;
  v_body := left(p_ticket, length(p_ticket) - 33);
  if split_part(p_ticket, '.', 1) <> p_kind
     or attendance_private.sign(v_body) <> split_part(p_ticket, '.', 4)
     or split_part(p_ticket, '.', 3)::bigint < extract(epoch from now()) then
    return null;
  end if;
  return split_part(p_ticket, '.', 2)::uuid;
end;
$$;

create or replace function attendance_private.hash_pin(p_pin text)
returns text language sql volatile set search_path = '' as $$
  select extensions.crypt(
    encode(extensions.hmac(p_pin, attendance_private.pepper(), 'sha256'), 'hex'), extensions.gen_salt('bf', 8));
$$;

create or replace function attendance_private.pin_matches(p_pin text, p_hash text)
returns boolean language sql stable set search_path = '' as $$
  select extensions.crypt(
    encode(extensions.hmac(coalesce(p_pin, ''), attendance_private.pepper(), 'sha256'), 'hex'), p_hash) = p_hash;
$$;

-- 새 비밀번호 규칙: 통과하면 null, 아니면 이유 (length / chars / mix / initial)
--   6~20자, 영문·숫자·특수문자를 각각 1개 이상. 공백·한글 등은 쓸 수 없음 (키보드로 치는 영문 기호만)
--   공통 초기 비밀번호(숫자 6자리)는 이 규칙과 별개이며 바꾸지 않음
create or replace function attendance_private.pin_problem(p_pin text)
returns text language plpgsql stable set search_path = '' as $$
begin
  if p_pin is null or char_length(p_pin) < 6 or char_length(p_pin) > 20 then return 'length'; end if;
  -- 보이는 ASCII 문자(! 부터 ~ 까지)만 허용
  if p_pin !~ '^[!-~]+$' then return 'chars'; end if;
  if p_pin !~ '[A-Za-z]' or p_pin !~ '[0-9]' or p_pin !~ '[^A-Za-z0-9]' then return 'mix'; end if;
  -- 공통 초기 비밀번호는 새 비밀번호로 쓸 수 없음 (숫자만이라 위에서 걸리지만 남겨 둠)
  if p_pin = (select initial_pin from public.attendance_settings where id = 1) then return 'initial'; end if;
  return null;
end;
$$;

create or replace function attendance_private.initial_pin()
returns text language plpgsql stable set search_path = '' as $$
declare v text;
begin
  select initial_pin into v from public.attendance_settings where id = 1;
  if v is null then raise exception '출석 설정에서 초기 비밀번호를 먼저 저장해 주세요.'; end if;
  return v;
end;
$$;
drop function if exists attendance_private.random_pin();

-- 출석 저장 (이미 있으면 그대로 둠). 새로 저장했으면 true
create or replace function attendance_private.record_present(p_session uuid, p_student uuid)
returns boolean language plpgsql volatile set search_path = '' as $$
declare v integer;
begin
  insert into public.attendance_records (session_id, student_id, status, method, checked_at)
  values (p_session, p_student, 'present', 'qr', now())
  on conflict (session_id, student_id) do nothing;
  get diagnostics v = row_count;
  return v = 1;
end;
$$;

-- 출석 현황 기능이 켜져 있을 때만 현황 입장권 발급
create or replace function attendance_private.status_ticket(p_student uuid)
returns text language sql stable set search_path = '' as $$
  select case when feature_student_status then attendance_private.issue_ticket('status', p_student, 600) end
    from public.attendance_settings where id = 1;
$$;

-- 오늘이 예배일이면 기본 시간으로 예배를 자동 생성하고, 오늘의 예배를 돌려줌 (없으면 null)
create or replace function attendance_private.today_session()
returns public.attendance_sessions language plpgsql volatile set search_path = '' as $$
declare s public.attendance_sessions; c public.attendance_settings; d date := attendance_private.today();
begin
  select * into s from public.attendance_sessions where service_date = d;
  if found then return s; end if;
  select * into c from public.attendance_settings where id = 1;
  if extract(dow from d)::integer <> c.service_weekday then return null; end if;
  insert into public.attendance_sessions (service_date, opens_at, closes_at)
  values (d, (d + c.open_time) at time zone 'Asia/Seoul', (d + c.close_time) at time zone 'Asia/Seoul')
  on conflict (service_date) do nothing;
  select * into s from public.attendance_sessions where service_date = d;
  return s;
end;
$$;

-- none 예배 없음 / rest 쉼 / before 시작 전 / open 출석 중 / ended 시간 종료 / closed 마감
create or replace function attendance_private.session_state(s public.attendance_sessions)
returns text language sql stable set search_path = '' as $$
  select case
    when s.id is null then 'none'
    when s.is_rest then 'rest'
    when s.finalized_at is not null then 'closed'
    when now() < s.opens_at then 'before'
    when now() >= s.closes_at then 'ended'
    else 'open'
  end;
$$;

create or replace function attendance_private.hhmm(t timestamptz)
returns text language sql stable set search_path = '' as $$
  select to_char(t at time zone 'Asia/Seoul', 'HH24:MI');
$$;

create or replace function attendance_private.period_from(p_period text, d date)
returns date language sql immutable set search_path = '' as $$
  select case p_period
    when 'month' then date_trunc('month', d)::date
    when 'year'  then date_trunc('year', d)::date
    else make_date(extract(year from d)::integer, case when extract(month from d) <= 6 then 1 else 7 end, 1)
  end;
$$;

create or replace function attendance_private.period_to(p_period text, d date)
returns date language sql immutable set search_path = '' as $$
  select (attendance_private.period_from(p_period, d)
    + case p_period when 'month' then interval '1 month' when 'year' then interval '1 year' else interval '6 months' end
    - interval '1 day')::date;
$$;

-- 기간 내 학생별 집계. 순위는 출석 횟수 기준이며 공동 순위 다음은 바로 다음 숫자 (공동 1위 9명 다음은 2위)
create or replace function attendance_private.student_totals(p_from date, p_to date)
returns table (student_id uuid, present_count integer, absent_count integer, last_present date, rank_no integer)
language sql stable set search_path = '' as $$
  with t as (
    select st.id,
      (count(*) filter (where r.status = 'present' and s.id is not null))::integer as p,
      (count(*) filter (where r.status = 'absent' and s.id is not null))::integer as a,
      max(s.service_date) filter (where r.status = 'present') as lp
    from public.students st
    left join public.attendance_records r on r.student_id = st.id
    left join public.attendance_sessions s
      on s.id = r.session_id and s.finalized_at is not null and not s.is_rest
     and s.service_date between p_from and p_to
    where st.is_active
    group by st.id
  )
  select id, p, a, lp, case when p > 0 then (dense_rank() over (order by p desc))::integer end from t;
$$;

-- 관리자 통계용: 쉬는 중인 학생까지 모두 셈 (학생 화면 순위는 위 student_totals 그대로)
create or replace function attendance_private.admin_student_totals(p_from date, p_to date)
returns table (student_id uuid, present_count integer, absent_count integer, last_present date, rank_no integer)
language sql stable set search_path = '' as $$
  with t as (
    select st.id,
      (count(*) filter (where r.status = 'present' and s.id is not null))::integer as p,
      (count(*) filter (where r.status = 'absent' and s.id is not null))::integer as a,
      max(s.service_date) filter (where r.status = 'present') as lp
    from public.students st
    left join public.attendance_records r on r.student_id = st.id
    left join public.attendance_sessions s
      on s.id = r.session_id and s.finalized_at is not null and not s.is_rest
     and s.service_date between p_from and p_to
    group by st.id
  )
  select id, p, a, lp, case when p > 0 then (dense_rank() over (order by p desc))::integer end from t;
$$;

create or replace function attendance_private.require_admin()
returns void language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.attendance_admins where user_id = auth.uid()) then
    raise exception '출석 관리자 권한이 없습니다.' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------
-- 3. 태블릿·학생용 함수
--    비밀번호 실패 횟수가 저장되어야 하므로 오류를 던지지 않고 {ok, code} 로 돌려줌
-- ---------------------------------------------------------

-- 태블릿: 1분마다 바뀌는 QR 값
create or replace function public.att_tablet_qr(p_key text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.attendance_sessions; v_state text; v_window bigint := floor(extract(epoch from now()) / 60);
begin
  update public.attendance_settings set tablet_seen_at = now()
   where id = 1 and tablet_key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if not found then return jsonb_build_object('ok', false, 'code', 'tablet_key'); end if;

  s := attendance_private.today_session();
  v_state := attendance_private.session_state(s);
  return jsonb_build_object(
    'ok', true, 'state', v_state,
    'opens_at', attendance_private.hhmm(s.opens_at), 'closes_at', attendance_private.hhmm(s.closes_at),
    'qr', case when v_state = 'open' then attendance_private.sign('qr|' || s.id || '|' || v_window) end,
    'refresh_in', 60 - (floor(extract(epoch from now()))::bigint % 60)
  );
end;
$$;

-- 학생: QR 확인 → 5분 동안 쓸 수 있는 입력권
create or replace function public.att_start(p_qr text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.attendance_sessions; v_state text; v_version integer; v_valid boolean;
  v_window bigint := floor(extract(epoch from now()) / 60);
begin
  s := attendance_private.today_session();
  v_state := attendance_private.session_state(s);
  if v_state <> 'open' then
    return jsonb_build_object('ok', false, 'code', v_state,
      'opens_at', attendance_private.hhmm(s.opens_at), 'closes_at', attendance_private.hhmm(s.closes_at));
  end if;

  select backup_qr_version into v_version from public.attendance_settings where id = 1;
  v_valid := coalesce(p_qr, '') in (
      attendance_private.sign('qr|' || s.id || '|' || v_window),
      attendance_private.sign('qr|' || s.id || '|' || (v_window - 1)))
    or (s.backup_qr_enabled and p_qr = attendance_private.sign('backup|' || v_version));
  if not coalesce(v_valid, false) then return jsonb_build_object('ok', false, 'code', 'qr_expired'); end if;

  return jsonb_build_object('ok', true, 'ticket', attendance_private.issue_ticket('entry', s.id, 300), 'expires_in', 300);
end;
$$;

-- 학생: 이름 + 비밀번호로 출석
create or replace function public.att_check_in(p_ticket text, p_name text, p_pin text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.attendance_sessions; st public.students; c public.student_credentials;
  v_session uuid := attendance_private.read_ticket(p_ticket, 'entry');
  v_state text; v_new boolean; v_time text;
begin
  if v_session is null then return jsonb_build_object('ok', false, 'code', 'ticket_expired'); end if;
  select * into s from public.attendance_sessions where id = v_session;
  v_state := attendance_private.session_state(s);
  if v_state <> 'open' then return jsonb_build_object('ok', false, 'code', v_state); end if;

  select * into st from public.students
   where name_key = upper(replace(coalesce(p_name, ''), ' ', '')) and is_active;
  if not found then
    -- 이름이 없을 때도 걸리는 시간을 비슷하게 맞춤
    perform attendance_private.hash_pin('000000');
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  select * into c from public.student_credentials where student_id = st.id for update;
  -- 잠긴 상태도 같은 코드로 돌려줌 (등록된 이름인지 알 수 없게)
  if c.locked_until > now() then
    perform attendance_private.hash_pin('000000');
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if not coalesce(attendance_private.pin_matches(p_pin, c.pin_hash), false) then
    -- 5번 틀리면 5분 동안 제한
    update public.student_credentials
       set fail_count   = case when fail_count >= 4 then 0 else fail_count + 1 end,
           locked_until = case when fail_count >= 4 then now() + interval '5 minutes' end
     where student_id = st.id;
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  update public.student_credentials set fail_count = 0, locked_until = null where student_id = st.id;

  -- 초기 비밀번호 상태면 아직 출석으로 저장하지 않음. 비밀번호를 바꿔야 출석 완료
  if c.must_change then
    return jsonb_build_object('ok', true, 'name', st.name, 'must_change_pin', true, 'recorded', false,
      'pin_ticket', attendance_private.issue_ticket('pin', st.id, 600));
  end if;

  v_new := attendance_private.record_present(s.id, st.id);
  -- 완료 화면에 보여줄 출석 시각 (이미 출석했으면 처음 출석한 시각)
  select attendance_private.hhmm(r.checked_at) into v_time from public.attendance_records r
   where r.session_id = s.id and r.student_id = st.id;
  return jsonb_build_object('ok', true, 'name', st.name, 'must_change_pin', false, 'recorded', true, 'already', not v_new,
    'checked_at', v_time,
    'pin_ticket', attendance_private.issue_ticket('pin', st.id, 600),
    'status_ticket', attendance_private.status_ticket(st.id));
end;
$$;

-- 학생: 비밀번호 변경. 바꾸면 오늘 출석도 함께 저장 (변경 중 종료 시각이 지나도 10분 안이면 인정)
create or replace function public.att_change_pin(p_ticket text, p_new_pin text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_student uuid := attendance_private.read_ticket(p_ticket, 'pin');
  v_problem text := attendance_private.pin_problem(p_new_pin); v_hash text;
  s public.attendance_sessions; v_recorded boolean := false; v_time text;
begin
  if v_student is null then return jsonb_build_object('ok', false, 'code', 'ticket_expired'); end if;
  if v_problem is not null then return jsonb_build_object('ok', false, 'code', v_problem); end if;
  select c.pin_hash into v_hash from public.student_credentials c
    join public.students st on st.id = c.student_id and st.is_active where c.student_id = v_student for update of c;
  if not found then return jsonb_build_object('ok', false, 'code', 'ticket_expired'); end if;
  if attendance_private.pin_matches(p_new_pin, v_hash) then
    return jsonb_build_object('ok', false, 'code', 'same');
  end if;
  update public.student_credentials
     set pin_hash = attendance_private.hash_pin(p_new_pin), must_change = false, fail_count = 0, locked_until = null
   where student_id = v_student;
  s := attendance_private.today_session();
  if attendance_private.session_state(s) in ('open', 'ended') then
    perform attendance_private.record_present(s.id, v_student);
    v_recorded := true;
    select attendance_private.hhmm(r.checked_at) into v_time from public.attendance_records r
     where r.session_id = s.id and r.student_id = v_student;
  end if;
  return jsonb_build_object('ok', true, 'recorded', v_recorded, 'checked_at', v_time, 'status_ticket', attendance_private.status_ticket(v_student));
end;
$$;

-- 학생: 출석 현황 (기능이 꺼져 있으면 서버에서도 막음)
create or replace function public.att_my_status(p_ticket text, p_period text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_student uuid := attendance_private.read_ticket(p_ticket, 'status');
  c public.attendance_settings; v_period text; v_from date; v_to date;
  d date := attendance_private.today(); me record; v_streak integer;
begin
  select * into c from public.attendance_settings where id = 1;
  if not c.feature_student_status then return jsonb_build_object('ok', false, 'code', 'feature_off'); end if;
  if v_student is null or not exists (select 1 from public.students where id = v_student and is_active) then
    return jsonb_build_object('ok', false, 'code', 'ticket_expired');
  end if;
  v_period := case when p_period in ('month', 'half', 'year') then p_period else c.rank_period end;
  v_from := attendance_private.period_from(v_period, d);
  v_to := attendance_private.period_to(v_period, d);
  select * into me from attendance_private.student_totals(v_from, v_to) t where t.student_id = v_student;

  -- 마지막 결석 이후 연속 출석
  select count(*) into v_streak
    from public.attendance_records r
    join public.attendance_sessions s on s.id = r.session_id and s.finalized_at is not null and not s.is_rest
   where r.student_id = v_student and r.status = 'present'
     and s.service_date > coalesce((
       select max(s2.service_date) from public.attendance_records r2
         join public.attendance_sessions s2 on s2.id = r2.session_id and s2.finalized_at is not null and not s2.is_rest
        where r2.student_id = v_student and r2.status = 'absent'), '-infinity'::date);

  return jsonb_build_object(
    'ok', true, 'period', v_period, 'from', v_from, 'to', v_to,
    'me', jsonb_build_object(
      'present', me.present_count, 'absent', me.absent_count, 'streak', v_streak,
      'rate', round(100.0 * me.present_count / nullif(me.present_count + me.absent_count, 0)),
      'rank', case when c.feature_rank then me.rank_no end,
      'tied', case when c.feature_rank and me.rank_no is not null then
        (select count(*) > 1 from attendance_private.student_totals(v_from, v_to) t where t.rank_no = me.rank_no) end),
    'latest', (
      select jsonb_build_object('date', s.service_date, 'present', count(r.*) filter (where r.status = 'present'))
        from public.attendance_sessions s left join public.attendance_records r on r.session_id = s.id
       where s.finalized_at is not null and not s.is_rest
       group by s.id order by s.service_date desc limit 1),
    'months', (
      select coalesce(jsonb_agg(jsonb_build_object('month', m.month, 'average', m.average) order by m.month), '[]')
        from (
          select to_char(x.service_date, 'YYYY-MM') as month, round(avg(x.present), 1) as average
            from (
              select s.service_date, count(r.*) filter (where r.status = 'present') as present
                from public.attendance_sessions s left join public.attendance_records r on r.session_id = s.id
               where s.finalized_at is not null and not s.is_rest and s.service_date between v_from and v_to
               group by s.id) x
           group by 1) m),
    -- 3위까지만, 이름 공개를 켠 학생만 이름 표시. 나머지는 인원수에만 포함
    'ranks', case when c.feature_rank then (
      select coalesce(jsonb_agg(jsonb_build_object(
          'rank', g.rank_no, 'members', g.members, 'present', g.present_count, 'names', g.names) order by g.rank_no), '[]')
        from (
          select t.rank_no, t.present_count, count(*) as members,
                 coalesce(jsonb_agg(st.name order by st.name) filter (where st.rank_name_public), '[]') as names
            from attendance_private.student_totals(v_from, v_to) t join public.students st on st.id = t.student_id
           where t.rank_no <= 3 group by t.rank_no, t.present_count) g) end
  );
end;
$$;

-- ---------------------------------------------------------
-- 4. 관리자용 함수
-- ---------------------------------------------------------

create or replace function public.att_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.attendance_admins where user_id = auth.uid());
$$;

-- 오늘의 출석 (날짜를 넣으면 지난 예배 조회)
create or replace function public.att_admin_today(p_date date default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.attendance_sessions; d date := coalesce(p_date, attendance_private.today()); v_seen timestamptz;
begin
  perform attendance_private.require_admin();
  if d = attendance_private.today() then s := attendance_private.today_session();
  else select * into s from public.attendance_sessions where service_date = d; end if;
  select tablet_seen_at into v_seen from public.attendance_settings where id = 1;
  return jsonb_build_object(
    'date', d, 'session_id', s.id, 'state', attendance_private.session_state(s),
    'opens_at', attendance_private.hhmm(s.opens_at), 'closes_at', attendance_private.hhmm(s.closes_at),
    'backup_qr_enabled', coalesce(s.backup_qr_enabled, false),
    'tablet_online', coalesce(v_seen > now() - interval '2 minutes', false),
    'students', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', st.id, 'name', st.name, 'group_id', st.group_id,
          'status', coalesce(r.status, 'none'), 'method', r.method,
          'checked_at', attendance_private.hhmm(r.checked_at)) order by st.name), '[]')
        from public.students st
        left join public.attendance_records r on r.student_id = st.id and r.session_id = s.id
       where s.id is not null and (r.student_id is not null
         or (st.is_active and st.registered_on <= d and s.finalized_at is null))),
    -- 아직 마감하지 않은 지난 예배
    'unclosed_dates', (
      select coalesce(jsonb_agg(service_date order by service_date), '[]') from public.attendance_sessions
       where service_date < attendance_private.today() and finalized_at is null and not is_rest)
  );
end;
$$;

-- 출석 직접 입력·정정. 마감 전 취소는 기록 삭제, 마감 후에는 결석으로 저장
create or replace function public.att_admin_set_record(p_session uuid, p_student uuid, p_present boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare s public.attendance_sessions;
begin
  perform attendance_private.require_admin();
  select * into s from public.attendance_sessions where id = p_session for update;
  if not found or s.is_rest then raise exception '출석을 입력할 수 있는 예배가 아닙니다.'; end if;
  if s.service_date > attendance_private.today() then raise exception '아직 지나지 않은 예배입니다.'; end if;
  if not p_present and s.finalized_at is null then
    delete from public.attendance_records where session_id = p_session and student_id = p_student;
    return;
  end if;
  insert into public.attendance_records (session_id, student_id, status, method, checked_at, edited_by)
  values (p_session, p_student, case when p_present then 'present' else 'absent' end, 'admin',
          case when p_present then now() end, auth.uid())
  on conflict (session_id, student_id) do update
    set status = excluded.status, method = 'admin', checked_at = excluded.checked_at, edited_by = excluded.edited_by
    where public.attendance_records.status <> excluded.status;
end;
$$;

-- 당일 종료 시각 변경
create or replace function public.att_admin_extend(p_session uuid, p_close_time time)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  update public.attendance_sessions
     set closes_at = (service_date + p_close_time) at time zone 'Asia/Seoul'
   where id = p_session and service_date = attendance_private.today() and finalized_at is null and not is_rest
     and (service_date + p_close_time) at time zone 'Asia/Seoul' > opens_at;
  if not found then raise exception '종료 시각을 바꿀 수 없습니다. 마감 여부와 시각을 확인해 주세요.'; end if;
end;
$$;

-- 출석 마감: 미출석 학생을 결석으로 확정
create or replace function public.att_admin_close(p_session uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.attendance_sessions; v_present integer; v_absent integer;
begin
  perform attendance_private.require_admin();
  select * into s from public.attendance_sessions where id = p_session for update;
  if not found or s.is_rest or s.finalized_at is not null or now() < s.opens_at then
    raise exception '마감할 수 있는 예배가 아닙니다.';
  end if;
  update public.attendance_sessions set finalized_at = now() where id = p_session;
  insert into public.attendance_records (session_id, student_id, status, method, edited_by)
  select p_session, st.id, 'absent', 'admin', auth.uid() from public.students st
   where st.is_active and st.registered_on <= s.service_date
  on conflict (session_id, student_id) do nothing;
  select count(*) filter (where status = 'present'), count(*) filter (where status = 'absent')
    into v_present, v_absent from public.attendance_records where session_id = p_session;
  return jsonb_build_object('present', v_present, 'absent', v_absent);
end;
$$;

-- 오늘만 예비 고정 QR 켜기·끄기
create or replace function public.att_admin_backup_today(p_session uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  update public.attendance_sessions set backup_qr_enabled = p_on
   where id = p_session and service_date = attendance_private.today() and finalized_at is null;
  if not found then raise exception '오늘 진행 중인 예배가 없습니다.'; end if;
end;
$$;

-- 학생 목록
create or replace function public.att_admin_students()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', st.id, 'student_no', st.student_no, 'name', st.name, 'group_id', st.group_id,
        'registered_on', st.registered_on, 'is_active', st.is_active, 'rank_name_public', st.rank_name_public,
        'must_change_pin', c.must_change) order by st.name), '[]')
      from public.students st left join public.student_credentials c on c.student_id = st.id);
end;
$$;

-- 학생 등록 (공통 초기 비밀번호로 시작)
create or replace function public.att_admin_add_student(
  p_name text, p_confirmed boolean, p_group uuid default null, p_rank_name_public boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid; v_no text; v_pin text;
begin
  perform attendance_private.require_admin();
  v_pin := attendance_private.initial_pin();
  if not coalesce(p_confirmed, false) then raise exception '참여 의사를 확인한 뒤 등록해 주세요.'; end if;
  loop
    v_no := 'S' || upper(encode(extensions.gen_random_bytes(4), 'hex'));
    exit when not exists (select 1 from public.students where student_no = v_no);
  end loop;
  insert into public.students (student_no, name, group_id, rank_name_public)
  values (v_no, btrim(p_name), p_group, coalesce(p_rank_name_public, false)) returning id into v_id;
  insert into public.student_credentials (student_id, pin_hash) values (v_id, attendance_private.hash_pin(v_pin));
  return jsonb_build_object('id', v_id, 'student_no', v_no);
exception when unique_violation then
  raise exception '같은 이름이 이미 있습니다. 이름 뒤에 A, B를 붙여 주세요.';
end;
$$;

-- 학생 정보 수정
create or replace function public.att_admin_update_student(
  p_id uuid, p_name text, p_group uuid, p_rank_name_public boolean, p_is_active boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  update public.students
     set name = btrim(p_name), group_id = p_group, rank_name_public = p_rank_name_public, is_active = p_is_active
   where id = p_id;
  if not found then raise exception '학생을 찾을 수 없습니다.'; end if;
exception when unique_violation then
  raise exception '같은 이름이 이미 있습니다. 이름 뒤에 A, B를 붙여 주세요.';
end;
$$;

-- 비밀번호 초기화 (공통 초기 비밀번호로 되돌림)
drop function if exists public.att_admin_reset_pin(uuid);
create or replace function public.att_admin_reset_pin(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  update public.student_credentials
     set pin_hash = attendance_private.hash_pin(attendance_private.initial_pin()), must_change = true, fail_count = 0, locked_until = null
   where student_id = p_id;
  if not found then raise exception '학생을 찾을 수 없습니다.'; end if;
end;
$$;

-- 학생 삭제 (출석 기록도 함께 삭제)
create or replace function public.att_admin_delete_student(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  delete from public.students where id = p_id;
end;
$$;

-- 그룹
create or replace function public.att_admin_groups()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'sort_order', g.sort_order,
        'members', (select count(*) from public.students st where st.group_id = g.id and st.is_active))
        order by g.sort_order, g.name), '[]')
      from public.attendance_groups g);
end;
$$;

create or replace function public.att_admin_save_group(p_id uuid, p_name text, p_sort_order integer default 0)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid := p_id;
begin
  perform attendance_private.require_admin();
  if p_id is null then
    insert into public.attendance_groups (name, sort_order) values (btrim(p_name), p_sort_order) returning id into v_id;
  else
    update public.attendance_groups set name = btrim(p_name), sort_order = p_sort_order where id = p_id;
    if not found then raise exception '그룹을 찾을 수 없습니다.'; end if;
  end if;
  return v_id;
exception when unique_violation then
  raise exception '같은 이름의 그룹이 이미 있습니다.';
end;
$$;

create or replace function public.att_admin_delete_group(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  delete from public.attendance_groups where id = p_id;
end;
$$;

-- 학년 올리기 (12월 마지막 예배 뒤 관리자가 직접 실행. 사용자 결정 2026-12-25)
-- 고3 학생은 청년부로 가므로 쉬는 중인 학생까지 출석 기록과 함께 삭제, 나머지는 한 학년씩 올림. 학년 없는 학생은 그대로
create or replace function public.att_admin_promote_grades()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_names text[] := array['중1', '중2', '중3', '고1', '고2', '고3'];
  v_ids uuid[];
  v_deleted integer;
  v_moved integer := 0;
  n integer;
begin
  perform attendance_private.require_admin();
  select array_agg(g.id order by array_position(v_names, g.name)) into v_ids
    from public.attendance_groups g where g.name = any (v_names);
  if coalesce(array_length(v_ids, 1), 0) <> 6 then
    raise exception '학년(중1~고3) 그룹이 모두 있어야 합니다.';
  end if;
  delete from public.students where group_id = v_ids[6];
  get diagnostics v_deleted = row_count;
  for i in reverse 5..1 loop
    update public.students set group_id = v_ids[i + 1] where group_id = v_ids[i];
    get diagnostics n = row_count;
    v_moved := v_moved + n;
  end loop;
  return jsonb_build_object('deleted', v_deleted, 'moved', v_moved);
end;
$$;

create or replace function public.att_admin_move_students(p_students uuid[], p_group uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  update public.students set group_id = p_group where id = any (p_students);
end;
$$;

-- 출석 통계 (그룹을 골라도 순위는 전체 기준)
create or replace function public.att_admin_stats(p_from date, p_to date, p_group uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_weeks integer; v_sessions jsonb; v_students jsonb; v_absent jsonb;
begin
  perform attendance_private.require_admin();
  select absent_weeks into v_weeks from public.attendance_settings where id = 1;

  select coalesce(jsonb_agg(jsonb_build_object('date', x.service_date, 'present', x.present, 'absent', x.absent)
           order by x.service_date), '[]') into v_sessions
    from (
      select s.service_date, count(st.id) filter (where r.status = 'present') as present,
             count(st.id) filter (where r.status = 'absent') as absent
        from public.attendance_sessions s
        left join public.attendance_records r on r.session_id = s.id
        left join public.students st on st.id = r.student_id and (p_group is null or st.group_id = p_group)
       where s.finalized_at is not null and not s.is_rest and s.service_date between p_from and p_to
       group by s.id) x;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', st.id, 'name', st.name, 'group_id', st.group_id, 'is_active', st.is_active, 'rank', t.rank_no,
           'present', t.present_count, 'absent', t.absent_count, 'last_present', t.last_present,
           'rate', round(100.0 * t.present_count / nullif(t.present_count + t.absent_count, 0)))
           order by t.rank_no nulls last, st.name), '[]') into v_students
    from attendance_private.admin_student_totals(p_from, p_to) t join public.students st on st.id = t.student_id
   where p_group is null or st.group_id = p_group;

  -- 연속 결석은 선택한 기간과 관계없이 최근 예배부터 셈
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'weeks', a.weeks)
           order by a.weeks desc, a.name), '[]') into v_absent
    from (
      select st.id, st.name, count(*) as weeks
        from public.students st
        join public.attendance_records r on r.student_id = st.id and r.status = 'absent'
        join public.attendance_sessions s on s.id = r.session_id and s.finalized_at is not null and not s.is_rest
       where st.is_active and (p_group is null or st.group_id = p_group)
         and s.service_date > coalesce((
           select max(s2.service_date) from public.attendance_records r2
             join public.attendance_sessions s2 on s2.id = r2.session_id and s2.finalized_at is not null and not s2.is_rest
            where r2.student_id = st.id and r2.status = 'present'), '-infinity'::date)
       group by st.id having count(*) >= v_weeks) a;

  return jsonb_build_object('sessions', v_sessions, 'students', v_students,
    'consecutive_absent', v_absent, 'absent_weeks', v_weeks,
    'perfect', (select count(*) from jsonb_array_elements(v_students) e
                 where (e ->> 'present')::integer > 0 and (e ->> 'absent')::integer = 0),
    'average_rate', (select round(100.0 * sum((e ->> 'present')::numeric)
                       / nullif(sum((e ->> 'present')::numeric + (e ->> 'absent')::numeric), 0))
                       from jsonb_array_elements(v_sessions) e));
end;
$$;

-- 학생 상세 (날짜별 기록)
create or replace function public.att_admin_student_detail(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  return (
    select jsonb_build_object('id', st.id, 'name', st.name, 'registered_on', st.registered_on,
      'records', (
        select coalesce(jsonb_agg(jsonb_build_object('session_id', s.id, 'date', s.service_date, 'status', r.status,
            'method', r.method, 'checked_at', attendance_private.hhmm(r.checked_at)) order by s.service_date desc), '[]')
          from public.attendance_records r join public.attendance_sessions s on s.id = r.session_id
         where r.student_id = st.id))
      from public.students st where st.id = p_id);
end;
$$;

-- 설정 조회
create or replace function public.att_admin_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  return (
    select to_jsonb(c) - 'id' - 'tablet_key_hash' - 'backup_qr_version'
      || jsonb_build_object('tablet_connected', c.tablet_key_hash is not null,
        'special_days', (
          select coalesce(jsonb_agg(jsonb_build_object('date', s.service_date, 'is_rest', s.is_rest,
              'opens_at', attendance_private.hhmm(s.opens_at), 'closes_at', attendance_private.hhmm(s.closes_at))
              order by s.service_date), '[]')
            from public.attendance_sessions s where s.is_special and s.service_date >= attendance_private.today()))
      from public.attendance_settings c where c.id = 1);
end;
$$;

-- 설정 저장 (바꿀 항목만 넣으면 됨). 이미 만들어진 오늘의 예배 시간은 바뀌지 않음
create or replace function public.att_admin_save_settings(p jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  update public.attendance_settings set
    service_weekday        = coalesce((p ->> 'service_weekday')::smallint, service_weekday),
    service_time           = coalesce((p ->> 'service_time')::time, service_time),
    open_time              = coalesce((p ->> 'open_time')::time, open_time),
    close_time             = coalesce((p ->> 'close_time')::time, close_time),
    rank_period            = coalesce(p ->> 'rank_period', rank_period),
    absent_weeks           = coalesce((p ->> 'absent_weeks')::smallint, absent_weeks),
    initial_pin            = coalesce(p ->> 'initial_pin', initial_pin),   -- 이후 등록·초기화부터 적용
    feature_student_status = coalesce((p ->> 'feature_student_status')::boolean, feature_student_status),
    feature_rank           = coalesce((p ->> 'feature_rank')::boolean, feature_rank),
    feature_admin_stats    = coalesce((p ->> 'feature_admin_stats')::boolean, feature_admin_stats),
    feature_groups         = coalesce((p ->> 'feature_groups')::boolean, feature_groups),
    feature_special_days   = coalesce((p ->> 'feature_special_days')::boolean, feature_special_days)
  where id = 1;
exception when check_violation then
  raise exception '설정 값을 확인해 주세요. 출석 시작은 종료보다 빨라야 하고, 초기 비밀번호는 숫자 6자리여야 합니다.';
end;
$$;

-- 특정일 시간 또는 출석 쉼
create or replace function public.att_admin_save_special_day(
  p_date date, p_is_rest boolean, p_open time default '10:00', p_close time default '12:00')
returns void language plpgsql volatile security definer set search_path = '' as $$
declare s public.attendance_sessions;
begin
  perform attendance_private.require_admin();
  if p_date < attendance_private.today() then raise exception '지난 날짜는 바꿀 수 없습니다.'; end if;
  if p_open >= p_close then raise exception '출석 시작은 종료보다 빨라야 합니다.'; end if;
  select * into s from public.attendance_sessions where service_date = p_date for update;
  if s.finalized_at is not null then raise exception '이미 마감한 예배입니다.'; end if;
  if p_is_rest and exists (select 1 from public.attendance_records where session_id = s.id) then
    raise exception '이미 출석한 학생이 있어 쉬는 날로 바꿀 수 없습니다.';
  end if;
  insert into public.attendance_sessions (service_date, opens_at, closes_at, is_rest, is_special)
  values (p_date, (p_date + p_open) at time zone 'Asia/Seoul', (p_date + p_close) at time zone 'Asia/Seoul', p_is_rest, true)
  on conflict (service_date) do update
    set opens_at = excluded.opens_at, closes_at = excluded.closes_at, is_rest = excluded.is_rest, is_special = true;
end;
$$;

create or replace function public.att_admin_delete_special_day(p_date date)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform attendance_private.require_admin();
  delete from public.attendance_sessions s
   where s.service_date = p_date and s.is_special and s.finalized_at is null
     and p_date >= attendance_private.today()
     and not exists (select 1 from public.attendance_records r where r.session_id = s.id);
  if not found then raise exception '삭제할 수 없는 날짜입니다. 출석 기록이 있는지 확인해 주세요.'; end if;
end;
$$;

-- 태블릿 연결 (새 키를 한 번만 돌려주고, 이전 태블릿은 끊김)
create or replace function public.att_admin_connect_tablet()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v_key text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  perform attendance_private.require_admin();
  update public.attendance_settings
     set tablet_key_hash = encode(extensions.digest(v_key, 'sha256'), 'hex'), tablet_seen_at = null where id = 1;
  return v_key;
end;
$$;

-- 예비 고정 QR 값 (p_renew = true 면 새로 만들고 이전 인쇄물은 무효)
create or replace function public.att_admin_backup_qr(p_renew boolean default false)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v integer;
begin
  perform attendance_private.require_admin();
  update public.attendance_settings
     set backup_qr_version = backup_qr_version + case when p_renew then 1 else 0 end
   where id = 1 returning backup_qr_version into v;
  return attendance_private.sign('backup|' || v);
end;
$$;

-- ---------------------------------------------------------
-- 5. 실행 권한
--    Supabase 는 새 함수를 자동으로 공개하므로, 모두 회수한 뒤 필요한 것만 허용
-- ---------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname, n.nspname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'attendance_private' or (n.nspname = 'public' and p.proname like 'att\_%')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then
      if f.proname in ('att_tablet_qr', 'att_start', 'att_check_in', 'att_change_pin', 'att_my_status') then
        execute format('grant execute on function %s to anon, authenticated', f.sig);
      else
        execute format('grant execute on function %s to authenticated', f.sig);
      end if;
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------
-- 6. 출석 관리자 등록 (이메일을 바꾸고 앞의 -- 를 지운 뒤 따로 실행)
-- ---------------------------------------------------------
-- insert into public.attendance_admins (user_id)
-- select id from auth.users where email = '관리자이메일@example.com'
-- on conflict do nothing;

-- ---------------------------------------------------------
-- 7. 공통 초기 비밀번호 저장 (000000 을 실제 값으로 바꾸고 앞의 -- 를 지운 뒤 따로 실행. 값을 넣은 채로 커밋하지 않기)
-- ---------------------------------------------------------
-- update public.attendance_settings set initial_pin = '000000' where id = 1;
