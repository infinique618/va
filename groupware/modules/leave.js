// 근태·휴가: 연차 현황, 휴가 신청(결재 연결), 내 신청 내역
// 신청 규칙(잔여 일수, 입사 1년 미만 월별 발생, 겹침)은 모두 서버 함수 leave_request가 확인합니다.
// 화면은 같은 함수를 미리보기(p_dry_run)로 불러 결과를 먼저 보여 줍니다.
import { esc, days, dateRange, fullDate, statusBadge, empty, busy, toast, approverPicker, todayKey } from "../js/ui.js";

export async function render(el, ctx) {
  const data = await ctx.api.rpc("leave_overview");
  const b = data.balance;
  const state = { kind: "annual" };

  el.innerHTML = `
    ${ctx.header("휴가를 신청하면 전자결재로 올라갑니다. 결재 중인 일수도 잔여에서 미리 빠집니다.")}
    <div class="grid grid-side">
      <section class="card">
        <div class="card-head"><h2>휴가 신청</h2></div>
        <form class="form" id="leaveForm">
          <div class="field">
            <span>종류</span>
            <div class="segmented" id="kinds">
              ${data.kinds.map((k) => `<button type="button" data-kind="${esc(k.value)}" aria-pressed="${k.value === state.kind}">${esc(k.label)}</button>`).join("")}
            </div>
            <small id="kindNote"></small>
          </div>
          <div class="form-row">
            <label class="field"><span>시작일</span><input class="input" type="date" name="start" value="${esc(todayKey())}" required /></label>
            <label class="field" id="daysField"><span>일수 (근무일)</span><input class="input" type="number" name="days" min="1" max="60" step="1" value="1" required /></label>
          </div>
          <div class="field">
            <span>결재선</span>
            <div id="approvers"></div>
            <small>${data.canAutoApprove ? "결재자를 비워 두면 바로 승인됩니다(관리자 본인 신청)." : "결재자를 순서대로 지정하세요. 앞 사람이 승인하면 다음 사람에게 넘어갑니다."}</small>
          </div>
          <label class="field"><span>사유 (선택)</span><textarea class="textarea" name="reason" maxlength="300"></textarea></label>
          <p class="notice" id="preview">날짜와 일수를 고르면 실제 쉬는 날짜를 미리 보여 줍니다.</p>
          <button class="btn" type="submit" id="submitLeave">신청</button>
        </form>
      </section>

      <section class="card">
        <div class="card-head"><h2>내 연차</h2></div>
        ${b ? `
          <p class="stat-label">잔여</p>
          <p class="stat-value">${esc(days(b.remaining))}<small>/ ${esc(days(b.total))}</small></p>
          <dl class="kv" style="margin-top:16px">
            <dt>연차 기간</dt><dd>${esc(b.basis === "hire" ? `${fullDate(b.start)}~${fullDate(b.end)}` : `${String(b.start).slice(0, 4)}년 (1. 1.~12. 31.)`)}</dd>
            <dt>사용·신청</dt><dd>${esc(days(b.used))} <small style="color:var(--ink-3)">(승인 대기 포함)</small></dd>
            ${b.accrued !== null && b.accrued !== undefined ? `<dt>생긴 연차</dt><dd>${esc(days(b.accrued))} <small style="color:var(--ink-3)">입사 1년 미만, 매월 1일</small></dd>` : ""}
          </dl>
          <p class="notice" style="margin-top:16px">연차 기간이 끝나면 남은 연차는 소멸하고 새 연차가 생깁니다. 연차가 다르게 보이면 관리자에게 알려 주세요.</p>
        ` : empty("연차 정보가 없습니다.")}
      </section>
    </div>

    <section class="card">
      <div class="card-head"><h2>내 신청 내역</h2></div>
      ${data.requests.length ? `
        <div class="table-wrap"><table class="table">
          <thead><tr><th>종류</th><th>기간</th><th>일수</th><th>상태</th><th>사유</th><th>문서</th></tr></thead>
          <tbody>${data.requests.map((r) => `
            <tr class="${r.status === "canceled" || r.status === "rejected" ? "muted" : ""}">
              <td>${esc(r.kindLabel)}</td><td>${esc(dateRange(r.start, r.end))}</td><td>${esc(days(r.days))}</td>
              <td>${statusBadge(r.status)}</td><td class="text-left">${esc(r.reason || "-")}</td>
              <td><a href="#/approvals/${esc(r.documentId)}">보기</a></td>
            </tr>`).join("")}
          </tbody>
        </table></div>` : empty("아직 신청한 휴가가 없습니다.")}
    </section>`;

  const form = el.querySelector("#leaveForm");
  const preview = el.querySelector("#preview");
  const daysField = el.querySelector("#daysField");
  const kindNote = el.querySelector("#kindNote");
  const picker = approverPicker(el.querySelector("#approvers"), data.approvers, data.approvers.length && !data.canAutoApprove ? [data.approvers[0].id] : []);

  const params = (dryRun) => {
    const fd = new FormData(form);
    return {
      p_kind: state.kind,
      p_start: fd.get("start") || null,
      p_days: state.kind.startsWith("half") ? 0.5 : Number(fd.get("days")),
      p_approvers: picker.value(),
      p_reason: fd.get("reason") || null,
      p_dry_run: dryRun,
    };
  };

  let timer = 0;
  let seq = 0;
  const updatePreview = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(async () => {
      const mine = ++seq;
      try {
        const r = await ctx.api.rpc("leave_request", params(true));
        if (mine !== seq) return;
        preview.className = "notice ok";
        preview.textContent = `${dateRange(r.start, r.end)} · ${days(r.days)}${r.remainingAfter !== null && r.remainingAfter !== undefined ? ` · 신청 후 잔여 ${days(r.remainingAfter)}` : " · 연차에서 빠지지 않음"}`;
      } catch (error) {
        if (mine !== seq) return;
        preview.className = "notice error";
        preview.textContent = error.message;
      }
    }, 200);
  };

  const syncKind = () => {
    el.querySelectorAll("[data-kind]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.kind === state.kind)));
    daysField.hidden = state.kind.startsWith("half");
    const kind = data.kinds.find((k) => k.value === state.kind);
    kindNote.textContent = kind && kind.deducts ? "연차에서 빠집니다." : "연차에서 빠지지 않습니다. 회사 규정에 따라 증빙이 필요할 수 있습니다.";
    updatePreview();
  };

  el.querySelectorAll("[data-kind]").forEach((button) => {
    button.addEventListener("click", () => {
      state.kind = button.dataset.kind;
      syncKind();
    });
  });
  form.addEventListener("input", updatePreview);
  el.querySelector("#approvers").addEventListener("change", updatePreview);
  syncKind();

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    busy(el.querySelector("#submitLeave"), async () => {
      const result = await ctx.api.rpc("leave_request", params(false));
      toast(result.status === "approved" ? "휴가를 등록했습니다. (바로 승인)" : "휴가를 신청했습니다. 결재가 끝나면 알려 드립니다.");
      await ctx.refreshCounts();
      await render(el, ctx);
    });
  });
}
