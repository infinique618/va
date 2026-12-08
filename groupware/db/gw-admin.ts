// =====================================================================
// Supabase Edge Function: gw-admin (서버 모드에서만 사용)
// 로그인 계정은 서버 관리자 키가 있어야 만들 수 있어서, 이 함수가 대신 만듭니다.
//
//   create_company : 회사 + 최고 관리자 계정 만들기 (로그인 화면의 "회사 만들기")
//   create_login   : 관리자가 추가한 구성원에게 로그인 계정 만들기
//
// 배포: Supabase 대시보드 → Edge Functions → 새 함수 이름 gw-admin → 이 파일 내용 붙여넣기
//       "Verify JWT"는 끄기 (함수 안에서 직접 확인합니다)
// =====================================================================

import { createClient } from "npm:@supabase/supabase-js@2.119.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST로 요청해주세요." }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: Record<string, string>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "요청 형식이 올바르지 않습니다." }, 400);
  }

  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  if (body.action === "create_company") {
    const company = String(body.company || "").trim();
    const name = String(body.name || "").trim();
    if (!company || company.length > 60) return json({ error: "회사 이름은 1자에서 60자 사이로 입력해주세요." }, 400);
    if (!name || name.length > 30) return json({ error: "이름은 1자에서 30자 사이로 입력해주세요." }, 400);
    if (!validEmail) return json({ error: "이메일 형식이 올바르지 않습니다." }, 400);
    if (password.length < 8) return json({ error: "비밀번호는 8자 이상으로 정해주세요." }, 400);

    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
    if (created.error) return json({ error: translate(created.error.message) }, 400);
    const setup = await admin.rpc("setup_company", { p_user: created.data.user.id, p_company: company, p_name: name, p_email: email });
    if (setup.error) {
      await admin.auth.admin.deleteUser(created.data.user.id);
      return json({ error: setup.error.message }, 400);
    }
    return json({ ok: true, ...setup.data });
  }

  if (body.action === "create_login") {
    // 요청한 사람이 그 회사의 관리자인지, 요청자 본인 권한으로 확인
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "로그인이 필요합니다." }, 401);
    const asCaller = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const target = await asCaller.rpc("admin_login_target", { p_member: body.memberId });
    if (target.error) return json({ error: target.error.message }, 403);
    if (target.data.hasLogin) return json({ error: "이미 로그인 계정이 있는 구성원입니다." }, 400);
    const loginEmail = email || String(target.data.email || "").toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginEmail)) return json({ error: "구성원 이메일을 먼저 입력해주세요." }, 400);
    if (password.length < 8) return json({ error: "비밀번호는 8자 이상으로 정해주세요." }, 400);

    const created = await admin.auth.admin.createUser({ email: loginEmail, password, email_confirm: true });
    if (created.error) return json({ error: translate(created.error.message) }, 400);
    const link = await admin.rpc("link_member_login", { p_member: body.memberId, p_user: created.data.user.id, p_actor: target.data.actorId });
    if (link.error) {
      await admin.auth.admin.deleteUser(created.data.user.id);
      return json({ error: link.error.message }, 400);
    }
    return json({ ok: true });
  }

  return json({ error: "알 수 없는 요청입니다." }, 400);
});

function translate(message: string) {
  if (/already been registered|already exists/i.test(message)) return "이미 가입된 이메일입니다.";
  if (/password/i.test(message)) return "비밀번호 조건을 확인해주세요.";
  return message;
}
