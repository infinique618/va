const SUPABASE_URL = "https://umzfjxrrotvwcmurzduz.supabase.co";
const SUPABASE_KEY = "sb_publishable_mhR9S6TkYfkI6k8ywXS4Ig_PsfWqX6H";
const PIN_KEY = "va_admin_pin";
const PALETTE = ["#2457c5", "#c2306f", "#0f7a5a", "#6a4de8", "#c2531b", "#0e7490", "#3f4a63", "#8a6a12", "#b4235a", "#1f7a8c", "#7a3fb0", "#a8551e"];

const loginCard = document.getElementById("loginCard");
const adminArea = document.getElementById("adminArea");
const loginForm = document.getElementById("loginForm");
const pinInput = document.getElementById("pinInput");
const memberBody = document.getElementById("memberBody");
const addForm = document.getElementById("addForm");
const addName = document.getElementById("addName");
const addColor = document.getElementById("addColor");
const addHire = document.getElementById("addHire");
const addDays = document.getElementById("addDays");
const policyForm = document.getElementById("policyForm");
const maxDaysInput = document.getElementById("maxDaysInput");
const yearBasisInput = document.getElementById("yearBasisInput");
const policySave = document.getElementById("policySave");
const policyHint = document.getElementById("policyHint");
const pinForm = document.getElementById("pinForm");
const lockButton = document.getElementById("lockButton");
const statusEl = document.getElementById("status");

let pin = "";
let members = [];
let policy = null;
let busy = false;

loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  login(pinInput.value, false);
});

addForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = addName.value.trim();
  if (!name) return;
  const days = parseDays(addDays.value);
  if (days === undefined) {
    setStatus("연차 일수는 0일부터 60일까지 숫자로 입력해주세요.", "error");
    return;
  }
  const ok = await saveMember(null, name, addColor.value, addHire.value || null, true, days, `${name}님을 추가했습니다.`);
  if (ok) {
    addName.value = "";
    addHire.value = "";
    addDays.value = "";
    addColor.value = nextColor();
  }
});

/* 연차 기준 설정 */

policyForm.addEventListener("input", syncPolicyForm);
policyForm.addEventListener("change", syncPolicyForm);

policyForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const draft = readPolicyForm();
  if (draft.maxDays === undefined) {
    setStatus("연차 일수는 0일부터 60일까지 숫자로 입력해주세요.", "error");
    return;
  }
  await run(async () => {
    policy = await rpc("vacation_admin_save_settings", {
      p_pin: pin,
      p_mode: "company",
      p_year_basis: draft.yearBasis,
      p_max_days: draft.maxDays,
      p_allow_advance: false,
    });
    renderPolicy();
    render();
    setStatus("연차 기준을 저장했습니다. 신청 페이지에 바로 반영됩니다.", "success");
  });
});

function readPolicyForm() {
  return {
    yearBasis: yearBasisInput.value,
    maxDays: parseDays(maxDaysInput.value, false),
  };
}

function renderPolicy() {
  if (!policy) return;
  maxDaysInput.value = String(policy.maxDays);
  yearBasisInput.value = policy.yearBasis;
  syncPolicyForm();
}

function syncPolicyForm() {
  const draft = readPolicyForm();
  const days = draft.maxDays === undefined ? "N" : draft.maxDays;
  if (draft.yearBasis === "hire") {
    policyHint.textContent = `입사일마다 연 ${days}일이 새로 생기고 1년 뒤 남은 연차가 소멸합니다. 입사일이 없는 사람은 1. 1.~12. 31. 기준으로 계산합니다. 사람마다 다르게 주려면 아래 인원 관리의 연차 일수에 입력하세요.`;
  } else {
    policyHint.textContent = `매년 1. 1.에 연 ${days}일이 생기고 12. 31.에 남은 연차가 소멸합니다. 사람마다 다르게 주려면 아래 인원 관리의 연차 일수에 입력하세요.`;
  }
  const same = policy && draft.yearBasis === policy.yearBasis && draft.maxDays === policy.maxDays;
  policySave.disabled = Boolean(same) || draft.maxDays === undefined;
}

// 빈 값은 null(기본값 사용), 0~60 정수가 아니면 undefined
function parseDays(value, allowEmpty = true) {
  const text = String(value ?? "").trim();
  if (!text) return allowEmpty ? null : undefined;
  const number = Number(text);
  return Number.isInteger(number) && number >= 0 && number <= 60 ? number : undefined;
}

pinForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const next = document.getElementById("newPin").value;
  const confirm = document.getElementById("newPin2").value;
  if (next.length < 6) {
    setStatus("새 비밀번호는 6자 이상으로 정해주세요.", "error");
    return;
  }
  if (next !== confirm) {
    setStatus("새 비밀번호와 확인이 다릅니다.", "error");
    return;
  }
  await run(async () => {
    await rpc("vacation_admin_change_pin", { p_pin: pin, p_new_pin: next });
    pin = next;
    remember(pin);
    pinForm.reset();
    setStatus("관리자 비밀번호를 바꿨습니다.", "success");
  });
});

lockButton.addEventListener("click", () => {
  pin = "";
  remember("");
  members = [];
  policy = null;
  memberBody.innerHTML = "";
  adminArea.hidden = true;
  loginCard.hidden = false;
  lockButton.hidden = true;
  pinInput.value = "";
  setStatus("잠갔습니다.", "");
});

const setupCard = document.getElementById("setupCard");
const setupForm = document.getElementById("setupForm");

setupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const next = document.getElementById("setupPin").value;
  const confirm = document.getElementById("setupPin2").value;
  if (next.length < 6) {
    setStatus("비밀번호는 6자 이상으로 정해주세요.", "error");
    return;
  }
  if (next !== confirm) {
    setStatus("비밀번호와 확인이 다릅니다.", "error");
    return;
  }
  await run(async () => {
    await rpc("vacation_admin_setup", { p_new_pin: next });
    setupCard.hidden = true;
    setupForm.reset();
  });
  if (setupCard.hidden) {
    await login(next, true);
    setStatus("관리자 비밀번호를 정하고 관리자 화면을 열었습니다.", "success");
  }
});

(async function init() {
  try {
    const state = await rpc("vacation_admin_status");
    if (!state || !state.configured) {
      setupCard.hidden = false;
      return;
    }
  } catch (error) {
    setStatus(error.message, "error");
  }
  loginCard.hidden = false;
  let saved = "";
  try {
    saved = window.sessionStorage.getItem(PIN_KEY) || "";
  } catch (error) {
    saved = "";
  }
  if (saved) login(saved, true);
})();

async function login(value, silent) {
  await run(async () => {
    const [list, settings] = await Promise.all([
      rpc("vacation_admin_list", { p_pin: value }),
      rpc("vacation_admin_settings", { p_pin: value }),
    ]);
    members = list;
    policy = settings;
    pin = value;
    remember(pin);
    loginCard.hidden = true;
    adminArea.hidden = false;
    lockButton.hidden = false;
    addColor.value = nextColor();
    renderPolicy();
    render();
    if (!silent) setStatus("관리자 화면을 열었습니다.", "success");
  }, silent);
}

async function saveMember(original, name, color, hire, active, days, message) {
  let ok = false;
  await run(async () => {
    members = await rpc("vacation_admin_save_member", {
      p_pin: pin,
      p_original: original,
      p_name: name,
      p_color: color,
      p_hire: hire,
      p_active: active,
      p_days: days,
    });
    render();
    setStatus(message, "success");
    ok = true;
  });
  return ok;
}

async function move(name, dir) {
  await run(async () => {
    members = await rpc("vacation_admin_move", { p_pin: pin, p_name: name, p_dir: dir });
    render();
    setStatus("순서를 바꿨습니다.", "success");
  });
}

async function run(task, silent = false) {
  if (busy) return;
  busy = true;
  try {
    await task();
  } catch (error) {
    if (silent) {
      remember("");
    } else {
      setStatus(error.message || "처리 중 오류가 발생했습니다.", "error");
    }
  } finally {
    busy = false;
  }
}

function render() {
  const defaultDays = policy ? policy.maxDays : "";
  addDays.placeholder = `기본 ${defaultDays}일`;
  const active = members.filter((member) => member.active);
  memberBody.innerHTML = members.map((member) => {
    const group = member.active ? active : [];
    const index = group.findIndex((item) => item.name === member.name);
    const upDisabled = !member.active || index <= 0 ? "disabled" : "";
    const downDisabled = !member.active || index === group.length - 1 ? "disabled" : "";
    return `
      <tr class="${member.active ? "" : "row-inactive"}" data-name="${escapeHtml(member.name)}">
        <td>
          <span class="order-buttons">
            <button class="icon-button" type="button" data-move="-1" aria-label="${escapeHtml(member.name)} 위로" ${upDisabled}>▲</button>
            <button class="icon-button" type="button" data-move="1" aria-label="${escapeHtml(member.name)} 아래로" ${downDisabled}>▼</button>
          </span>
        </td>
        <td><input class="text-input name-input" type="text" maxlength="20" value="${escapeHtml(member.name)}" aria-label="이름" /></td>
        <td><input class="color-input" type="color" value="${escapeHtml(member.color)}" aria-label="${escapeHtml(member.name)} 색상" /></td>
        <td><input class="text-input hire-input" type="date" value="${escapeHtml(member.hireDate || "")}" aria-label="${escapeHtml(member.name)} 입사일" /></td>
        <td class="days-col"><input class="text-input days-input" type="number" min="0" max="60" step="1" inputmode="numeric" value="${member.customDays === null || member.customDays === undefined ? "" : escapeHtml(member.customDays)}" placeholder="기본 ${escapeHtml(defaultDays)}일" aria-label="${escapeHtml(member.name)} 연차 일수" /></td>
        <td>${Number(member.periods) || 0}건</td>
        <td><span class="badge ${member.active ? "badge-on" : "badge-off"}">${member.active ? "재직 중" : "빠짐"}</span></td>
        <td>
          <span class="row-actions">
            <button class="ghost-button save-row" type="button" disabled>저장</button>
            ${member.active
              ? `<button class="danger-button toggle-row" type="button">빼기</button>`
              : `<button class="primary-button small toggle-row" type="button">다시 넣기</button>`}
          </span>
        </td>
      </tr>
    `;
  }).join("");

  memberBody.querySelectorAll("tr").forEach((row) => {
    const original = row.dataset.name;
    const member = members.find((item) => item.name === original);
    const nameInput = row.querySelector(".name-input");
    const colorInput = row.querySelector(".color-input");
    const hireInput = row.querySelector(".hire-input");
    const daysInput = row.querySelector(".days-input");
    const saveButton = row.querySelector(".save-row");
    const savedDays = member.customDays === null || member.customDays === undefined ? null : Number(member.customDays);
    const changed = () => {
      saveButton.disabled = nameInput.value.trim() === member.name
        && colorInput.value.toLowerCase() === member.color.toLowerCase()
        && hireInput.value === (member.hireDate || "")
        && parseDays(daysInput.value) === savedDays;
    };
    [nameInput, colorInput, hireInput, daysInput].forEach((input) => input.addEventListener("input", changed));

    saveButton.addEventListener("click", () => {
      const days = parseDays(daysInput.value);
      if (days === undefined) {
        setStatus("연차 일수는 0일부터 60일까지 숫자로 입력해주세요.", "error");
        return;
      }
      saveMember(original, nameInput.value.trim(), colorInput.value, hireInput.value || null, member.active, days, `${nameInput.value.trim()}님 정보를 저장했습니다.`);
    });
    row.querySelector(".toggle-row").addEventListener("click", () => {
      const next = !member.active;
      saveMember(original, member.name, member.color, member.hireDate || null, next, savedDays, next ? `${member.name}님을 다시 넣었습니다.` : `${member.name}님을 뺐습니다. 신청 페이지에서 보이지 않습니다.`);
    });
    row.querySelectorAll("[data-move]").forEach((button) => {
      button.addEventListener("click", () => move(original, Number(button.dataset.move)));
    });
  });
}

function nextColor() {
  const used = new Set(members.map((member) => member.color.toLowerCase()));
  return PALETTE.find((color) => !used.has(color)) || PALETTE[members.length % PALETTE.length];
}

function remember(value) {
  try {
    if (value) window.sessionStorage.setItem(PIN_KEY, value);
    else window.sessionStorage.removeItem(PIN_KEY);
  } catch (error) {
    // 저장소를 쓸 수 없으면 새로고침 시 다시 입력
  }
}

async function rpc(name, body = {}) {
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (error) {
    throw new Error("서버에 연결하지 못했습니다. 네트워크 상태를 확인해주세요.");
  }
  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }
  if (!response.ok) {
    throw new Error((data && data.message) || `요청이 실패했습니다. (${response.status})`);
  }
  return data;
}

function setStatus(message, type = "") {
  statusEl.textContent = message;
  statusEl.className = `status admin-status ${type}`.trim();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
  });
}
