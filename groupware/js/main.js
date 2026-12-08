// =====================================================================
// 앱 시작점: 연결 준비 → 로그인 확인 → 화면 틀(메뉴·본문) → 주소(#/모듈)에 맞는 모듈 표시
// =====================================================================

import { CONFIG } from "../config.js";
import { api, initBackend } from "./api.js";
import { MODULES } from "./modules.js";
import { esc, icon, toast, busy } from "./ui.js";

const app = document.getElementById("app");
const state = { boot: null, cleanup: null, renderId: 0 };

document.title = CONFIG.brand.productName;
applyAccent(CONFIG.brand.accent);
start();

async function start() {
  try {
    await initBackend((message) => {
      const text = document.getElementById("bootText");
      if (text) text.textContent = message;
    });
  } catch (error) {
    app.innerHTML = `<div class="boot"><p>${esc(error.message || "시작하지 못했습니다.")}</p></div>`;
    return;
  }
  window.addEventListener("hashchange", () => {
    if (state.boot) renderRoute();
  });
  await enter();
}

// 로그인 상태면 앱, 아니면 로그인 화면
async function enter() {
  if (!api.userId()) {
    renderLogin();
    return;
  }
  try {
    state.boot = await api.rpc("app_bootstrap");
  } catch (error) {
    await api.signOut();
    renderLogin(error.message);
    return;
  }
  renderShell();
  renderRoute();
}

/* 로그인 화면 */

async function renderLogin(message = "") {
  state.boot = null;
  const brand = `<div class="login-brand"><img src="${esc(CONFIG.brand.logo)}" alt="로고 자리" /><h1>${esc(CONFIG.brand.productName)}</h1></div>`;

  if (api.mode() === "demo") {
    const users = await api.demoUsers();
    app.innerHTML = `
      <div class="login"><div class="login-card">
        ${brand}
        <h2>데모 사용자 고르기</h2>
        <p class="login-desc">서버 없이 이 브라우저 안에서 돌아가는 데모입니다. 권한마다 보이는 메뉴와 할 수 있는 일이 다릅니다. 사람을 바꿔 가며 휴가 신청과 결재를 해 보세요.</p>
        ${message ? `<p class="notice error" style="margin-bottom:12px">${esc(message)}</p>` : ""}
        <div class="demo-users">
          ${users.map((user) => `
            <button class="demo-user" type="button" data-user="${esc(user.userId)}">
              <span class="avatar" style="width:36px;height:36px;font-size:14px">${esc(user.name.slice(0, 1))}</span>
              <span><strong>${esc(user.name)}</strong><small>${esc([user.department, user.position].filter(Boolean).join(" · "))}</small></span>
              <span class="badge ${user.role === "member" ? "" : `role-${esc(user.role)}`}">${esc(user.roleLabel)}</span>
            </button>`).join("")}
        </div>
        <div class="login-foot">
          <span>데이터는 이 브라우저에만 저장됩니다.</span>
          <button class="link-button" type="button" id="demoReset">데모 데이터 처음으로</button>
        </div>
      </div></div>`;
    app.querySelectorAll("[data-user]").forEach((button) => {
      button.addEventListener("click", () => {
        api.demoSignIn(button.dataset.user);
        if (!location.hash) location.hash = "#/home";
        enter();
      });
    });
    app.querySelector("#demoReset").addEventListener("click", async () => {
      await api.demoReset();
      location.reload();
    });
    return;
  }

  app.innerHTML = `
    <div class="login"><div class="login-card">
      ${brand}
      <div class="tabs" role="tablist">
        <button type="button" role="tab" aria-selected="true" data-tab="login">로그인</button>
        <button type="button" role="tab" aria-selected="false" data-tab="create">회사 만들기</button>
      </div>
      ${message ? `<p class="notice error" style="margin-bottom:12px">${esc(message)}</p>` : ""}
      <form class="form" id="loginForm">
        <label class="field"><span>이메일</span><input class="input" name="email" type="email" autocomplete="username" required /></label>
        <label class="field"><span>비밀번호</span><input class="input" name="password" type="password" autocomplete="current-password" required /></label>
        <button class="btn block" type="submit">로그인</button>
      </form>
      <form class="form" id="createForm" hidden>
        <p class="login-desc">처음 쓰는 회사라면 회사와 최고 관리자 계정을 만듭니다. 다른 구성원은 관리자 화면에서 추가합니다.</p>
        <label class="field"><span>회사 이름</span><input class="input" name="company" maxlength="60" required /></label>
        <label class="field"><span>이름</span><input class="input" name="name" maxlength="30" required /></label>
        <label class="field"><span>이메일</span><input class="input" name="email" type="email" autocomplete="username" required /></label>
        <label class="field"><span>비밀번호 (8자 이상)</span><input class="input" name="password" type="password" minlength="8" autocomplete="new-password" required /></label>
        <button class="btn block" type="submit">회사 만들기</button>
      </form>
    </div></div>`;

  const loginForm = app.querySelector("#loginForm");
  const createForm = app.querySelector("#createForm");
  app.querySelectorAll("[data-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      app.querySelectorAll("[data-tab]").forEach((item) => item.setAttribute("aria-selected", String(item === tab)));
      loginForm.hidden = tab.dataset.tab !== "login";
      createForm.hidden = tab.dataset.tab !== "create";
    });
  });
  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(loginForm);
    busy(loginForm.querySelector("button"), async () => {
      await api.signIn(form.get("email"), form.get("password"));
      if (!location.hash) location.hash = "#/home";
      await enter();
    });
  });
  createForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(createForm);
    busy(createForm.querySelector("button"), async () => {
      await api.accountCall("create_company", {
        company: form.get("company"), name: form.get("name"), email: form.get("email"), password: form.get("password"),
      });
      await api.signIn(form.get("email"), form.get("password"));
      location.hash = "#/admin";
      await enter();
    });
  });
}

/* 앱 화면 틀 */

function visibleModules() {
  const role = state.boot.me.role;
  return CONFIG.modules
    .filter((id) => MODULES[id] && !MODULES[id].hidden)
    .filter((id) => !MODULES[id].roles || MODULES[id].roles.includes(role));
}

function renderShell() {
  const { me, company } = state.boot;
  const ids = visibleModules();
  const navItem = (id) => {
    const mod = MODULES[id];
    return `<a href="#/${id}" data-nav="${id}" class="${mod.planned ? "planned" : ""}">${icon(mod.icon)}<span>${esc(mod.title)}</span>${mod.count ? `<span class="nav-count" data-count="${mod.count}" hidden></span>` : ""}</a>`;
  };
  app.innerHTML = `
    <div class="shell">
      <aside class="side">
        <div class="side-brand"><img src="${esc(CONFIG.brand.logo)}" alt="로고 자리" /><strong>${esc(CONFIG.brand.productName)}</strong></div>
        <div class="side-company">${esc(company.name)}</div>
        <nav class="nav" aria-label="메뉴">
          ${ids.filter((id) => !MODULES[id].planned && id !== "admin").map(navItem).join("")}
          ${ids.some((id) => MODULES[id].planned) ? `<p class="nav-label">준비 중</p>${ids.filter((id) => MODULES[id].planned).map(navItem).join("")}` : ""}
          ${ids.includes("admin") ? `<p class="nav-label">관리</p>${navItem("admin")}` : ""}
        </nav>
        <div class="side-user">
          <a href="#/profile">${esc(me.name)}</a>
          <small>${esc([me.department, me.roleLabel].filter(Boolean).join(" · "))}</small>
          <button class="btn ghost small" type="button" id="signOut">${api.mode() === "demo" ? "사람 바꾸기" : "로그아웃"}</button>
        </div>
      </aside>
      <main class="main" id="view"></main>
    </div>`;
  app.querySelector("#signOut").addEventListener("click", async () => {
    await api.signOut();
    location.hash = "";
    renderLogin();
  });
  updateCounts();
}

function updateCounts() {
  const counts = state.boot.counts || {};
  app.querySelectorAll("[data-count]").forEach((el) => {
    const value = Number(counts[el.dataset.count] || 0);
    el.textContent = String(value);
    el.hidden = value === 0;
  });
}

async function refreshCounts() {
  try {
    state.boot = await api.rpc("app_bootstrap");
    updateCounts();
  } catch (error) {
    // 다음 화면 이동 때 다시 시도
  }
}

/* 주소 → 모듈 */

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  return { id: parts[0] || "home", rest: parts.slice(1) };
}

async function renderRoute() {
  const route = parseRoute();
  const allowed = visibleModules().concat(["profile"]);
  const id = allowed.includes(route.id) ? route.id : "home";
  const mod = MODULES[id];
  const renderId = ++state.renderId;

  app.querySelectorAll("[data-nav]").forEach((link) => {
    link.classList.toggle("active", link.dataset.nav === id);
    if (link.dataset.nav === id) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });

  if (typeof state.cleanup === "function") state.cleanup();
  state.cleanup = null;
  const view = document.getElementById("view");
  view.innerHTML = `<div class="boot" style="min-height:40vh"><span class="spinner" aria-hidden="true"></span></div>`;

  try {
    const module = await mod.load();
    if (renderId !== state.renderId) return;
    const ctx = {
      id,
      title: mod.title,
      rest: route.rest,
      me: state.boot.me,
      company: state.boot.company,
      mode: api.mode(),
      api,
      config: CONFIG,
      go: (path) => { location.hash = path; },
      refreshCounts,
      header: (subtitle = "", actions = "") => `
        <div class="page-head">
          <div><h1>${esc(mod.title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ""}</div>
          <div class="page-actions">${api.mode() === "demo" ? '<span class="mode-badge">데모 모드</span>' : ""}${actions}</div>
        </div>`,
    };
    state.cleanup = await module.render(view, ctx);
  } catch (error) {
    if (renderId !== state.renderId) return;
    view.innerHTML = `<div class="card"><p class="notice error">${esc(error.message || "화면을 불러오지 못했습니다.")}</p></div>`;
    toast(error.message || "화면을 불러오지 못했습니다.", "error");
  }
}

function applyAccent(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return;
  const root = document.documentElement.style;
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const darker = `rgb(${Math.round(r * 0.88)}, ${Math.round(g * 0.88)}, ${Math.round(b * 0.88)})`;
  root.setProperty("--accent", hex);
  root.setProperty("--accent-ink", darker);
  root.setProperty("--accent-soft", `rgba(${r}, ${g}, ${b}, 0.14)`);
}
