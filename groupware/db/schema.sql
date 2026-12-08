-- =====================================================================
-- 그룹웨어 기본 틀 · 데이터베이스
--
-- 같은 파일을 두 곳에서 씁니다.
--   1) 실제 서버: Supabase SQL Editor에서 이 파일을 실행
--   2) 데모 모드: 브라우저 안 데이터베이스(PGlite)가 demo-prelude.sql 다음에 실행
--
-- 원칙
--   - 테이블에는 직접 읽고 쓰지 않습니다. 화면은 아래 "화면용 함수"만 부릅니다.
--   - 함수가 로그인한 사람(auth.uid())과 권한을 먼저 확인합니다.
--   - 규정(연차 일수 등)은 코드가 아니라 companies.settings 값으로 정합니다.
--   - 기본 대상은 소규모 사업장입니다. 법정 연차 계산은 넣지 않고 관리자가 정한 일수로 운영합니다.
--   - 모든 신청은 결재 엔진(documents, approval_steps)을 거칩니다.
--   - 중요한 변경은 audit_logs에 남깁니다.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. 공통 기반: 회사, 부서, 구성원
-- ---------------------------------------------------------------------

create table if not exists companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  -- 모듈별 설정. 예: {"leave": {"yearBasis": "calendar", "defaultDays": 12}}
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (company_id, name)
);

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid unique references auth.users(id) on delete set null,  -- 로그인 계정 (없으면 기록용 구성원)
  name text not null check (char_length(btrim(name)) between 1 and 30),
  email text,
  department_id uuid references departments(id) on delete set null,
  position text,                       -- 직급 (사원, 팀장 등)
  role text not null default 'member' check (role in ('owner', 'admin', 'manager', 'member')),
  hire_date date,                      -- 입사일 (관리자만 봄)
  leave_days int check (leave_days between 0 and 60),  -- 회사 기준일 때 개인 연차 일수 (비우면 기본 일수)
  active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists members_company_idx on members (company_id);


-- ---------------------------------------------------------------------
-- 2. 결재 엔진: 모든 신청 문서의 공통 틀
--    새 모듈(경비, 출장 등)은 documents.type을 하나 정하고 자기 테이블을 document_id로 연결합니다.
-- ---------------------------------------------------------------------

create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  doc_no bigint generated always as identity,
  type text not null,                  -- general(일반 기안), leave(휴가) ...
  title text not null,
  content jsonb not null default '{}'::jsonb,
  author_id uuid not null references members(id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'canceled')),
  current_step int,                    -- 지금 결재할 순서 (끝나면 null)
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists documents_company_idx on documents (company_id, created_at desc);
create index if not exists documents_author_idx on documents (author_id);

create table if not exists approval_steps (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id) on delete cascade,
  step_no int not null,
  approver_id uuid not null references members(id),
  status text not null default 'waiting' check (status in ('waiting', 'pending', 'approved', 'rejected', 'skipped')),
  comment text,
  acted_at timestamptz,
  unique (document_id, step_no)
);
create index if not exists approval_steps_approver_idx on approval_steps (approver_id, status);


-- ---------------------------------------------------------------------
-- 3. 근태·휴가 모듈
-- ---------------------------------------------------------------------

create table if not exists leave_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  document_id uuid not null unique references documents(id) on delete cascade,
  kind text not null check (kind in ('annual', 'half_am', 'half_pm', 'family', 'sick')),
  start_date date not null,
  end_date date not null,
  days numeric(4, 1) not null check (days > 0),
  dates date[] not null,               -- 실제로 쉬는 근무일 (겹침 확인용)
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'canceled')),
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists leave_requests_member_idx on leave_requests (member_id, start_date);

-- 공휴일: company_id가 비어 있으면 전국 공휴일, 있으면 그 회사만 쉬는 날(창립기념일 등)
create table if not exists holidays (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id) on delete cascade,
  date date not null,
  name text not null,
  unique nulls not distinct (company_id, date)
);


-- ---------------------------------------------------------------------
-- 4. 공통: 알림, 변경 기록 (5~8장: 캘린더, 게시판, 문서함, 경비 정산은 아래 화면용 함수 뒤에 있음)
-- ---------------------------------------------------------------------

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  title text not null,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_member_idx on notifications (member_id, created_at desc);

create table if not exists audit_logs (
  id bigint generated always as identity primary key,
  company_id uuid references companies(id) on delete cascade,
  actor_id uuid references members(id) on delete set null,
  action text not null,
  target text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_company_idx on audit_logs (company_id, created_at desc);


-- =====================================================================
-- 내부 함수 (화면에서 직접 부르지 않음)
-- =====================================================================

-- 오늘 날짜 (한국 시간)
create or replace function today() returns date
language sql stable
as $$ select (now() at time zone 'Asia/Seoul')::date $$;

-- 로그인한 구성원. 권한 목록을 주면 그 권한인지도 확인합니다.
create or replace function require_member(p_roles text[] default null) returns members
language plpgsql stable security definer set search_path = public
as $$
declare
  v members;
begin
  select * into v from members where user_id = auth.uid() and active;
  if not found then
    raise exception '로그인이 필요하거나 등록된 구성원이 아닙니다.';
  end if;
  if p_roles is not null and not (v.role = any (p_roles)) then
    raise exception '권한이 없습니다.';
  end if;
  return v;
end;
$$;

create or replace function log_action(p_company uuid, p_actor uuid, p_action text, p_target text, p_detail jsonb default '{}'::jsonb)
returns void
language sql security definer set search_path = public
as $$
  insert into audit_logs (company_id, actor_id, action, target, detail) values (p_company, p_actor, p_action, p_target, coalesce(p_detail, '{}'::jsonb));
$$;

create or replace function notify_member(p_company uuid, p_member uuid, p_title text, p_link text)
returns void
language sql security definer set search_path = public
as $$
  insert into notifications (company_id, member_id, title, link) values (p_company, p_member, p_title, p_link);
$$;

create or replace function role_label(p_role text) returns text
language sql immutable
as $$
  select case p_role when 'owner' then '최고 관리자' when 'admin' then '관리자' when 'manager' then '결재권자' else '구성원' end
$$;

create or replace function leave_kind_label(p_kind text) returns text
language sql immutable
as $$
  select case p_kind when 'annual' then '연차' when 'half_am' then '오전 반차' when 'half_pm' then '오후 반차'
                     when 'family' then '경조사' when 'sick' then '병가' else p_kind end
$$;

-- 연차에서 빠지는 종류인지
create or replace function leave_deducts(p_kind text) returns boolean
language sql immutable
as $$ select p_kind in ('annual', 'half_am', 'half_pm') $$;


-- ---------------------------------------------------------------------
-- 근무일 계산
-- ---------------------------------------------------------------------

create or replace function is_business_day(p_company uuid, d date) returns boolean
language sql stable set search_path = public
as $$
  select extract(isodow from d) < 6
     and not exists (select 1 from holidays h where h.date = d and (h.company_id is null or h.company_id = p_company));
$$;

-- 시작일부터 근무일 n일 (주말·공휴일 제외)
create or replace function business_dates(p_company uuid, p_start date, p_count int) returns date[]
language plpgsql stable set search_path = public
as $$
declare
  cur date := p_start;
  res date[] := '{}';
  guard int := 0;
begin
  while coalesce(array_length(res, 1), 0) < p_count loop
    if is_business_day(p_company, cur) then
      res := res || cur;
    end if;
    cur := cur + 1;
    guard := guard + 1;
    if guard > 400 then
      raise exception '날짜 계산 범위를 넘었습니다.';
    end if;
  end loop;
  return res;
end;
$$;


-- ---------------------------------------------------------------------
-- 연차 계산 (관리자가 정한 일수)
-- ---------------------------------------------------------------------

create or replace function months_between(p_from date, p_to date) returns int
language sql immutable
as $$
  select ((extract(year from p_to) - extract(year from p_from)) * 12
        + (extract(month from p_to) - extract(month from p_from))
        - case when extract(day from p_to) < extract(day from p_from) then 1 else 0 end)::int;
$$;

-- 입사 후 몇 번째 연차 기간인지 (연차 기간을 입사일 기준으로 할 때)
create or replace function leave_year_index(p_hire date, p_date date) returns int
language sql immutable
as $$
  select case when p_date < p_hire then -1 else floor(months_between(p_hire, p_date) / 12.0)::int end;
$$;

-- 입사일에서 n개월 뒤 같은 날 (없는 날이면 다음 달 1일)
create or replace function leave_month_mark(p_hire date, p_months int) returns date
language sql immutable
as $$
  select least(
    (date_trunc('month', p_hire) + make_interval(months => p_months))::date + (extract(day from p_hire)::int - 1),
    (date_trunc('month', p_hire) + make_interval(months => p_months + 1))::date
  );
$$;

-- 회사 연차 기준 (빠진 값은 기본값으로 채움)
--   yearBasis  : calendar(1. 1.~12. 31.) 또는 hire(입사일부터 1년)
--   defaultDays: 기본 연차 일수 (사람별로 members.leave_days를 넣으면 그 값)
create or replace function leave_policy(p_company uuid) returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object('yearBasis', 'calendar', 'defaultDays', 12)
         || coalesce((select settings -> 'leave' from companies where id = p_company), '{}'::jsonb);
$$;

-- 어떤 날짜가 속한 연차 기간. 입사일 기준인데 입사일 이전이면 b_start가 비어 있습니다.
drop function if exists leave_bucket(uuid, date, int, date);
create or replace function leave_bucket(p_company uuid, p_hire date, p_custom int, p_date date,
  out b_start date, out b_end date, out b_total numeric, out b_basis text)
language plpgsql stable security definer set search_path = public
as $$
declare
  pol jsonb := leave_policy(p_company);
  i int;
begin
  b_total := coalesce(p_custom, (pol ->> 'defaultDays')::int);
  if p_hire is not null and pol ->> 'yearBasis' = 'hire' then
    b_basis := 'hire';
    if p_date < p_hire then
      return;
    end if;
    i := leave_year_index(p_hire, p_date);
    b_start := leave_month_mark(p_hire, 12 * i);
    b_end := leave_month_mark(p_hire, 12 * (i + 1)) - 1;
    return;
  end if;
  b_basis := 'calendar';
  b_start := make_date(extract(year from p_date)::int, 1, 1);
  b_end := make_date(extract(year from p_date)::int, 12, 31);
end;
$$;

-- 기간 안에 쓰거나 신청한 연차 (승인 대기 포함)
create or replace function leave_used(p_member uuid, p_from date, p_to date) returns numeric
language sql stable security definer set search_path = public
as $$
  select coalesce(sum(days), 0) from leave_requests
  where member_id = p_member and status in ('pending', 'approved') and leave_deducts(kind)
    and start_date between p_from and p_to;
$$;

-- 구성원의 이번 연차 기간 현황
create or replace function leave_balance(p_member members) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  d date := greatest(today(), coalesce(p_member.hire_date, today()));
  b record;
  v_used numeric;
begin
  select * into b from leave_bucket(p_member.company_id, p_member.hire_date, p_member.leave_days, d);
  if b.b_start is null then
    return null;
  end if;
  v_used := leave_used(p_member.id, b.b_start, b.b_end);
  return jsonb_build_object(
    'start', b.b_start, 'end', b.b_end, 'basis', b.b_basis,
    'total', b.b_total, 'used', v_used, 'remaining', greatest(0, b.b_total - v_used)
  );
end;
$$;


-- ---------------------------------------------------------------------
-- 결재 엔진 내부
-- ---------------------------------------------------------------------

-- 문서 만들기: 결재선 확인 → 문서·결재 단계 저장 → 첫 결재자에게 알림
create or replace function create_document(p_me members, p_type text, p_title text, p_content jsonb, p_approvers uuid[])
returns documents
language plpgsql security definer set search_path = public
as $$
declare
  v_approvers uuid[] := coalesce(p_approvers, '{}');
  v_doc documents;
  v_count int;
  i int;
begin
  if (select count(distinct a) from unnest(v_approvers) a) <> coalesce(array_length(v_approvers, 1), 0) then
    raise exception '같은 결재자를 두 번 넣을 수 없습니다.';
  end if;
  if coalesce(array_length(v_approvers, 1), 0) > 5 then
    raise exception '결재자는 5명까지 지정할 수 있습니다.';
  end if;
  if p_me.id = any (v_approvers) then
    raise exception '본인은 결재자로 지정할 수 없습니다.';
  end if;
  select count(*) into v_count from members
  where id = any (v_approvers) and company_id = p_me.company_id and active and role in ('owner', 'admin', 'manager');
  if v_count <> coalesce(array_length(v_approvers, 1), 0) then
    raise exception '결재자는 같은 회사의 결재권자·관리자만 지정할 수 있습니다.';
  end if;

  if coalesce(array_length(v_approvers, 1), 0) = 0 then
    -- 결재자가 없으면 관리자 본인 문서만 바로 승인
    if p_me.role not in ('owner', 'admin') then
      raise exception '결재자를 한 명 이상 지정해주세요.';
    end if;
    insert into documents (company_id, type, title, content, author_id, status, current_step, decided_at)
    values (p_me.company_id, p_type, p_title, coalesce(p_content, '{}'), p_me.id, 'approved', null, now())
    returning * into v_doc;
  else
    insert into documents (company_id, type, title, content, author_id, status, current_step)
    values (p_me.company_id, p_type, p_title, coalesce(p_content, '{}'), p_me.id, 'pending', 1)
    returning * into v_doc;
    for i in 1 .. array_length(v_approvers, 1) loop
      insert into approval_steps (document_id, step_no, approver_id, status)
      values (v_doc.id, i, v_approvers[i], case when i = 1 then 'pending' else 'waiting' end);
    end loop;
    perform notify_member(p_me.company_id, v_approvers[1], format('%s님이 결재를 요청했습니다: %s', p_me.name, p_title), '#/approvals/' || v_doc.id);
  end if;

  perform log_action(p_me.company_id, p_me.id, 'document.create', v_doc.id::text, jsonb_build_object('type', p_type, 'title', p_title, 'status', v_doc.status));
  return v_doc;
end;
$$;

-- 모듈 연결 지점: 문서 결과(승인·반려·취소)를 각 모듈 데이터에 반영
-- 결재가 필요한 새 모듈을 만들면 여기에 한 줄을 추가합니다.
create or replace function on_document_decided(p_document uuid, p_status text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update leave_requests set status = p_status where document_id = p_document;
  update expense_claims set status = p_status where document_id = p_document;
end;
$$;

create or replace function can_view_document(p_me members, p_doc documents) returns boolean
language sql stable security definer set search_path = public
as $$
  select p_doc.company_id = p_me.company_id and (
    p_doc.author_id = p_me.id
    or p_me.role in ('owner', 'admin')
    or exists (select 1 from approval_steps s where s.document_id = p_doc.id and s.approver_id = p_me.id)
  );
$$;


-- =====================================================================
-- 화면용 함수 (rpc)
-- =====================================================================

-- 앱 시작: 나, 회사, 결재 대기·안 읽은 알림 수
create or replace function app_bootstrap() returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member();
begin
  return jsonb_build_object(
    'me', jsonb_build_object(
      'id', me.id, 'name', me.name, 'email', me.email, 'role', me.role, 'roleLabel', role_label(me.role),
      'position', me.position, 'department', (select name from departments where id = me.department_id)
    ),
    'company', (select jsonb_build_object('id', id, 'name', name) from companies where id = me.company_id),
    'counts', jsonb_build_object(
      'todo', (select count(*) from documents d join approval_steps s on s.document_id = d.id and s.step_no = d.current_step
               where d.status = 'pending' and s.approver_id = me.id),
      'unread', (select count(*) from notifications where member_id = me.id and read_at is null)
    )
  );
end;
$$;

-- 홈: 내 연차, 결재 대기, 알림, 30일 안 휴가자
create or replace function home_summary() returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member();
begin
  return jsonb_build_object(
    'leave', leave_balance(me),
    'todo', (select count(*) from documents d join approval_steps s on s.document_id = d.id and s.step_no = d.current_step
             where d.status = 'pending' and s.approver_id = me.id),
    'minePending', (select count(*) from documents where author_id = me.id and status = 'pending'),
    'notifications', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'link', link, 'read', read_at is not null, 'createdAt', created_at) order by created_at desc)
      from (select * from notifications where member_id = me.id order by created_at desc limit 6) n
    ), '[]'::jsonb),
    'teamLeaves', coalesce((
      select jsonb_agg(jsonb_build_object('name', m.name, 'department', dp.name, 'kind', leave_kind_label(l.kind),
                                          'start', l.start_date, 'end', l.end_date, 'days', l.days) order by l.start_date, m.name)
      from leave_requests l
      join members m on m.id = l.member_id
      left join departments dp on dp.id = m.department_id
      where l.company_id = me.company_id and l.status = 'approved'
        and l.end_date >= today() and l.start_date <= today() + 30
    ), '[]'::jsonb)
  );
end;
$$;

-- 근태·휴가: 내 연차 현황, 신청 내역, 결재자 후보
create or replace function leave_overview() returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member();
begin
  return jsonb_build_object(
    'balance', leave_balance(me),
    'kinds', jsonb_build_array(
      jsonb_build_object('value', 'annual', 'label', '연차', 'deducts', true),
      jsonb_build_object('value', 'half_am', 'label', '오전 반차', 'deducts', true),
      jsonb_build_object('value', 'half_pm', 'label', '오후 반차', 'deducts', true),
      jsonb_build_object('value', 'family', 'label', '경조사', 'deducts', false),
      jsonb_build_object('value', 'sick', 'label', '병가', 'deducts', false)
    ),
    'approvers', approver_candidates(me),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'documentId', l.document_id, 'kind', l.kind, 'kindLabel', leave_kind_label(l.kind),
                                          'start', l.start_date, 'end', l.end_date, 'days', l.days, 'status', l.status,
                                          'reason', l.reason, 'createdAt', l.created_at) order by l.start_date desc)
      from leave_requests l where l.member_id = me.id
    ), '[]'::jsonb),
    'canAutoApprove', me.role in ('owner', 'admin')
  );
end;
$$;

-- 휴가 신청. p_dry_run이면 확인만 하고 저장하지 않습니다(화면 미리보기용).
create or replace function leave_request(p_kind text, p_start date, p_days numeric default 1,
  p_approvers uuid[] default '{}', p_reason text default null, p_dry_run boolean default false)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  v_dates date[];
  v_days numeric;
  b record;
  v_used numeric;
  v_remaining numeric;
  v_doc documents;
  v_title text;
begin
  if p_kind is null or p_kind not in ('annual', 'half_am', 'half_pm', 'family', 'sick') then
    raise exception '휴가 종류가 올바르지 않습니다.';
  end if;
  if p_start is null then
    raise exception '시작일을 선택해주세요.';
  end if;

  if p_kind in ('half_am', 'half_pm') then
    if not is_business_day(me.company_id, p_start) then
      raise exception '반차는 근무일에만 쓸 수 있습니다.';
    end if;
    v_dates := array[p_start];
    v_days := 0.5;
  else
    if p_days is null or p_days <> trunc(p_days) or p_days < 1 or p_days > 60 then
      raise exception '일수는 1일부터 60일까지 정수로 입력해주세요.';
    end if;
    v_dates := business_dates(me.company_id, p_start, p_days::int);
    v_days := p_days;
  end if;

  if me.hire_date is not null and v_dates[1] < me.hire_date then
    raise exception '입사일 이전 날짜는 신청할 수 없습니다.';
  end if;
  if exists (select 1 from leave_requests l where l.member_id = me.id and l.status in ('pending', 'approved') and l.dates && v_dates) then
    raise exception '이미 신청한 휴가와 날짜가 겹칩니다.';
  end if;

  if leave_deducts(p_kind) then
    select * into b from leave_bucket(me.company_id, me.hire_date, me.leave_days, v_dates[1]);
    if b.b_start is null then
      raise exception '입사일 이전 날짜는 신청할 수 없습니다.';
    end if;
    v_used := leave_used(me.id, b.b_start, b.b_end);
    if v_used + v_days > b.b_total then
      raise exception '%~% 연차는 %일이고, 이미 %일을 쓰거나 신청했습니다. 남은 연차는 %일입니다.',
        to_char(b.b_start, 'YYYY.MM.DD'), to_char(b.b_end, 'YYYY.MM.DD'), b.b_total, v_used, greatest(0, b.b_total - v_used);
    end if;
    v_remaining := greatest(0, b.b_total - v_used - v_days);
  end if;

  if p_dry_run then
    return jsonb_build_object(
      'ok', true, 'start', v_dates[1], 'end', v_dates[array_length(v_dates, 1)], 'days', v_days,
      'remainingAfter', v_remaining
    );
  end if;

  v_title := format('%s %s (%s, %s일)', me.name, leave_kind_label(p_kind),
                    case when array_length(v_dates, 1) = 1 then to_char(v_dates[1], 'MM.DD')
                         else to_char(v_dates[1], 'MM.DD') || '~' || to_char(v_dates[array_length(v_dates, 1)], 'MM.DD') end,
                    v_days);
  v_doc := create_document(me, 'leave', v_title,
             jsonb_build_object('kind', p_kind, 'start', v_dates[1], 'end', v_dates[array_length(v_dates, 1)], 'days', v_days, 'reason', p_reason),
             p_approvers);
  insert into leave_requests (company_id, member_id, document_id, kind, start_date, end_date, days, dates, status, reason)
  values (me.company_id, me.id, v_doc.id, p_kind, v_dates[1], v_dates[array_length(v_dates, 1)], v_days, v_dates, v_doc.status, nullif(btrim(coalesce(p_reason, '')), ''));
  return jsonb_build_object('ok', true, 'documentId', v_doc.id, 'status', v_doc.status);
end;
$$;

-- 일반 기안 (품의서 등 자유 양식)
create or replace function document_create_general(p_title text, p_body text, p_approvers uuid[] default '{}')
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  v_doc documents;
begin
  if char_length(btrim(coalesce(p_title, ''))) < 1 or char_length(p_title) > 100 then
    raise exception '제목은 1자에서 100자 사이로 입력해주세요.';
  end if;
  v_doc := create_document(me, 'general', btrim(p_title), jsonb_build_object('body', coalesce(p_body, '')), p_approvers);
  return jsonb_build_object('ok', true, 'documentId', v_doc.id, 'status', v_doc.status);
end;
$$;

-- 결재함 목록: todo(결재할 문서), mine(올린 문서), done(처리한 문서), all(전체, 관리자)
create or replace function approvals_list(p_box text default 'todo') returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member();
begin
  if p_box = 'all' and me.role not in ('owner', 'admin') then
    raise exception '권한이 없습니다.';
  end if;
  return coalesce((
    select jsonb_agg(item order by (item ->> 'createdAt') desc)
    from (
      select jsonb_build_object(
        'id', d.id, 'docNo', d.doc_no, 'type', d.type, 'title', d.title, 'status', d.status,
        'author', a.name, 'createdAt', d.created_at, 'decidedAt', d.decided_at,
        'current', (select m.name from approval_steps s join members m on m.id = s.approver_id where s.document_id = d.id and s.step_no = d.current_step),
        'steps', (select count(*) from approval_steps s where s.document_id = d.id),
        'doneSteps', (select count(*) from approval_steps s where s.document_id = d.id and s.status = 'approved')
      ) as item
      from documents d join members a on a.id = d.author_id
      where d.company_id = me.company_id and (
        (p_box = 'todo' and d.status = 'pending' and exists (select 1 from approval_steps s where s.document_id = d.id and s.step_no = d.current_step and s.approver_id = me.id))
        or (p_box = 'mine' and d.author_id = me.id)
        or (p_box = 'done' and exists (select 1 from approval_steps s where s.document_id = d.id and s.approver_id = me.id and s.status in ('approved', 'rejected')))
        or (p_box = 'all')
      )
      order by d.created_at desc
      limit 200
    ) t
  ), '[]'::jsonb);
end;
$$;

-- 문서 상세
create or replace function document_detail(p_document uuid) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member();
  d documents;
begin
  select * into d from documents where id = p_document;
  if not found or not can_view_document(me, d) then
    raise exception '문서를 찾을 수 없거나 볼 권한이 없습니다.';
  end if;
  return jsonb_build_object(
    'id', d.id, 'docNo', d.doc_no, 'type', d.type, 'title', d.title, 'content', d.content, 'status', d.status,
    'createdAt', d.created_at, 'decidedAt', d.decided_at,
    'author', (select jsonb_build_object('name', m.name, 'position', m.position, 'department', dp.name)
               from members m left join departments dp on dp.id = m.department_id where m.id = d.author_id),
    'steps', coalesce((
      select jsonb_agg(jsonb_build_object('stepNo', s.step_no, 'name', m.name, 'position', m.position, 'status', s.status,
                                          'comment', s.comment, 'actedAt', s.acted_at) order by s.step_no)
      from approval_steps s join members m on m.id = s.approver_id where s.document_id = d.id
    ), '[]'::jsonb),
    'leave', (select jsonb_build_object('kind', kind, 'kindLabel', leave_kind_label(kind), 'start', start_date, 'end', end_date, 'days', days, 'reason', reason)
              from leave_requests where document_id = d.id),
    'expense', (select jsonb_build_object(
                  'claimId', c.id, 'title', c.title, 'total', c.total, 'status', c.status, 'paidAt', c.paid_at,
                  'items', coalesce((select jsonb_agg(jsonb_build_object('date', i.spent_on, 'category', i.category, 'description', i.description, 'amount', i.amount) order by i.sort_order)
                                     from expense_items i where i.claim_id = c.id), '[]'::jsonb),
                  'files', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'name', y.name, 'size', y.size) order by y.created_at)
                                     from files y where y.ref_type = 'expense' and y.ref_id = c.id), '[]'::jsonb),
                  'canMarkPaid', me.role in ('owner', 'admin') and c.status = 'approved' and c.paid_at is null)
                from expense_claims c where c.document_id = d.id),
    'canAct', d.status = 'pending' and exists (select 1 from approval_steps s where s.document_id = d.id and s.step_no = d.current_step and s.approver_id = me.id),
    'canCancel', (d.status = 'pending' and d.author_id = me.id) or (d.status in ('pending', 'approved') and me.role in ('owner', 'admin'))
  );
end;
$$;

-- 결재: approve(승인) 또는 reject(반려)
create or replace function document_act(p_document uuid, p_action text, p_comment text default null) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  d documents;
  s approval_steps;
  v_next approval_steps;
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
begin
  if p_action not in ('approve', 'reject') then
    raise exception '처리 방법이 올바르지 않습니다.';
  end if;
  select * into d from documents where id = p_document and company_id = me.company_id for update;
  if not found then
    raise exception '문서를 찾을 수 없습니다.';
  end if;
  if d.status <> 'pending' then
    raise exception '이미 처리된 문서입니다.';
  end if;
  select * into s from approval_steps where document_id = d.id and step_no = d.current_step;
  if s.approver_id <> me.id then
    raise exception '지금 결재할 차례가 아닙니다.';
  end if;
  if p_action = 'reject' and v_comment is null then
    raise exception '반려 사유를 입력해주세요.';
  end if;

  if p_action = 'approve' then
    update approval_steps set status = 'approved', comment = v_comment, acted_at = now() where id = s.id;
    select * into v_next from approval_steps where document_id = d.id and step_no = d.current_step + 1;
    if found then
      update approval_steps set status = 'pending' where id = v_next.id;
      update documents set current_step = v_next.step_no where id = d.id;
      perform notify_member(d.company_id, v_next.approver_id, format('결재 요청: %s', d.title), '#/approvals/' || d.id);
    else
      update documents set status = 'approved', current_step = null, decided_at = now() where id = d.id;
      perform on_document_decided(d.id, 'approved');
      perform notify_member(d.company_id, d.author_id, format('승인되었습니다: %s', d.title), '#/approvals/' || d.id);
    end if;
  else
    update approval_steps set status = 'rejected', comment = v_comment, acted_at = now() where id = s.id;
    update approval_steps set status = 'skipped' where document_id = d.id and status = 'waiting';
    update documents set status = 'rejected', current_step = null, decided_at = now() where id = d.id;
    perform on_document_decided(d.id, 'rejected');
    perform notify_member(d.company_id, d.author_id, format('반려되었습니다: %s', d.title), '#/approvals/' || d.id);
  end if;

  perform log_action(d.company_id, me.id, 'document.' || p_action, d.id::text, jsonb_build_object('title', d.title, 'comment', v_comment));
  return document_detail(d.id);
end;
$$;

-- 취소: 작성자는 진행 중 문서, 관리자는 진행 중·승인 문서
create or replace function document_cancel(p_document uuid) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  d documents;
begin
  select * into d from documents where id = p_document and company_id = me.company_id for update;
  if not found then
    raise exception '문서를 찾을 수 없습니다.';
  end if;
  if not ((d.status = 'pending' and d.author_id = me.id) or (d.status in ('pending', 'approved') and me.role in ('owner', 'admin'))) then
    raise exception '취소할 수 없는 문서입니다.';
  end if;
  update approval_steps set status = 'skipped' where document_id = d.id and status in ('waiting', 'pending');
  update documents set status = 'canceled', current_step = null, decided_at = now() where id = d.id;
  perform on_document_decided(d.id, 'canceled');
  if d.author_id <> me.id then
    perform notify_member(d.company_id, d.author_id, format('관리자가 취소했습니다: %s', d.title), '#/approvals/' || d.id);
  end if;
  perform log_action(d.company_id, me.id, 'document.cancel', d.id::text, jsonb_build_object('title', d.title, 'before', d.status));
  return document_detail(d.id);
end;
$$;

-- 조직도 (입사일 등 개인 정보는 빼고)
create or replace function directory() returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member();
begin
  return jsonb_build_object(
    'departments', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by sort_order, name)
      from departments where company_id = me.company_id
    ), '[]'::jsonb),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'email', email, 'position', position, 'role', role,
                                          'roleLabel', role_label(role), 'departmentId', department_id) order by sort_order, name)
      from members where company_id = me.company_id and active
    ), '[]'::jsonb)
  );
end;
$$;

-- 알림 읽음 (id를 비우면 모두)
create or replace function notifications_read(p_id uuid default null) returns void
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
begin
  update notifications set read_at = now()
  where member_id = me.id and read_at is null and (p_id is null or id = p_id);
end;
$$;


-- ---------------------------------------------------------------------
-- 관리자 화면용 (최고 관리자·관리자)
-- ---------------------------------------------------------------------

create or replace function admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
begin
  return jsonb_build_object(
    'company', (select jsonb_build_object('id', id, 'name', name) from companies where id = me.company_id),
    'policy', leave_policy(me.company_id),
    'departments', coalesce((
      select jsonb_agg(jsonb_build_object('id', dp.id, 'name', dp.name, 'sortOrder', dp.sort_order,
                                          'count', (select count(*) from members m where m.department_id = dp.id and m.active)) order by dp.sort_order, dp.name)
      from departments dp where dp.company_id = me.company_id
    ), '[]'::jsonb),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'email', m.email, 'departmentId', m.department_id, 'position', m.position,
        'role', m.role, 'roleLabel', role_label(m.role), 'hireDate', m.hire_date, 'leaveDays', m.leave_days,
        'active', m.active, 'hasLogin', m.user_id is not null, 'balance', case when m.active then leave_balance(m) end
      ) order by m.active desc, m.sort_order, m.name)
      from members m where m.company_id = me.company_id
    ), '[]'::jsonb),
    'holidays', coalesce((
      select jsonb_agg(jsonb_build_object('date', date, 'name', name) order by date)
      from holidays where company_id = me.company_id
    ), '[]'::jsonb),
    'logs', coalesce((
      select jsonb_agg(jsonb_build_object('action', l.action, 'target', l.target, 'detail', l.detail, 'actor', m.name, 'createdAt', l.created_at) order by l.created_at desc)
      from (select * from audit_logs where company_id = me.company_id order by created_at desc limit 50) l
      left join members m on m.id = l.actor_id
    ), '[]'::jsonb),
    'myRole', me.role
  );
end;
$$;

create or replace function admin_save_company(p_name text) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
begin
  if char_length(btrim(coalesce(p_name, ''))) < 1 or char_length(p_name) > 60 then
    raise exception '회사 이름은 1자에서 60자 사이로 입력해주세요.';
  end if;
  update companies set name = btrim(p_name) where id = me.company_id;
  perform log_action(me.company_id, me.id, 'company.update', me.company_id::text, jsonb_build_object('name', btrim(p_name)));
  return admin_overview();
end;
$$;

-- 연차 기준 저장: yearBasis(calendar·hire), defaultDays
create or replace function admin_save_leave_policy(p_policy jsonb) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
  v jsonb;
begin
  if p_policy ->> 'yearBasis' not in ('calendar', 'hire') then
    raise exception '연차 기간 기준이 올바르지 않습니다.';
  end if;
  if jsonb_typeof(p_policy -> 'defaultDays') <> 'number' or (p_policy ->> 'defaultDays')::numeric not between 0 and 60
     or (p_policy ->> 'defaultDays')::numeric <> trunc((p_policy ->> 'defaultDays')::numeric) then
    raise exception '기본 연차 일수는 0일부터 60일까지 정할 수 있습니다.';
  end if;
  v := jsonb_build_object('yearBasis', p_policy ->> 'yearBasis', 'defaultDays', (p_policy ->> 'defaultDays')::int);
  update companies set settings = jsonb_set(settings, '{leave}', v) where id = me.company_id;
  perform log_action(me.company_id, me.id, 'policy.leave', me.company_id::text, v);
  return admin_overview();
end;
$$;

-- 구성원 추가 (로그인 계정은 서버 모드에서 별도로 연결)
create or replace function admin_add_member(p_name text, p_email text, p_department uuid, p_position text,
  p_role text, p_hire date, p_leave_days int default null) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
  v_id uuid;
begin
  if char_length(btrim(coalesce(p_name, ''))) < 1 or char_length(p_name) > 30 then
    raise exception '이름은 1자에서 30자 사이로 입력해주세요.';
  end if;
  if p_role not in ('admin', 'manager', 'member') then
    raise exception '권한이 올바르지 않습니다.';
  end if;
  if p_role = 'admin' and me.role <> 'owner' then
    raise exception '관리자 권한은 최고 관리자만 줄 수 있습니다.';
  end if;
  if p_department is not null and not exists (select 1 from departments where id = p_department and company_id = me.company_id) then
    raise exception '부서를 찾을 수 없습니다.';
  end if;
  if p_leave_days is not null and p_leave_days not between 0 and 60 then
    raise exception '연차 일수는 0일부터 60일까지 정할 수 있습니다.';
  end if;
  insert into members (company_id, name, email, department_id, position, role, hire_date, leave_days, sort_order)
  values (me.company_id, btrim(p_name), nullif(lower(btrim(coalesce(p_email, ''))), ''), p_department, nullif(btrim(coalesce(p_position, '')), ''),
          p_role, p_hire, p_leave_days, coalesce((select max(sort_order) from members where company_id = me.company_id), 0) + 1)
  returning id into v_id;
  perform log_action(me.company_id, me.id, 'member.add', v_id::text, jsonb_build_object('name', btrim(p_name), 'role', p_role));
  return jsonb_build_object('id', v_id);
end;
$$;

-- 구성원 정보 수정. 재직 상태(p_active)는 여기서 바꾸지 않고 admin_set_member_active로만 바꿉니다.
create or replace function admin_save_member(p_id uuid, p_name text, p_email text, p_department uuid, p_position text,
  p_role text, p_hire date, p_leave_days int, p_active boolean default null) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
  t members;
begin
  select * into t from members where id = p_id and company_id = me.company_id;
  if not found then
    raise exception '구성원을 찾을 수 없습니다.';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) < 1 or char_length(p_name) > 30 then
    raise exception '이름은 1자에서 30자 사이로 입력해주세요.';
  end if;
  if p_role not in ('owner', 'admin', 'manager', 'member') then
    raise exception '권한이 올바르지 않습니다.';
  end if;
  if me.role <> 'owner' and (t.role in ('owner', 'admin') or p_role in ('owner', 'admin')) then
    raise exception '관리자 권한은 최고 관리자만 바꿀 수 있습니다.';
  end if;
  if t.id = me.id and p_role <> t.role then
    raise exception '본인의 권한은 바꿀 수 없습니다.';
  end if;
  if t.role = 'owner' and p_role <> 'owner'
     and (select count(*) from members where company_id = me.company_id and role = 'owner' and active) <= 1 then
    raise exception '최고 관리자는 한 명 이상 있어야 합니다.';
  end if;
  if p_department is not null and not exists (select 1 from departments where id = p_department and company_id = me.company_id) then
    raise exception '부서를 찾을 수 없습니다.';
  end if;
  if p_leave_days is not null and p_leave_days not between 0 and 60 then
    raise exception '연차 일수는 0일부터 60일까지 정할 수 있습니다.';
  end if;
  update members set name = btrim(p_name), email = nullif(lower(btrim(coalesce(p_email, ''))), ''), department_id = p_department,
         position = nullif(btrim(coalesce(p_position, '')), ''), role = p_role, hire_date = p_hire, leave_days = p_leave_days
  where id = t.id;
  perform log_action(me.company_id, me.id, 'member.update', t.id::text,
    jsonb_build_object('name', btrim(p_name), 'role', p_role,
                       'hireChanged', t.hire_date is distinct from p_hire, 'leaveDaysChanged', t.leave_days is distinct from p_leave_days));
  return admin_overview();
end;
$$;

-- 퇴사·재직 처리에 앞서 보여 줄 정보 (화면에서 한 번 더 확인할 때 씀)
create or replace function admin_member_status_info(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
  t members;
begin
  select * into t from members where id = p_id and company_id = me.company_id;
  if not found then
    raise exception '구성원을 찾을 수 없습니다.';
  end if;
  return jsonb_build_object(
    'name', t.name, 'active', t.active,
    'waitingApprovals', (select count(*) from documents d join approval_steps s on s.document_id = d.id and s.step_no = d.current_step
                         where d.status = 'pending' and s.approver_id = t.id),
    'ownPending', (select count(*) from documents where author_id = t.id and status = 'pending')
  );
end;
$$;

-- 퇴사 처리(p_active = false)와 재직 복귀(true). 기록은 지우지 않습니다.
create or replace function admin_set_member_active(p_id uuid, p_active boolean) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
  t members;
begin
  select * into t from members where id = p_id and company_id = me.company_id for update;
  if not found then
    raise exception '구성원을 찾을 수 없습니다.';
  end if;
  if p_active is null or t.active = p_active then
    raise exception '이미 %인 구성원입니다.', case when t.active then '재직 중' else '퇴사' end;
  end if;
  if t.id = me.id then
    raise exception '본인의 재직 상태는 바꿀 수 없습니다.';
  end if;
  if me.role <> 'owner' and t.role in ('owner', 'admin') then
    raise exception '관리자의 재직 상태는 최고 관리자만 바꿀 수 있습니다.';
  end if;
  if t.role = 'owner' and not p_active
     and (select count(*) from members where company_id = me.company_id and role = 'owner' and active) <= 1 then
    raise exception '최고 관리자는 한 명 이상 있어야 합니다.';
  end if;
  update members set active = p_active where id = t.id;
  perform log_action(me.company_id, me.id, case when p_active then 'member.rejoin' else 'member.resign' end, t.id::text,
                     jsonb_build_object('name', t.name));
  return admin_overview();
end;
$$;

create or replace function admin_save_department(p_id uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
begin
  if char_length(btrim(coalesce(p_name, ''))) < 1 or char_length(p_name) > 40 then
    raise exception '부서 이름은 1자에서 40자 사이로 입력해주세요.';
  end if;
  if exists (select 1 from departments where company_id = me.company_id and name = btrim(p_name) and id is distinct from p_id) then
    raise exception '같은 이름의 부서가 있습니다.';
  end if;
  if p_id is null then
    insert into departments (company_id, name, sort_order)
    values (me.company_id, btrim(p_name), coalesce((select max(sort_order) from departments where company_id = me.company_id), 0) + 1);
  else
    update departments set name = btrim(p_name) where id = p_id and company_id = me.company_id;
  end if;
  perform log_action(me.company_id, me.id, 'department.save', coalesce(p_id::text, 'new'), jsonb_build_object('name', btrim(p_name)));
  return admin_overview();
end;
$$;

create or replace function admin_delete_department(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
  v_name text;
begin
  delete from departments where id = p_id and company_id = me.company_id returning name into v_name;
  if v_name is null then
    raise exception '부서를 찾을 수 없습니다.';
  end if;
  perform log_action(me.company_id, me.id, 'department.delete', p_id::text, jsonb_build_object('name', v_name));
  return admin_overview();
end;
$$;

-- 회사 쉬는 날 (창립기념일 등). 전국 공휴일은 holidays에 company_id 없이 들어 있습니다.
create or replace function admin_save_holiday(p_date date, p_name text) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
begin
  if p_date is null or char_length(btrim(coalesce(p_name, ''))) < 1 then
    raise exception '날짜와 이름을 입력해주세요.';
  end if;
  insert into holidays (company_id, date, name) values (me.company_id, p_date, btrim(p_name))
  on conflict (company_id, date) do update set name = excluded.name;
  perform log_action(me.company_id, me.id, 'holiday.save', p_date::text, jsonb_build_object('name', btrim(p_name)));
  return admin_overview();
end;
$$;

create or replace function admin_delete_holiday(p_date date) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
begin
  delete from holidays where company_id = me.company_id and date = p_date;
  perform log_action(me.company_id, me.id, 'holiday.delete', p_date::text, '{}'::jsonb);
  return admin_overview();
end;
$$;

-- 서버 모드: 로그인 계정 연결 대상 확인 (gw-admin 함수가 관리자 토큰으로 호출)
create or replace function admin_login_target(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
  t members;
begin
  select * into t from members where id = p_member and company_id = me.company_id;
  if not found then
    raise exception '구성원을 찾을 수 없습니다.';
  end if;
  return jsonb_build_object('memberId', t.id, 'email', t.email, 'hasLogin', t.user_id is not null, 'companyId', t.company_id, 'actorId', me.id);
end;
$$;


-- ---------------------------------------------------------------------
-- 서버 전용 (gw-admin Edge Function이 service_role로만 호출)
-- ---------------------------------------------------------------------

-- 회사 만들기: 방금 만든 로그인 계정을 최고 관리자로 등록
create or replace function setup_company(p_user uuid, p_company text, p_name text, p_email text) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_company uuid;
  v_member uuid;
begin
  if exists (select 1 from members where user_id = p_user) then
    raise exception '이미 회사에 등록된 계정입니다.';
  end if;
  insert into companies (name, settings)
  values (btrim(p_company), jsonb_build_object('leave', jsonb_build_object('yearBasis', 'calendar', 'defaultDays', 12)))
  returning id into v_company;
  insert into members (company_id, user_id, name, email, role, sort_order)
  values (v_company, p_user, btrim(p_name), lower(btrim(p_email)), 'owner', 1)
  returning id into v_member;
  perform log_action(v_company, v_member, 'company.create', v_company::text, jsonb_build_object('name', btrim(p_company)));
  return jsonb_build_object('companyId', v_company, 'memberId', v_member);
end;
$$;

create or replace function link_member_login(p_member uuid, p_user uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public
as $$
declare
  t members;
begin
  update members set user_id = p_user where id = p_member and user_id is null returning * into t;
  if not found then
    raise exception '이미 로그인 계정이 있는 구성원입니다.';
  end if;
  perform log_action(t.company_id, p_actor, 'member.login', t.id::text, jsonb_build_object('name', t.name));
end;
$$;


-- =====================================================================
-- 5. 캘린더: 회사·부서·개인 일정 (승인된 휴가와 공휴일은 자동으로 함께 보임)
-- =====================================================================

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  author_id uuid not null references members(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  start_date date not null,
  end_date date not null,
  scope text not null default 'company' check (scope in ('company', 'department', 'private')),
  department_id uuid references departments(id) on delete cascade,
  memo text,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists events_company_idx on events (company_id, start_date);

create or replace function can_view_event(p_me members, e events) returns boolean
language sql stable
as $$
  select e.company_id = p_me.company_id and (
    e.scope = 'company'
    or (e.scope = 'department' and (p_me.role in ('owner', 'admin') or e.department_id is not distinct from p_me.department_id))
    or (e.scope = 'private' and e.author_id = p_me.id)
  );
$$;

-- 기간 안의 일정·승인된 휴가·공휴일
create or replace function calendar_range(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member();
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 100 then
    raise exception '기간이 올바르지 않습니다.';
  end if;
  return jsonb_build_object(
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'title', e.title, 'start', e.start_date, 'end', e.end_date, 'scope', e.scope,
        'department', dp.name, 'author', a.name, 'memo', e.memo,
        'canEdit', e.author_id = me.id or me.role in ('owner', 'admin')
      ) order by e.start_date, e.created_at)
      from events e join members a on a.id = e.author_id left join departments dp on dp.id = e.department_id
      where e.end_date >= p_from and e.start_date <= p_to and can_view_event(me, e)
    ), '[]'::jsonb),
    'leaves', coalesce((
      select jsonb_agg(jsonb_build_object('name', m.name, 'kind', leave_kind_label(l.kind), 'start', l.start_date, 'end', l.end_date, 'dates', l.dates)
                       order by l.start_date, m.name)
      from leave_requests l join members m on m.id = l.member_id
      where l.company_id = me.company_id and l.status = 'approved' and l.end_date >= p_from and l.start_date <= p_to
    ), '[]'::jsonb),
    'holidays', coalesce((
      select jsonb_agg(jsonb_build_object('date', h.date, 'name', h.name, 'company', h.company_id is not null) order by h.date)
      from holidays h where (h.company_id is null or h.company_id = me.company_id) and h.date between p_from and p_to
    ), '[]'::jsonb),
    'myDepartment', (select name from departments where id = me.department_id),
    'canCompany', me.role in ('owner', 'admin')
  );
end;
$$;

-- 일정 저장 (p_id가 비면 새로 만듦). 회사 일정은 관리자만, 부서 일정은 내 부서로.
create or replace function event_save(p_id uuid, p_title text, p_start date, p_end date, p_scope text, p_memo text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  e events;
  v_dept uuid;
begin
  if char_length(btrim(coalesce(p_title, ''))) < 1 or char_length(p_title) > 60 then
    raise exception '제목은 1자에서 60자 사이로 입력해주세요.';
  end if;
  if p_start is null or p_end is null or p_end < p_start then
    raise exception '날짜를 확인해주세요. 끝나는 날은 시작일과 같거나 뒤여야 합니다.';
  end if;
  if p_scope not in ('company', 'department', 'private') then
    raise exception '공개 범위가 올바르지 않습니다.';
  end if;
  if p_scope = 'company' and me.role not in ('owner', 'admin') then
    raise exception '회사 전체 일정은 관리자만 등록할 수 있습니다.';
  end if;
  if p_scope = 'department' then
    if me.department_id is null then
      raise exception '부서가 없어 부서 일정을 만들 수 없습니다.';
    end if;
    v_dept := me.department_id;
  end if;

  if p_id is null then
    insert into events (company_id, author_id, title, start_date, end_date, scope, department_id, memo)
    values (me.company_id, me.id, btrim(p_title), p_start, p_end, p_scope, v_dept, nullif(btrim(coalesce(p_memo, '')), ''))
    returning * into e;
  else
    select * into e from events where id = p_id and company_id = me.company_id;
    if not found or not (e.author_id = me.id or me.role in ('owner', 'admin')) then
      raise exception '수정할 수 없는 일정입니다.';
    end if;
    update events set title = btrim(p_title), start_date = p_start, end_date = p_end, scope = p_scope,
           department_id = coalesce(v_dept, case when p_scope = 'department' then e.department_id end),
           memo = nullif(btrim(coalesce(p_memo, '')), '')
    where id = e.id returning * into e;
  end if;
  return jsonb_build_object('id', e.id);
end;
$$;

create or replace function event_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  e events;
begin
  select * into e from events where id = p_id and company_id = me.company_id;
  if not found or not (e.author_id = me.id or me.role in ('owner', 'admin')) then
    raise exception '삭제할 수 없는 일정입니다.';
  end if;
  delete from events where id = e.id;
end;
$$;


-- =====================================================================
-- 6. 공지·게시판: 공지(관리자, 상단 고정·필독 읽음 확인)와 자유 게시판, 댓글
-- =====================================================================

create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  author_id uuid not null references members(id) on delete cascade,
  kind text not null check (kind in ('notice', 'free')),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  body text not null default '' check (char_length(body) <= 20000),
  pinned boolean not null default false,
  required boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists posts_company_idx on posts (company_id, created_at desc);

create table if not exists post_reads (
  post_id uuid not null references posts(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (post_id, member_id)
);

create table if not exists post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  author_id uuid not null references members(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

-- 게시판 목록 (p_kind: notice, free, 비우면 전체)
create or replace function board_list(p_kind text default null) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member();
begin
  return jsonb_build_object(
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'kind', p.kind, 'title', p.title, 'author', a.name, 'createdAt', p.created_at,
        'pinned', p.pinned, 'required', p.required,
        'read', exists (select 1 from post_reads r where r.post_id = p.id and r.member_id = me.id) or p.author_id = me.id,
        'comments', (select count(*) from post_comments c where c.post_id = p.id)
      ) order by (p.kind = 'notice' and p.pinned) desc, p.created_at desc)
      from posts p join members a on a.id = p.author_id
      where p.company_id = me.company_id and (p_kind is null or p.kind = p_kind)
    ), '[]'::jsonb),
    'unreadRequired', (select count(*) from posts p where p.company_id = me.company_id and p.kind = 'notice' and p.required and p.author_id <> me.id
                       and not exists (select 1 from post_reads r where r.post_id = p.id and r.member_id = me.id)),
    'canNotice', me.role in ('owner', 'admin')
  );
end;
$$;

-- 글 보기 (읽음 표시)
create or replace function post_detail(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  p posts;
  v_admin boolean := me.role in ('owner', 'admin');
begin
  select * into p from posts where id = p_id and company_id = me.company_id;
  if not found then
    raise exception '글을 찾을 수 없습니다.';
  end if;
  insert into post_reads (post_id, member_id) values (p.id, me.id) on conflict do nothing;
  return jsonb_build_object(
    'id', p.id, 'kind', p.kind, 'title', p.title, 'body', p.body, 'pinned', p.pinned, 'required', p.required,
    'createdAt', p.created_at, 'updatedAt', p.updated_at,
    'author', (select name from members where id = p.author_id),
    'canEdit', p.author_id = me.id or v_admin,
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'author', a.name, 'body', c.body, 'createdAt', c.created_at,
                                          'canDelete', c.author_id = me.id or v_admin) order by c.created_at)
      from post_comments c join members a on a.id = c.author_id where c.post_id = p.id
    ), '[]'::jsonb),
    'reads', case when v_admin and p.kind = 'notice' then jsonb_build_object(
      'total', (select count(*) from members m where m.company_id = me.company_id and m.active and m.id <> p.author_id),
      'read', (select count(*) from post_reads r join members m on m.id = r.member_id
               where r.post_id = p.id and m.active and m.id <> p.author_id),
      'unread', coalesce((select jsonb_agg(m.name order by m.sort_order, m.name) from members m
                          where m.company_id = me.company_id and m.active and m.id <> p.author_id
                            and not exists (select 1 from post_reads r where r.post_id = p.id and r.member_id = m.id)), '[]'::jsonb)
    ) end
  );
end;
$$;

-- 글 저장 (p_id가 비면 새 글). 공지는 관리자만. 새 공지는 모두에게 알림.
create or replace function post_save(p_id uuid, p_kind text, p_title text, p_body text, p_pinned boolean default false, p_required boolean default false)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  p posts;
  v_notice boolean := p_kind = 'notice';
begin
  if p_kind not in ('notice', 'free') then
    raise exception '게시판 종류가 올바르지 않습니다.';
  end if;
  if v_notice and me.role not in ('owner', 'admin') then
    raise exception '공지는 관리자만 쓸 수 있습니다.';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) < 1 or char_length(p_title) > 100 then
    raise exception '제목은 1자에서 100자 사이로 입력해주세요.';
  end if;
  if char_length(coalesce(p_body, '')) > 20000 then
    raise exception '내용이 너무 깁니다.';
  end if;

  if p_id is null then
    insert into posts (company_id, author_id, kind, title, body, pinned, required)
    values (me.company_id, me.id, p_kind, btrim(p_title), coalesce(p_body, ''), v_notice and coalesce(p_pinned, false), v_notice and coalesce(p_required, false))
    returning * into p;
    if v_notice then
      insert into notifications (company_id, member_id, title, link)
      select me.company_id, m.id, format('%s공지: %s', case when p.required then '필독 ' else '' end, p.title), '#/board/' || p.id
      from members m where m.company_id = me.company_id and m.active and m.id <> me.id;
      perform log_action(me.company_id, me.id, 'post.notice', p.id::text, jsonb_build_object('title', p.title));
    end if;
  else
    select * into p from posts where id = p_id and company_id = me.company_id;
    if not found or not (p.author_id = me.id or me.role in ('owner', 'admin')) then
      raise exception '수정할 수 없는 글입니다.';
    end if;
    if p.kind <> p_kind and me.role not in ('owner', 'admin') then
      raise exception '게시판 종류는 관리자만 바꿀 수 있습니다.';
    end if;
    update posts set kind = p_kind, title = btrim(p_title), body = coalesce(p_body, ''),
           pinned = v_notice and coalesce(p_pinned, false), required = v_notice and coalesce(p_required, false), updated_at = now()
    where id = p.id returning * into p;
  end if;
  return jsonb_build_object('id', p.id);
end;
$$;

create or replace function post_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  p posts;
begin
  select * into p from posts where id = p_id and company_id = me.company_id;
  if not found or not (p.author_id = me.id or me.role in ('owner', 'admin')) then
    raise exception '삭제할 수 없는 글입니다.';
  end if;
  delete from posts where id = p.id;
  perform log_action(me.company_id, me.id, 'post.delete', p.id::text, jsonb_build_object('title', p.title));
end;
$$;

create or replace function comment_add(p_post uuid, p_body text) returns void
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  p posts;
begin
  select * into p from posts where id = p_post and company_id = me.company_id;
  if not found then
    raise exception '글을 찾을 수 없습니다.';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) < 1 or char_length(p_body) > 1000 then
    raise exception '댓글은 1자에서 1000자 사이로 입력해주세요.';
  end if;
  insert into post_comments (post_id, author_id, body) values (p.id, me.id, btrim(p_body));
  if p.author_id <> me.id then
    perform notify_member(me.company_id, p.author_id, format('%s님이 댓글을 남겼습니다: %s', me.name, p.title), '#/board/' || p.id);
  end if;
end;
$$;

create or replace function comment_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  c post_comments;
begin
  select c2.* into c from post_comments c2 join posts p on p.id = c2.post_id where c2.id = p_id and p.company_id = me.company_id;
  if not found or not (c.author_id = me.id or me.role in ('owner', 'admin')) then
    raise exception '삭제할 수 없는 댓글입니다.';
  end if;
  delete from post_comments where id = c.id;
end;
$$;


-- =====================================================================
-- 7. 문서함·첨부 파일 (파일 내용은 base64 글자로 저장. 서버 운영 시 Supabase Storage로 바꿀 자리)
-- =====================================================================

create table if not exists folders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  department_id uuid references departments(id) on delete cascade,  -- 비우면 전사 공개
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (company_id, name)
);

create table if not exists files (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  owner_id uuid references members(id) on delete set null,
  folder_id uuid references folders(id) on delete cascade,   -- 문서함 파일
  ref_type text,                                            -- 첨부 파일 (예: expense)
  ref_id uuid,
  name text not null check (char_length(name) between 1 and 200),
  mime text,
  size int not null check (size between 0 and 5242880),       -- 5MB까지
  data text not null,
  created_at timestamptz not null default now()
);
create index if not exists files_folder_idx on files (folder_id, created_at desc);
create index if not exists files_ref_idx on files (ref_type, ref_id);

create or replace function can_view_folder(p_me members, f folders) returns boolean
language sql stable
as $$
  select f.company_id = p_me.company_id
     and (f.department_id is null or p_me.role in ('owner', 'admin') or f.department_id = p_me.department_id);
$$;

-- 문서함: 볼 수 있는 폴더와 고른 폴더의 파일 목록(내용 제외)
create or replace function files_overview(p_folder uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member();
  v_admin boolean := me.role in ('owner', 'admin');
  f folders;
begin
  if p_folder is not null then
    select * into f from folders where id = p_folder;
    if not found or not can_view_folder(me, f) then
      f := null;
    end if;
  end if;
  if f.id is null then
    select * into f from folders x where can_view_folder(me, x) order by x.sort_order, x.name limit 1;
  end if;
  return jsonb_build_object(
    'folders', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'departmentId', x.department_id, 'department', dp.name,
                                          'count', (select count(*) from files y where y.folder_id = x.id)) order by x.sort_order, x.name)
      from folders x left join departments dp on dp.id = x.department_id where can_view_folder(me, x)
    ), '[]'::jsonb),
    'folderId', f.id,
    'files', coalesce((
      select jsonb_agg(jsonb_build_object('id', y.id, 'name', y.name, 'size', y.size, 'mime', y.mime, 'owner', o.name,
                                          'createdAt', y.created_at, 'canDelete', y.owner_id = me.id or v_admin) order by y.created_at desc)
      from files y left join members o on o.id = y.owner_id where y.folder_id = f.id
    ), '[]'::jsonb),
    'departments', case when v_admin then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by sort_order, name)
                                                   from departments where company_id = me.company_id), '[]'::jsonb) end,
    'canManage', v_admin
  );
end;
$$;

create or replace function file_upload(p_folder uuid, p_name text, p_mime text, p_size int, p_data text) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  f folders;
  v_id uuid;
begin
  select * into f from folders where id = p_folder;
  if not found or not can_view_folder(me, f) then
    raise exception '폴더를 찾을 수 없습니다.';
  end if;
  if p_size is null or p_size > 5242880 or char_length(coalesce(p_data, '')) > 7000000 then
    raise exception '파일은 5MB까지 올릴 수 있습니다.';
  end if;
  insert into files (company_id, owner_id, folder_id, name, mime, size, data)
  values (me.company_id, me.id, f.id, left(btrim(p_name), 200), p_mime, p_size, p_data)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

-- 파일 내려받기: 문서함 파일은 폴더를 볼 수 있으면, 경비 첨부는 신청자·결재자·관리자
create or replace function file_download(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member();
  y files;
  f folders;
  ok boolean := false;
begin
  select * into y from files where id = p_id and company_id = me.company_id;
  if not found then
    raise exception '파일을 찾을 수 없습니다.';
  end if;
  if y.folder_id is not null then
    select * into f from folders where id = y.folder_id;
    ok := can_view_folder(me, f);
  elsif y.ref_type = 'expense' then
    ok := me.role in ('owner', 'admin') or exists (
      select 1 from expense_claims c join documents d on d.id = c.document_id
      where c.id = y.ref_id and can_view_document(me, d));
  end if;
  if not ok then
    raise exception '파일을 볼 권한이 없습니다.';
  end if;
  return jsonb_build_object('name', y.name, 'mime', y.mime, 'data', y.data);
end;
$$;

create or replace function file_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  y files;
begin
  select * into y from files where id = p_id and company_id = me.company_id and folder_id is not null;
  if not found or not (y.owner_id = me.id or me.role in ('owner', 'admin')) then
    raise exception '삭제할 수 없는 파일입니다.';
  end if;
  delete from files where id = y.id;
  perform log_action(me.company_id, me.id, 'file.delete', y.id::text, jsonb_build_object('name', y.name));
end;
$$;

create or replace function folder_save(p_id uuid, p_name text, p_department uuid default null) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
  v_id uuid := p_id;
begin
  if char_length(btrim(coalesce(p_name, ''))) < 1 or char_length(p_name) > 40 then
    raise exception '폴더 이름은 1자에서 40자 사이로 입력해주세요.';
  end if;
  if p_department is not null and not exists (select 1 from departments where id = p_department and company_id = me.company_id) then
    raise exception '부서를 찾을 수 없습니다.';
  end if;
  if exists (select 1 from folders where company_id = me.company_id and name = btrim(p_name) and id is distinct from p_id) then
    raise exception '같은 이름의 폴더가 있습니다.';
  end if;
  if p_id is null then
    insert into folders (company_id, name, department_id, sort_order)
    values (me.company_id, btrim(p_name), p_department, coalesce((select max(sort_order) from folders where company_id = me.company_id), 0) + 1)
    returning id into v_id;
  else
    update folders set name = btrim(p_name), department_id = p_department where id = p_id and company_id = me.company_id;
  end if;
  perform log_action(me.company_id, me.id, 'folder.save', v_id::text, jsonb_build_object('name', btrim(p_name)));
  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function folder_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
  v_name text;
begin
  delete from folders where id = p_id and company_id = me.company_id returning name into v_name;
  if v_name is null then
    raise exception '폴더를 찾을 수 없습니다.';
  end if;
  perform log_action(me.company_id, me.id, 'folder.delete', p_id::text, jsonb_build_object('name', v_name));
end;
$$;


-- =====================================================================
-- 8. 경비 정산: 지출 항목 + 영수증 → 결재 → 승인 후 관리자가 지급 완료 처리
-- =====================================================================

create table if not exists expense_claims (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  document_id uuid not null unique references documents(id) on delete cascade,
  title text not null,
  total numeric(12, 0) not null check (total > 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'canceled')),
  paid_at timestamptz,
  paid_by uuid references members(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists expense_items (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references expense_claims(id) on delete cascade,
  spent_on date not null,
  category text not null,
  description text,
  amount numeric(12, 0) not null check (amount > 0),
  sort_order int not null default 0
);

-- 경비 항목 목록 (관리자가 경비 화면에서 바꿈)
create or replace function expense_categories(p_company uuid) returns jsonb
language sql stable security definer set search_path = public
as $$
  select coalesce((select settings -> 'expense' -> 'categories' from companies where id = p_company),
                  '["식대", "교통비", "소모품", "재료비", "기타"]'::jsonb);
$$;

-- 결재자 후보: 같은 부서 결재권자 → 관리자 → 최고 관리자 → 다른 부서 결재권자
create or replace function approver_candidates(p_me members) returns jsonb
language sql stable security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'position', m.position, 'department', dp.name, 'role', m.role) order by
           case when m.role = 'manager' and m.department_id is not distinct from p_me.department_id then 0
                when m.role = 'admin' then 1 when m.role = 'owner' then 2 else 3 end, m.name), '[]'::jsonb)
  from members m left join departments dp on dp.id = m.department_id
  where m.company_id = p_me.company_id and m.active and m.id <> p_me.id and m.role in ('owner', 'admin', 'manager');
$$;

create or replace function expense_overview() returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me members := require_member();
  v_admin boolean := me.role in ('owner', 'admin');
begin
  return jsonb_build_object(
    'categories', expense_categories(me.company_id),
    'approvers', approver_candidates(me),
    'canAutoApprove', v_admin,
    'isAdmin', v_admin,
    'mine', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'documentId', c.document_id, 'title', c.title, 'total', c.total, 'status', c.status,
                                          'paidAt', c.paid_at, 'createdAt', c.created_at,
                                          'items', (select count(*) from expense_items i where i.claim_id = c.id)) order by c.created_at desc)
      from expense_claims c where c.member_id = me.id
    ), '[]'::jsonb),
    'all', case when v_admin then coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'documentId', c.document_id, 'title', c.title, 'total', c.total, 'status', c.status,
                                          'paidAt', c.paid_at, 'createdAt', c.created_at, 'member', m.name) order by c.created_at desc)
      from expense_claims c join members m on m.id = c.member_id where c.company_id = me.company_id
    ), '[]'::jsonb) end
  );
end;
$$;

-- 경비 신청: p_items = [{"date": "2026-12-01", "category": "식대", "description": "...", "amount": 12000}, ...]
--           p_files = [{"name": "...", "mime": "...", "size": 1234, "data": "base64"}, ...]
create or replace function expense_request(p_title text, p_items jsonb, p_approvers uuid[] default '{}', p_files jsonb default '[]')
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member();
  v_categories jsonb := expense_categories(me.company_id);
  v_item jsonb;
  v_total numeric := 0;
  v_count int;
  v_amount numeric;
  v_date date;
  v_title text;
  v_doc documents;
  v_claim uuid;
  v_file jsonb;
  i int := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception '지출 항목을 한 개 이상 입력해주세요.';
  end if;
  if jsonb_array_length(p_items) > 30 then
    raise exception '지출 항목은 30개까지 입력할 수 있습니다.';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    i := i + 1;
    begin
      v_date := (v_item ->> 'date')::date;
      v_amount := (v_item ->> 'amount')::numeric;
    exception when others then
      raise exception '%번째 항목의 날짜나 금액 형식이 올바르지 않습니다.', i;
    end;
    if v_date is null then
      raise exception '%번째 항목의 날짜를 입력해주세요.', i;
    end if;
    if v_amount is null or v_amount <= 0 or v_amount <> trunc(v_amount) or v_amount > 100000000 then
      raise exception '%번째 항목의 금액을 원 단위로 입력해주세요.', i;
    end if;
    if not (v_categories ? (v_item ->> 'category')) then
      raise exception '%번째 항목의 분류를 골라주세요.', i;
    end if;
    v_total := v_total + v_amount;
  end loop;
  v_count := jsonb_array_length(p_items);
  if p_files is not null and jsonb_typeof(p_files) = 'array' and jsonb_array_length(p_files) > 5 then
    raise exception '영수증은 5개까지 첨부할 수 있습니다.';
  end if;

  v_title := nullif(btrim(coalesce(p_title, '')), '');
  v_title := format('%s 경비 정산%s (%s원)', me.name, case when v_title is null then '' else ' · ' || v_title end, to_char(v_total, 'FM999,999,999,990'));
  v_doc := create_document(me, 'expense', v_title, jsonb_build_object('total', v_total, 'count', v_count), p_approvers);
  insert into expense_claims (company_id, member_id, document_id, title, total, status)
  values (me.company_id, me.id, v_doc.id, coalesce(nullif(btrim(coalesce(p_title, '')), ''), '경비 정산'), v_total, v_doc.status)
  returning id into v_claim;

  i := 0;
  for v_item in select value from jsonb_array_elements(p_items) loop
    i := i + 1;
    insert into expense_items (claim_id, spent_on, category, description, amount, sort_order)
    values (v_claim, (v_item ->> 'date')::date, v_item ->> 'category', nullif(left(btrim(coalesce(v_item ->> 'description', '')), 100), ''),
            (v_item ->> 'amount')::numeric, i);
  end loop;

  if p_files is not null and jsonb_typeof(p_files) = 'array' then
    for v_file in select value from jsonb_array_elements(p_files) loop
      if (v_file ->> 'size')::int > 3145728 then
        raise exception '영수증 파일은 하나에 3MB까지 올릴 수 있습니다.';
      end if;
      insert into files (company_id, owner_id, ref_type, ref_id, name, mime, size, data)
      values (me.company_id, me.id, 'expense', v_claim, left(v_file ->> 'name', 200), v_file ->> 'mime', (v_file ->> 'size')::int, v_file ->> 'data');
    end loop;
  end if;
  return jsonb_build_object('ok', true, 'documentId', v_doc.id, 'status', v_doc.status);
end;
$$;

-- 지급 완료 처리 (관리자, 승인된 정산만)
create or replace function expense_mark_paid(p_claim uuid) returns void
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
  c expense_claims;
begin
  select * into c from expense_claims where id = p_claim and company_id = me.company_id for update;
  if not found then
    raise exception '정산을 찾을 수 없습니다.';
  end if;
  if c.status <> 'approved' then
    raise exception '승인된 정산만 지급 완료로 바꿀 수 있습니다.';
  end if;
  if c.paid_at is not null then
    raise exception '이미 지급 완료된 정산입니다.';
  end if;
  update expense_claims set paid_at = now(), paid_by = me.id where id = c.id;
  perform notify_member(me.company_id, c.member_id, format('경비가 지급되었습니다: %s원', to_char(c.total, 'FM999,999,999,990')), '#/approvals/' || c.document_id);
  perform log_action(me.company_id, me.id, 'expense.paid', c.id::text, jsonb_build_object('title', c.title, 'total', c.total));
end;
$$;

-- 경비 분류 저장 (관리자)
create or replace function expense_save_categories(p_categories jsonb) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
  v jsonb;
begin
  if p_categories is null or jsonb_typeof(p_categories) <> 'array' or jsonb_array_length(p_categories) not between 1 and 20 then
    raise exception '분류는 1개부터 20개까지 정할 수 있습니다.';
  end if;
  select coalesce(jsonb_agg(distinct btrim(x)), '[]'::jsonb) into v
  from jsonb_array_elements_text(p_categories) x where char_length(btrim(x)) between 1 and 20;
  if jsonb_array_length(v) <> jsonb_array_length(p_categories) then
    raise exception '분류 이름은 1자에서 20자 사이로, 서로 다르게 입력해주세요.';
  end if;
  -- 입력한 순서 유지
  v := (select jsonb_agg(btrim(x) order by ord) from jsonb_array_elements_text(p_categories) with ordinality t(x, ord));
  update companies set settings = jsonb_set(settings, '{expense}', coalesce(settings -> 'expense', '{}'::jsonb) || jsonb_build_object('categories', v))
  where id = me.company_id;
  perform log_action(me.company_id, me.id, 'expense.categories', me.company_id::text, jsonb_build_object('categories', v));
  return v;
end;
$$;

-- =====================================================================
-- 권한: 테이블은 잠그고, 화면용 함수만 로그인한 사람에게 엽니다.
-- =====================================================================

alter table companies enable row level security;
alter table departments enable row level security;
alter table members enable row level security;
alter table documents enable row level security;
alter table approval_steps enable row level security;
alter table leave_requests enable row level security;
alter table holidays enable row level security;
alter table notifications enable row level security;
alter table audit_logs enable row level security;
alter table events enable row level security;
alter table posts enable row level security;
alter table post_reads enable row level security;
alter table post_comments enable row level security;
alter table folders enable row level security;
alter table files enable row level security;
alter table expense_claims enable row level security;
alter table expense_items enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant execute on function
  app_bootstrap(), home_summary(), leave_overview(),
  leave_request(text, date, numeric, uuid[], text, boolean),
  document_create_general(text, text, uuid[]),
  approvals_list(text), document_detail(uuid), document_act(uuid, text, text), document_cancel(uuid),
  directory(), notifications_read(uuid),
  admin_overview(), admin_save_company(text), admin_save_leave_policy(jsonb),
  admin_add_member(text, text, uuid, text, text, date, int),
  admin_save_member(uuid, text, text, uuid, text, text, date, int, boolean),
  admin_member_status_info(uuid), admin_set_member_active(uuid, boolean),
  admin_save_department(uuid, text), admin_delete_department(uuid),
  admin_save_holiday(date, text), admin_delete_holiday(date),
  admin_login_target(uuid),
  calendar_range(date, date), event_save(uuid, text, date, date, text, text), event_delete(uuid),
  board_list(text), post_detail(uuid), post_save(uuid, text, text, text, boolean, boolean), post_delete(uuid),
  comment_add(uuid, text), comment_delete(uuid),
  files_overview(uuid), file_upload(uuid, text, text, int, text), file_download(uuid), file_delete(uuid),
  folder_save(uuid, text, uuid), folder_delete(uuid),
  expense_overview(), expense_request(text, jsonb, uuid[], jsonb), expense_mark_paid(uuid), expense_save_categories(jsonb)
to authenticated;

grant execute on function setup_company(uuid, text, text, text), link_member_login(uuid, uuid, uuid) to service_role;


-- =====================================================================
-- 기본 데이터: 전국 공휴일 (해마다 추가 필요)
-- =====================================================================

insert into holidays (company_id, date, name) values
(null, '2025-01-01', '새해첫날'), (null, '2025-01-27', '설날 연휴'), (null, '2025-01-28', '설날 연휴'), (null, '2025-01-29', '설날'),
(null, '2025-01-30', '설날 연휴'), (null, '2025-03-01', '삼일절'), (null, '2025-03-03', '쉬는 날 삼일절'), (null, '2025-05-01', '노동절'),
(null, '2025-05-05', '어린이날·부처님오신날'), (null, '2025-05-06', '쉬는 날 어린이날'), (null, '2025-06-03', '대통령 선거'),
(null, '2025-06-06', '현충일'), (null, '2025-07-17', '제헌절'), (null, '2025-08-15', '광복절'), (null, '2025-10-03', '개천절'),
(null, '2025-10-05', '추석 연휴'), (null, '2025-10-06', '추석'), (null, '2025-10-07', '추석 연휴'), (null, '2025-10-08', '쉬는 날 추석 연휴'),
(null, '2025-10-09', '한글날'), (null, '2025-12-25', '크리스마스'),
(null, '2026-01-01', '새해첫날'), (null, '2026-02-16', '설날 연휴'), (null, '2026-02-17', '설날'), (null, '2026-02-18', '설날 연휴'),
(null, '2026-03-01', '삼일절'), (null, '2026-03-02', '쉬는 날 삼일절'), (null, '2026-05-01', '노동절'), (null, '2026-05-05', '어린이날'),
(null, '2026-05-24', '부처님오신날'), (null, '2026-05-25', '쉬는 날 부처님오신날'), (null, '2026-06-03', '지방선거일'),
(null, '2026-06-06', '현충일'), (null, '2026-07-17', '제헌절'), (null, '2026-08-15', '광복절'), (null, '2026-08-17', '쉬는 날 광복절'),
(null, '2026-09-24', '추석 연휴'), (null, '2026-09-25', '추석'), (null, '2026-09-26', '추석 연휴'), (null, '2026-10-03', '개천절'),
(null, '2026-10-05', '쉬는 날 개천절'), (null, '2026-10-09', '한글날'), (null, '2026-12-25', '크리스마스'),
(null, '2027-01-01', '새해첫날'), (null, '2027-02-07', '설날'), (null, '2027-02-08', '설날 연휴'), (null, '2027-02-09', '쉬는 날 설날'),
(null, '2027-03-01', '삼일절'), (null, '2027-05-01', '노동절'), (null, '2027-05-03', '쉬는 날 노동절'), (null, '2027-05-05', '어린이날'),
(null, '2027-05-13', '부처님오신날'), (null, '2027-06-06', '현충일'), (null, '2027-07-17', '제헌절'), (null, '2027-07-19', '쉬는 날 제헌절'),
(null, '2027-08-15', '광복절'), (null, '2027-08-16', '쉬는 날 광복절'), (null, '2027-09-14', '추석 연휴'), (null, '2027-09-15', '추석'),
(null, '2027-09-16', '추석 연휴'), (null, '2027-10-03', '개천절'), (null, '2027-10-04', '쉬는 날 개천절'), (null, '2027-10-09', '한글날'),
(null, '2027-10-11', '쉬는 날 한글날'), (null, '2027-12-25', '크리스마스'), (null, '2027-12-27', '쉬는 날 크리스마스'),
(null, '2028-01-01', '새해첫날'), (null, '2028-01-25', '설날 연휴'), (null, '2028-01-26', '설날'), (null, '2028-01-27', '설날 연휴'),
(null, '2028-03-01', '삼일절'), (null, '2028-05-01', '노동절'), (null, '2028-05-02', '부처님오신날'), (null, '2028-05-05', '어린이날'),
(null, '2028-06-06', '현충일'), (null, '2028-07-17', '제헌절'), (null, '2028-08-15', '광복절'), (null, '2028-10-02', '추석 연휴'),
(null, '2028-10-03', '추석·개천절'), (null, '2028-10-04', '추석 연휴'), (null, '2028-10-09', '한글날'), (null, '2028-12-25', '크리스마스')
on conflict do nothing;
