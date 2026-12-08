-- =====================================================================
-- 데모 모드 전용 함수 (실제 서버에서는 실행하지 않음)
-- =====================================================================

-- 로그인 화면의 "데모 사용자 고르기" 목록
create or replace function demo_users() returns jsonb
language sql stable security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'userId', m.user_id, 'name', m.name, 'role', m.role, 'roleLabel', role_label(m.role),
    'position', m.position, 'department', dp.name
  ) order by case m.role when 'owner' then 0 when 'admin' then 1 when 'manager' then 2 else 3 end, m.sort_order), '[]'::jsonb)
  from members m left join departments dp on dp.id = m.department_id
  where m.active and m.user_id is not null;
$$;

-- 관리자가 추가한 구성원에게 데모 로그인 계정을 붙입니다 (서버 모드의 gw-admin 함수 역할)
create or replace function demo_link_login(p_member uuid) returns void
language plpgsql security definer set search_path = public
as $$
declare
  me members := require_member(array['owner', 'admin']);
  v_user uuid := gen_random_uuid();
  t members;
begin
  select * into t from members where id = p_member and company_id = me.company_id and user_id is null;
  if not found then
    return;
  end if;
  insert into auth.users (id, email) values (v_user, t.email);
  perform link_member_login(t.id, v_user, me.id);
end;
$$;
