// 캘린더: 월별 보기. 일정(회사·부서·개인), 승인된 휴가, 공휴일을 한 달력에 보여 줍니다.
// 날짜 칸을 누르면 그날 일정을 추가하고, 일정을 누르면 수정합니다. (회사 일정은 관리자만)
import { esc, busy, toast, confirmBox, openModal, icon, dateRange, todayKey, shortDate, empty } from "../js/ui.js";

const SCOPES = { company: "회사", department: "부서", private: "개인" };
const state = { year: null, month: null, show: { events: true, leaves: true } };

export async function render(el, ctx) {
  if (state.year === null) {
    const now = new Date();
    state.year = now.getFullYear();
    state.month = now.getMonth();
  }
  const first = new Date(state.year, state.month, 1);
  const gridStart = new Date(state.year, state.month, 1 - first.getDay());
  const lastDay = new Date(state.year, state.month + 1, 0);
  const cells = Math.ceil((first.getDay() + lastDay.getDate()) / 7) * 7;
  const gridEnd = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + cells - 1);
  const data = await ctx.api.rpc("calendar_range", { p_from: key(gridStart), p_to: key(gridEnd) });
  const holidays = Object.fromEntries(data.holidays.map((h) => [h.date, h]));
  const reload = () => render(el, ctx);

  el.innerHTML = `
    ${ctx.header("일정, 승인된 휴가, 공휴일을 한 달력에서 봅니다. 날짜를 누르면 일정을 추가합니다.", `<button class="btn" type="button" id="addEvent">${icon("plus", 16)}일정 추가</button>`)}
    <section class="card">
      <div class="cal-head">
        <div class="cal-nav">
          <button class="icon-btn" type="button" id="prev" aria-label="이전 달">${icon("left", 16)}</button>
          <h2>${state.year}년 ${state.month + 1}월</h2>
          <button class="icon-btn" type="button" id="next" aria-label="다음 달">${icon("right", 16)}</button>
          <button class="btn ghost small" type="button" id="today">오늘</button>
        </div>
        <div class="cal-filters">
          <label class="check"><input type="checkbox" data-show="events" ${state.show.events ? "checked" : ""} /><span>일정</span></label>
          <label class="check"><input type="checkbox" data-show="leaves" ${state.show.leaves ? "checked" : ""} /><span>휴가</span></label>
        </div>
      </div>
      <div class="cal-legend">
        <span><i class="cal-dot scope-company"></i>회사</span><span><i class="cal-dot scope-department"></i>부서</span>
        <span><i class="cal-dot scope-private"></i>개인</span><span><i class="cal-dot leave"></i>휴가</span>
      </div>
      <div class="cal-grid cal-week" aria-hidden="true"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div>
      <div class="cal-grid" id="calGrid"></div>
      <div class="cal-agenda" id="calAgenda"></div>
    </section>`;

  const grid = el.querySelector("#calGrid");
  const today = todayKey();
  const itemsOf = (k) => {
    const events = state.show.events ? data.events.filter((e) => e.start <= k && k <= e.end) : [];
    const leaves = state.show.leaves ? data.leaves.filter((l) => (l.dates || []).includes(k)) : [];
    return [
      ...events.map((e) => `<button class="cal-item scope-${esc(e.scope)}" type="button" data-event="${esc(e.id)}" title="${esc(e.title)}">${esc(e.title)}</button>`),
      ...leaves.map((l) => `<span class="cal-item leave" title="${esc(`${l.name} ${l.kind}`)}">${esc(l.name)} ${esc(l.kind)}</span>`),
    ];
  };
  const agenda = [];
  for (let i = 0; i < cells; i += 1) {
    const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const k = key(date);
    const inMonth = date.getMonth() === state.month;
    const holiday = holidays[k];
    const items = itemsOf(k);
    if (inMonth && (items.length || holiday)) agenda.push({ k, holiday, items });
    const cell = document.createElement("div");
    cell.className = ["cal-day", inMonth ? "" : "out", date.getDay() === 0 || holiday ? "red" : "", date.getDay() === 6 ? "sat" : "", k === today ? "today" : ""].filter(Boolean).join(" ");
    cell.dataset.date = k;
    cell.innerHTML = `
      <div class="cal-date"><span>${date.getDate()}</span>${holiday ? `<small>${esc(holiday.name)}</small>` : ""}</div>
      <div class="cal-items">${items.slice(0, 4).join("")}${items.length > 4 ? `<span class="cal-more">+${items.length - 4}</span>` : ""}</div>`;
    grid.appendChild(cell);
  }

  // 좁은 화면에서는 달력 칸에 점만 보이므로, 이번 달 일정을 아래에 목록으로 보여 줍니다.
  const agendaEl = el.querySelector("#calAgenda");
  agendaEl.innerHTML = `<h3 class="sub-title">이번 달 일정</h3>${agenda.length ? `<ul class="list">${agenda.map((a) => `
    <li class="${a.k === today ? "today" : ""}">
      <span class="cal-agenda-date"><b>${esc(shortDate(a.k))}</b>${a.holiday ? `<small>${esc(a.holiday.name)}</small>` : ""}</span>
      <span class="cal-items">${a.items.join("")}</span>
    </li>`).join("")}</ul>` : empty("이번 달 일정이 없습니다.")}`;
  agendaEl.addEventListener("click", (event) => {
    const item = event.target.closest("[data-event]");
    if (item) openEvent(ctx, data, data.events.find((e) => e.id === item.dataset.event), null, reload);
  });

  grid.addEventListener("click", (event) => {
    const item = event.target.closest("[data-event]");
    if (item) {
      openEvent(ctx, data, data.events.find((e) => e.id === item.dataset.event), null, reload);
      return;
    }
    const day = event.target.closest(".cal-day");
    if (day) openEvent(ctx, data, null, day.dataset.date, reload);
  });
  el.querySelector("#addEvent").addEventListener("click", () => openEvent(ctx, data, null, today, reload));
  el.querySelector("#prev").addEventListener("click", () => move(-1, reload));
  el.querySelector("#next").addEventListener("click", () => move(1, reload));
  el.querySelector("#today").addEventListener("click", () => {
    const now = new Date();
    state.year = now.getFullYear();
    state.month = now.getMonth();
    reload();
  });
  el.querySelectorAll("[data-show]").forEach((input) => {
    input.addEventListener("change", () => {
      state.show[input.dataset.show] = input.checked;
      reload();
    });
  });
}

function move(diff, reload) {
  const next = new Date(state.year, state.month + diff, 1);
  state.year = next.getFullYear();
  state.month = next.getMonth();
  reload();
}

function key(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// 일정 추가·수정 창. 수정 권한이 없으면 보기만 합니다.
function openEvent(ctx, data, event, date, reload) {
  const isNew = !event;
  const e = event || { title: "", start: date, end: date, scope: data.canCompany ? "company" : "private", memo: "", canEdit: true };
  if (!isNew && !e.canEdit) {
    openModal(e.title, `
      <div class="modal-body">
        <dl class="kv">
          <dt>날짜</dt><dd>${esc(dateRange(e.start, e.end))}</dd>
          <dt>공개 범위</dt><dd>${esc(SCOPES[e.scope])}${e.department ? ` · ${esc(e.department)}` : ""}</dd>
          <dt>등록</dt><dd>${esc(e.author)}</dd>
          ${e.memo ? `<dt>메모</dt><dd>${esc(e.memo)}</dd>` : ""}
        </dl>
      </div>`);
    return;
  }
  const scopes = [
    data.canCompany ? { value: "company", label: "회사 전체" } : null,
    data.myDepartment ? { value: "department", label: `부서 (${data.myDepartment})` } : null,
    { value: "private", label: "나만 보기" },
  ].filter(Boolean);

  openModal(isNew ? "일정 추가" : "일정 수정", `
    <form id="eventForm">
      <div class="modal-body form">
        <label class="field"><span>제목</span><input class="input" name="title" maxlength="60" value="${esc(e.title)}" required /></label>
        <div class="form-row">
          <label class="field"><span>시작일</span><input class="input" name="start" type="date" value="${esc(e.start)}" required /></label>
          <label class="field"><span>종료일</span><input class="input" name="end" type="date" value="${esc(e.end)}" required /></label>
        </div>
        <label class="field"><span>공개 범위</span><select class="select" name="scope">
          ${scopes.map((s) => `<option value="${s.value}" ${s.value === e.scope ? "selected" : ""}>${esc(s.label)}</option>`).join("")}
        </select></label>
        <label class="field"><span>메모 (선택)</span><textarea class="textarea" name="memo" rows="3" maxlength="300">${esc(e.memo || "")}</textarea></label>
      </div>
      <div class="modal-foot">
        ${isNew ? "" : `<button class="btn danger" type="button" id="deleteEvent">삭제</button>`}
        <span class="spacer"></span>
        <button class="btn" type="submit">${isNew ? "추가" : "저장"}</button>
      </div>
    </form>`, (dialog, close) => {
    const form = dialog.querySelector("#eventForm");
    const start = form.querySelector('[name="start"]');
    const end = form.querySelector('[name="end"]');
    start.addEventListener("change", () => {
      if (!end.value || end.value < start.value) end.value = start.value;
    });
    form.addEventListener("submit", (submitEvent) => {
      submitEvent.preventDefault();
      const fd = new FormData(form);
      busy(form.querySelector('button[type="submit"]'), async () => {
        await ctx.api.rpc("event_save", {
          p_id: isNew ? null : e.id, p_title: fd.get("title"), p_start: fd.get("start"), p_end: fd.get("end"),
          p_scope: fd.get("scope"), p_memo: fd.get("memo") || null,
        });
        close();
        toast(isNew ? "일정을 추가했습니다." : "일정을 저장했습니다.");
        reload();
      });
    });
    const del = dialog.querySelector("#deleteEvent");
    if (del) {
      del.addEventListener("click", async () => {
        if (!(await confirmBox(`"${e.title}" 일정을 삭제할까요?`, "삭제", true))) return;
        busy(del, async () => {
          await ctx.api.rpc("event_delete", { p_id: e.id });
          close();
          toast("일정을 삭제했습니다.");
          reload();
        });
      });
    }
  });
}
