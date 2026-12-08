// =====================================================================
// 서버 모드: Supabase에 연결합니다. (config.js의 mode를 "server"로)
// 로그인은 Supabase Auth, 데이터는 db/schema.sql의 함수(rpc),
// 회사 만들기·로그인 계정 만들기는 Edge Function(gw-admin)이 처리합니다.
// =====================================================================

const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.1/+esm";

let client = null;
let currentUser = null;

export async function init(config, onProgress = () => {}) {
  if (!config.server.url || !config.server.publishableKey) {
    throw new Error("config.js에 서버 주소(url)와 공개 키(publishableKey)를 넣어주세요.");
  }
  onProgress("서버에 연결하고 있습니다.");
  const { createClient } = await import(SUPABASE_JS);
  client = createClient(config.server.url, config.server.publishableKey);
  const { data } = await client.auth.getSession();
  currentUser = data.session ? data.session.user.id : null;
  client.auth.onAuthStateChange((_event, session) => {
    currentUser = session ? session.user.id : null;
  });
}

export async function rpc(name, params = {}) {
  const { data, error } = await client.rpc(name, params);
  if (error) throw new Error(error.message || "처리 중 오류가 발생했습니다.");
  return data;
}

export function userId() {
  return currentUser;
}

export async function signIn(email, password) {
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    throw new Error(/invalid login/i.test(error.message) ? "이메일 또는 비밀번호가 맞지 않습니다." : error.message);
  }
  currentUser = data.user.id;
}

export async function signOut() {
  await client.auth.signOut();
  currentUser = null;
}

// gw-admin Edge Function: create_company(회사 만들기), create_login(구성원 로그인 계정 만들기)
export async function accountCall(action, body = {}) {
  const { data, error } = await client.functions.invoke("gw-admin", { body: { action, ...body } });
  if (error) {
    let message = error.message;
    try {
      const detail = await error.context.json();
      if (detail && detail.error) message = detail.error;
    } catch (parseError) {
      // 기본 메시지 사용
    }
    throw new Error(message);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}

export async function changePassword(password) {
  const { error } = await client.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

export async function demoUsers() {
  return [];
}

export function demoSignIn() {
  throw new Error("서버 모드에서는 이메일로 로그인합니다.");
}

export async function reset() {
  throw new Error("서버 모드에서는 쓰지 않는 기능입니다.");
}
