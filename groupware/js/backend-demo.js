// =====================================================================
// 데모 모드: 브라우저 안에서 실제 Postgres(PGlite)를 띄우고 db/*.sql을 그대로 실행합니다.
// 서버와 같은 함수(rpc)를 쓰므로 데모에서 확인한 동작이 서버에서도 같습니다.
// 데이터는 이 브라우저(IndexedDB)에만 저장됩니다.
// =====================================================================

const PGLITE_URL = "https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.5.17/dist/index.js";
// db/*.sql 구조를 바꾸면 끝 숫자를 올립니다. (이전 데모 데이터 대신 새로 만듦)
const STORE_NAME = "groupware-demo-v4";
const USER_KEY = "gw_demo_user";
const SQL_FILES = ["demo-prelude.sql", "schema.sql", "demo.sql", "seed.sql"];

let db = null;
let currentUser = null;
let queue = Promise.resolve();

export async function init(_config, onProgress = () => {}) {
  onProgress("데모 데이터베이스를 준비하고 있습니다.");
  const { PGlite } = await import(PGLITE_URL);
  try {
    db = new PGlite(`idb://${STORE_NAME}`);
    await db.waitReady;
  } catch (error) {
    // 저장소를 쓸 수 없는 환경(사생활 보호 창 등)에서는 새로고침하면 사라지는 메모리 모드로 실행
    db = new PGlite();
    await db.waitReady;
  }

  const ready = await db.query("select to_regclass('public.companies') is not null as ok");
  if (!ready.rows[0].ok) {
    onProgress("데모 회사를 만들고 있습니다.");
    for (const file of SQL_FILES) {
      const text = await fetch(new URL(`../db/${file}`, import.meta.url)).then((response) => {
        if (!response.ok) throw new Error(`${file}을 불러오지 못했습니다.`);
        return response.text();
      });
      await db.exec(text);
    }
  }

  try {
    currentUser = window.localStorage.getItem(USER_KEY) || null;
  } catch (error) {
    currentUser = null;
  }
}

export function rpc(name, params = {}) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) return Promise.reject(new Error("잘못된 함수 이름입니다."));
  const keys = Object.keys(params).filter((key) => params[key] !== undefined);
  if (keys.some((key) => !/^p_[a-z0-9_]+$/.test(key))) return Promise.reject(new Error("잘못된 입력 이름입니다."));

  // 한 번에 하나씩 실행 (로그인 사용자 설정이 섞이지 않게)
  const run = queue.then(async () => {
    const types = await argTypes(name);
    const args = keys.map((key, index) => `${key} => $${index + 1}`).join(", ");
    const values = keys.map((key) => toParam(params[key], types[key]));
    await db.query("select set_config('request.jwt.claims', $1, false)", [currentUser ? JSON.stringify({ sub: currentUser }) : ""]);
    try {
      const result = await db.query(`select public.${name}(${args}) as result`, values);
      return result.rows[0] ? result.rows[0].result : null;
    } catch (error) {
      throw new Error(cleanMessage(error.message));
    }
  });
  queue = run.catch(() => {});
  return run;
}

// 함수의 입력 형식(jsonb, uuid[] 등)을 한 번 읽어 두고, 값을 그 형식에 맞게 넘깁니다.
// 서버(supabase-js)는 배열을 JSON으로 보내고 서버가 형식에 맞게 바꿔 주므로 데모도 같게 맞춥니다.
const typeCache = new Map();
async function argTypes(name) {
  if (!typeCache.has(name)) {
    const result = await db.query(
      `select a.name, format_type(a.type, null) as type
         from pg_proc p
         cross join lateral unnest(p.proargnames[1:p.pronargs], p.proargtypes::oid[]) as a(name, type)
        where p.proname = $1 and p.pronamespace = 'public'::regnamespace`,
      [name],
    );
    typeCache.set(name, Object.fromEntries(result.rows.map((row) => [row.name, row.type])));
  }
  return typeCache.get(name);
}

function toParam(value, type = "") {
  if (value === null) return null;
  if (type === "jsonb" || type === "json") return JSON.stringify(value);
  if (Array.isArray(value)) return `{${value.map((item) => `"${String(item).replace(/["\\]/g, "\\$&")}"`).join(",")}}`;
  if (typeof value === "object") return JSON.stringify(value);
  return value;
}

function cleanMessage(message) {
  return String(message || "처리 중 오류가 발생했습니다.").replace(/^ERROR:\s*/, "");
}

export function userId() {
  return currentUser;
}

export async function demoUsers() {
  const saved = currentUser;
  currentUser = null;
  try {
    return await rpc("demo_users");
  } finally {
    currentUser = saved;
  }
}

export function demoSignIn(id) {
  currentUser = id;
  try {
    window.localStorage.setItem(USER_KEY, id);
  } catch (error) {
    // 저장소를 쓸 수 없으면 새로고침 시 다시 고름
  }
}

export function signOut() {
  currentUser = null;
  try {
    window.localStorage.removeItem(USER_KEY);
  } catch (error) {
    // 무시
  }
}

export async function reset() {
  signOut();
  try {
    await db.close();
  } catch (error) {
    // 무시
  }
  await new Promise((resolve) => {
    const request = window.indexedDB.deleteDatabase(`/pglite/${STORE_NAME}`);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}

export async function signIn() {
  throw new Error("데모 모드에서는 사용자를 골라서 들어갑니다.");
}

export async function accountCall(action) {
  throw new Error(`데모 모드에서는 쓰지 않는 기능입니다. (${action})`);
}

export async function changePassword() {
  throw new Error("데모 모드에서는 비밀번호가 없습니다.");
}
