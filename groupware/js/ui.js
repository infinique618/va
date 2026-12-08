// =====================================================================
// 공통 화면 도구: 글자 처리, 날짜·숫자 표기, 배지, 알림 메시지, 확인 창, 아이콘
// =====================================================================

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

// "2026-12-08" → "12. 8.(화)"
export function shortDate(value) {
  if (!value) return "";
  const [y, m, d] = String(value).slice(0, 10).split("-").map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return `${m}. ${d}.(${WEEKDAYS[day]})`;
}

// "2026-12-08" → "2026. 12. 8."
export function fullDate(value) {
  if (!value) return "";
  const [y, m, d] = String(value).slice(0, 10).split("-").map(Number);
  return `${y}. ${m}. ${d}.`;
}

export function dateRange(start, end) {
  if (!start) return "";
  if (!end || String(start).slice(0, 10) === String(end).slice(0, 10)) return shortDate(start);
  return `${shortDate(start)}~${shortDate(end)}`;
}

// 타임스탬프 → "12. 8. 14:05"
export function dateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getMonth() + 1}. ${date.getDate()}. ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function days(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "";
  return `${Number.isInteger(number) ? number : number.toFixed(1)}일`;
}

export function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const STATUS = {
  pending: "진행 중",
  approved: "승인",
  rejected: "반려",
  canceled: "취소",
  waiting: "대기",
  skipped: "건너뜀",
};

export function statusBadge(status) {
  return `<span class="badge ${esc(status)}">${esc(STATUS[status] || status)}</span>`;
}

export function roleBadge(role, label) {
  if (role === "member") return "";
  return `<span class="badge role-${esc(role)}">${esc(label)}</span>`;
}

export const DOC_TYPES = { leave: "휴가", general: "일반 기안", expense: "경비 정산" };

// 12345 → "12,345원"
export function won(value) {
  const number = Number(value);
  return Number.isFinite(number) ? `${number.toLocaleString("ko-KR")}원` : "";
}

// 바이트 → "12KB", "1.2MB"
export function bytes(value) {
  const n = Number(value) || 0;
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)}KB`;
  return `${(n / 1024 / 1024).toFixed(1)}MB`;
}

// 고른 파일을 서버에 보낼 형태로 읽기 {name, mime, size, data(base64)}
export function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, mime: file.type || "application/octet-stream", size: file.size, data: String(reader.result).split(",")[1] || "" });
    reader.onerror = () => reject(new Error(`"${file.name}" 파일을 읽지 못했습니다.`));
    reader.readAsDataURL(file);
  });
}

// base64 내용을 파일로 내려받기
export function downloadFile(name, mime, data) {
  const binary = atob(data || "");
  const buffer = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) buffer[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([buffer], { type: mime || "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function empty(text) {
  return `<p class="empty">${esc(text)}</p>`;
}

export function toast(message, type = "") {
  const stack = document.getElementById("toasts");
  const item = document.createElement("div");
  item.className = `toast ${type}`.trim();
  item.textContent = message;
  stack.appendChild(item);
  window.setTimeout(() => item.remove(), type === "error" ? 5200 : 3200);
}

// 실행 중 버튼을 잠그고 오류는 알림으로 보여 줍니다.
export async function busy(button, task) {
  if (button) button.disabled = true;
  try {
    return await task();
  } catch (error) {
    toast(error.message || "처리 중 오류가 발생했습니다.", "error");
    return undefined;
  } finally {
    if (button && button.isConnected) button.disabled = false;
  }
}

// 확인 창 (브라우저 기본 confirm 대신). details에 안내 문장 목록을 넣으면 아래에 함께 보여 줍니다.
export function confirmBox(message, okLabel = "확인", danger = false, details = []) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "modal";
    dialog.innerHTML = `
      <div class="modal-body">
        <p class="confirm-title">${esc(message)}</p>
        ${details.length ? `<ul class="plan-list confirm-list">${details.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""}
      </div>
      <div class="modal-foot">
        <button class="btn ghost" type="button" data-no>취소</button>
        <button class="btn ${danger ? "danger" : ""}" type="button" data-yes>${esc(okLabel)}</button>
      </div>`;
    document.body.appendChild(dialog);
    const done = (value) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    dialog.querySelector("[data-no]").addEventListener("click", () => done(false));
    dialog.querySelector("[data-yes]").addEventListener("click", () => done(true));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      done(false);
    });
    dialog.showModal();
  });
}

// 내용이 있는 모달. render(body, close)로 내용을 채웁니다.
export function openModal(title, html, onReady) {
  const dialog = document.createElement("dialog");
  dialog.className = "modal";
  dialog.innerHTML = `
    <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" type="button" data-close aria-label="닫기">${icon("close", 16)}</button></div>
    ${html}`;
  document.body.appendChild(dialog);
  const close = () => {
    dialog.close();
    dialog.remove();
  };
  dialog.querySelector("[data-close]").addEventListener("click", close);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });
  dialog.showModal();
  if (onReady) onReady(dialog, close);
  return close;
}

const ICONS = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  leave: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M9 15l2 2 4-4"/>',
  approval: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 14l2 2 4-4"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.5c2.6.2 4.3 1.9 5 5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  board: '<path d="M4 5h16v11H8l-4 4z"/><path d="M8 9h8M8 12h5"/>',
  booking: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 4v16M4 10h4"/>',
  expense: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>',
  files: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  bell: '<path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20a2 2 0 004 0"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  left: '<path d="M15 6l-6 6 6 6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  pin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
};

export function icon(name, size = 18) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}

// 결재선 고르기 (휴가 신청·일반 기안에서 같이 씀)
export function approverPicker(container, candidates, initial = []) {
  let chosen = initial.filter((id) => candidates.some((c) => c.id === id));
  const draw = () => {
    const left = candidates.filter((c) => !chosen.includes(c.id));
    container.innerHTML = `
      <div class="approver-pick">
        <select class="select" aria-label="결재자 고르기">
          <option value="">결재자 고르기</option>
          ${left.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} · ${esc([c.department, c.position].filter(Boolean).join(" "))}</option>`).join("")}
        </select>
        <button class="btn ghost" type="button" data-add ${left.length ? "" : "disabled"}>추가</button>
      </div>
      ${chosen.length ? `<ol class="approver-list" style="margin-top:8px">${chosen.map((id, index) => {
        const c = candidates.find((item) => item.id === id);
        return `<li>${esc(c.name)} <small>${esc([c.department, c.position].filter(Boolean).join(" "))}</small>
          <span class="tools">
            <button class="icon-btn" type="button" data-up="${index}" aria-label="앞으로" ${index === 0 ? "disabled" : ""}>${icon("up", 14)}</button>
            <button class="icon-btn" type="button" data-down="${index}" aria-label="뒤로" ${index === chosen.length - 1 ? "disabled" : ""}>${icon("down", 14)}</button>
            <button class="icon-btn" type="button" data-remove="${index}" aria-label="빼기">${icon("close", 14)}</button>
          </span></li>`;
      }).join("")}</ol>` : ""}`;
    const select = container.querySelector("select");
    container.querySelector("[data-add]").addEventListener("click", () => {
      if (!select.value) return;
      chosen.push(select.value);
      draw();
      container.dispatchEvent(new Event("change"));
    });
    container.querySelectorAll("[data-up],[data-down],[data-remove]").forEach((button) => {
      button.addEventListener("click", () => {
        const index = Number(button.dataset.up ?? button.dataset.down ?? button.dataset.remove);
        if (button.dataset.remove !== undefined) chosen.splice(index, 1);
        else {
          const to = button.dataset.up !== undefined ? index - 1 : index + 1;
          [chosen[index], chosen[to]] = [chosen[to], chosen[index]];
        }
        draw();
        container.dispatchEvent(new Event("change"));
      });
    });
  };
  draw();
  return { value: () => chosen.slice(), reset: () => { chosen = []; draw(); } };
}
