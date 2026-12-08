// 홈: 내 연차, 결재 대기, 알림, 30일 안 휴가 일정
import { esc, days, dateRange, dateTime, empty, busy } from "../js/ui.js";

export async function render(el, ctx) {
  const data = await ctx.api.rpc("home_summary");
  const leave = data.leave;

  el.innerHTML = `
    ${ctx.header(`${ctx.company.name} · ${ctx.me.name}님`)}
    <div class="grid grid-3">
      <a class="card" href="#/leave">
        <p class="stat-label">내 연차 잔여</p>
        <p class="stat-value">${leave ? esc(days(leave.remaining)) : "-"}${leave ? `<small>/ ${esc(days(leave.total))}</small>` : ""}</p>
        <p class="stat-note">${leave ? esc(leave.basis === "hire" ? `${dateRange(leave.start, leave.end)} 기간` : `${String(leave.start).slice(0, 4)}년`) : "연차 정보가 없습니다."}</p>
      </a>
      <a class="card" href="#/approvals">
        <p class="stat-label">결재할 문서</p>
        <p class="stat-value">${esc(data.todo)}<small>건</small></p>
        <p class="stat-note">내 차례인 결재</p>
      </a>
      <a class="card" href="#/approvals/mine">
        <p class="stat-label">진행 중인 내 문서</p>
        <p class="stat-value">${esc(data.minePending)}<small>건</small></p>
        <p class="stat-note">결재가 끝나지 않은 신청</p>
      </a>
    </div>

    <div class="grid grid-2">
      <section class="card">
        <div class="card-head">
          <h2>알림</h2>
          <button class="btn ghost small" type="button" id="readAll" ${data.notifications.some((n) => !n.read) ? "" : "disabled"}>모두 읽음</button>
        </div>
        ${data.notifications.length ? `<ul class="list">${data.notifications.map((n) => `
          <li>
            <span class="dot ${n.read ? "read" : ""}" aria-hidden="true"></span>
            <a href="${esc(n.link || "#/home")}" data-note="${esc(n.id)}">${esc(n.title)}</a>
            <span class="time">${esc(dateTime(n.createdAt))}</span>
          </li>`).join("")}</ul>` : empty("새 알림이 없습니다.")}
      </section>

      <section class="card">
        <div class="card-head"><h2>30일 안 휴가 일정</h2><p>승인된 휴가</p></div>
        ${data.teamLeaves.length ? `
          <div class="table-wrap"><table class="table">
            <thead><tr><th>이름</th><th>부서</th><th>종류</th><th>기간</th><th>일수</th></tr></thead>
            <tbody>${data.teamLeaves.map((l) => `
              <tr><td>${esc(l.name)}</td><td>${esc(l.department || "-")}</td><td>${esc(l.kind)}</td><td>${esc(dateRange(l.start, l.end))}</td><td>${esc(days(l.days))}</td></tr>`).join("")}
            </tbody>
          </table></div>` : empty("예정된 휴가가 없습니다.")}
      </section>
    </div>`;

  el.querySelectorAll("[data-note]").forEach((link) => {
    link.addEventListener("click", () => {
      ctx.api.rpc("notifications_read", { p_id: link.dataset.note }).then(ctx.refreshCounts).catch(() => {});
    });
  });
  const readAll = el.querySelector("#readAll");
  readAll.addEventListener("click", () => busy(readAll, async () => {
    await ctx.api.rpc("notifications_read", {});
    await ctx.refreshCounts();
    await render(el, ctx);
  }));
}
