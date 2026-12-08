// 전자결재: 결재함(결재할·올린·처리한·전체), 문서 상세(승인·반려·취소), 일반 기안
// 결재 엔진은 모든 모듈이 같이 씁니다. 휴가 외 새 신청서도 documents.type만 다르게 해서 여기로 들어옵니다.
import { esc, days, dateRange, dateTime, shortDate, statusBadge, empty, busy, toast, confirmBox, openModal, approverPicker, icon, won, bytes, downloadFile, DOC_TYPES } from "../js/ui.js";

const BOXES = [
  { id: "todo", label: "결재할 문서" },
  { id: "mine", label: "올린 문서" },
  { id: "done", label: "처리한 문서" },
  { id: "all", label: "전체", admin: true },
];

export async function render(el, ctx) {
  const first = ctx.rest[0];
  if (first && !BOXES.some((box) => box.id === first)) return renderDetail(el, ctx, first);
  return renderList(el, ctx, first || "todo");
}

async function renderList(el, ctx, boxId) {
  const isAdmin = ["owner", "admin"].includes(ctx.me.role);
  const boxes = BOXES.filter((box) => !box.admin || isAdmin);
  const items = await ctx.api.rpc("approvals_list", { p_box: boxId });
  const todoCount = boxId === "todo" ? items.length : null;

  el.innerHTML = `
    ${ctx.header("모든 신청서는 같은 결재 흐름(신청 → 결재 → 승인·반려)을 거칩니다.", `<button class="btn" type="button" id="newDoc">${icon("plus", 16)}일반 기안</button>`)}
    <section class="card">
      <div class="tabs" role="tablist">
        ${boxes.map((box) => `<button type="button" role="tab" data-box="${box.id}" aria-selected="${box.id === boxId}">${esc(box.label)}${box.id === "todo" && todoCount ? `<span class="count">${todoCount}</span>` : ""}</button>`).join("")}
      </div>
      ${items.length ? `
        <div class="table-wrap"><table class="table">
          <thead><tr><th>번호</th><th>종류</th><th>제목</th><th>작성자</th><th>상태</th><th>현재 결재자</th><th>진행</th><th>작성</th></tr></thead>
          <tbody>${items.map((d) => `
            <tr class="clickable" data-doc="${esc(d.id)}" tabindex="0">
              <td>${esc(d.docNo)}</td><td>${esc(DOC_TYPES[d.type] || d.type)}</td><td class="text-left">${esc(d.title)}</td>
              <td>${esc(d.author)}</td><td>${statusBadge(d.status)}</td><td>${esc(d.current || "-")}</td>
              <td>${d.steps ? `${esc(d.doneSteps)}/${esc(d.steps)}` : "-"}</td><td>${esc(dateTime(d.createdAt))}</td>
            </tr>`).join("")}
          </tbody>
        </table></div>` : empty(boxId === "todo" ? "결재할 문서가 없습니다." : "문서가 없습니다.")}
    </section>`;

  el.querySelectorAll("[data-box]").forEach((tab) => {
    tab.addEventListener("click", () => ctx.go(`#/approvals/${tab.dataset.box}`));
  });
  el.querySelectorAll("[data-doc]").forEach((row) => {
    const open = () => ctx.go(`#/approvals/${row.dataset.doc}`);
    row.addEventListener("click", open);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter") open();
    });
  });
  el.querySelector("#newDoc").addEventListener("click", () => openGeneralForm(ctx));
}

async function openGeneralForm(ctx) {
  const leave = await ctx.api.rpc("leave_overview");
  openModal("일반 기안", `
    <form id="generalForm">
      <div class="modal-body form">
        <label class="field"><span>제목</span><input class="input" name="title" maxlength="100" required /></label>
        <label class="field"><span>내용</span><textarea class="textarea" name="body" rows="6"></textarea></label>
        <div class="field"><span>결재선</span><div id="generalApprovers"></div></div>
      </div>
      <div class="modal-foot"><button class="btn" type="submit">올리기</button></div>
    </form>`, (dialog, close) => {
    const picker = approverPicker(dialog.querySelector("#generalApprovers"), leave.approvers);
    const form = dialog.querySelector("#generalForm");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const fd = new FormData(form);
      busy(form.querySelector("button[type=submit]"), async () => {
        const result = await ctx.api.rpc("document_create_general", { p_title: fd.get("title"), p_body: fd.get("body"), p_approvers: picker.value() });
        close();
        toast(result.status === "approved" ? "기안을 올렸습니다. (바로 승인)" : "기안을 올렸습니다.");
        await ctx.refreshCounts();
        ctx.go(`#/approvals/${result.documentId}`);
      });
    });
  });
}

async function renderDetail(el, ctx, id) {
  const d = await ctx.api.rpc("document_detail", { p_document: id });

  el.innerHTML = `
    ${ctx.header("", `<a class="btn ghost" href="#/approvals">${icon("back", 16)}결재함</a>`)}
    <div class="grid grid-side">
      <section class="card">
        <div class="card-head" style="align-items:flex-start">
          <div>
            <p class="stat-label">${esc(DOC_TYPES[d.type] || d.type)} · 문서 ${esc(d.docNo)}</p>
            <h2 style="margin-top:4px;font-size:19px">${esc(d.title)}</h2>
            <div class="doc-meta">
              <span>작성 ${esc(d.author.name)}${d.author.department ? ` · ${esc(d.author.department)}` : ""}</span>
              <span>${esc(dateTime(d.createdAt))}</span>
            </div>
          </div>
          ${statusBadge(d.status)}
        </div>
        ${d.leave ? `
          <dl class="kv">
            <dt>종류</dt><dd>${esc(d.leave.kindLabel)}</dd>
            <dt>기간</dt><dd>${esc(dateRange(d.leave.start, d.leave.end))}</dd>
            <dt>일수</dt><dd>${esc(days(d.leave.days))}</dd>
            <dt>사유</dt><dd>${esc(d.leave.reason || "-")}</dd>
          </dl>` : d.expense ? expenseDetail(d.expense) : `<div class="doc-body">${esc((d.content && d.content.body) || "내용 없음")}</div>`}
      </section>

      <section class="card">
        <div class="card-head"><h2>결재선</h2></div>
        ${d.steps.length ? `<ol class="steps">${d.steps.map((s) => `
          <li class="${esc(s.status)}">
            <span class="step-dot">${esc(s.stepNo)}</span>
            <span><strong>${esc(s.name)}</strong> <small>${esc(s.position || "")}</small><br /><small>${s.actedAt ? esc(dateTime(s.actedAt)) : ""}</small></span>
            ${statusBadge(s.status)}
            ${s.comment ? `<p class="step-comment">${esc(s.comment)}</p>` : ""}
          </li>`).join("")}</ol>` : empty("결재자 없이 바로 승인된 문서입니다.")}

        ${d.canAct ? `
          <form class="form" id="actForm" style="margin-top:12px">
            <label class="field"><span>의견 (반려할 때는 필수)</span><textarea class="textarea" name="comment" rows="3" maxlength="300"></textarea></label>
            <div style="display:flex;gap:8px">
              <button class="btn" type="button" data-act="approve">승인</button>
              <button class="btn danger" type="button" data-act="reject">반려</button>
            </div>
          </form>` : ""}
        ${d.canCancel ? `<button class="btn ghost block" type="button" id="cancelDoc" style="margin-top:12px">${d.status === "approved" ? "승인 취소 (관리자)" : "신청 취소"}</button>` : ""}
      </section>
    </div>`;

  el.querySelectorAll("[data-act]").forEach((button) => {
    button.addEventListener("click", () => {
      const comment = el.querySelector("#actForm textarea").value;
      busy(button, async () => {
        await ctx.api.rpc("document_act", { p_document: id, p_action: button.dataset.act, p_comment: comment || null });
        toast(button.dataset.act === "approve" ? "승인했습니다." : "반려했습니다.");
        await ctx.refreshCounts();
        await renderDetail(el, ctx, id);
      });
    });
  });

  el.querySelectorAll("[data-receipt]").forEach((button) => {
    button.addEventListener("click", () => busy(button, async () => {
      const f = await ctx.api.rpc("file_download", { p_id: button.dataset.receipt });
      downloadFile(f.name, f.mime, f.data);
    }));
  });
  const paid = el.querySelector("#markPaid");
  if (paid) {
    paid.addEventListener("click", async () => {
      if (!(await confirmBox(`${won(d.expense.total)}을 지급 완료로 처리할까요?`, "지급 완료", false, ["신청한 사람에게 지급 알림이 갑니다."]))) return;
      busy(paid, async () => {
        await ctx.api.rpc("expense_mark_paid", { p_claim: d.expense.claimId });
        toast("지급 완료로 처리했습니다.");
        await renderDetail(el, ctx, id);
      });
    });
  }

  const cancel = el.querySelector("#cancelDoc");
  if (cancel) {
    cancel.addEventListener("click", async () => {
      const ok = await confirmBox(d.status === "approved" ? "승인된 문서를 취소합니다. 휴가라면 연차가 다시 돌아옵니다." : "이 신청을 취소합니다.", "취소하기", true);
      if (!ok) return;
      busy(cancel, async () => {
        await ctx.api.rpc("document_cancel", { p_document: id });
        toast("취소했습니다.");
        await ctx.refreshCounts();
        await renderDetail(el, ctx, id);
      });
    });
  }
}

// 경비 정산 문서 내용: 지출 항목, 합계, 영수증, 지급 상태
function expenseDetail(x) {
  return `
    <div class="table-wrap"><table class="table">
      <thead><tr><th>날짜</th><th>분류</th><th>내용</th><th>금액</th></tr></thead>
      <tbody>${x.items.map((i) => `<tr><td>${esc(shortDate(i.date))}</td><td>${esc(i.category)}</td><td class="text-left">${esc(i.description || "-")}</td><td>${esc(won(i.amount))}</td></tr>`).join("")}
        <tr class="total-row"><td colspan="3">합계</td><td>${esc(won(x.total))}</td></tr>
      </tbody>
    </table></div>
    <div class="expense-meta">
      <div><p class="stat-label">영수증</p>
        ${x.files.length ? `<div class="file-chips">${x.files.map((f) => `<button class="chip" type="button" data-receipt="${esc(f.id)}">${icon("download", 12)}${esc(f.name)} <small>${esc(bytes(f.size))}</small></button>`).join("")}</div>` : '<p class="stat-note">첨부 없음</p>'}
      </div>
      <div><p class="stat-label">지급</p>
        ${x.paidAt ? `<span class="badge approved">지급 완료 · ${esc(dateTime(x.paidAt))}</span>` : x.status === "approved" ? '<span class="badge pending">지급 대기</span>' : '<p class="stat-note">결재가 끝나면 지급합니다.</p>'}
        ${x.canMarkPaid ? '<button class="btn small" type="button" id="markPaid" style="margin-left:8px">지급 완료 처리</button>' : ""}
      </div>
    </div>`;
}
