// 경비 정산: 지출 항목과 영수증을 올려 결재 → 승인되면 관리자가 지급 완료 처리
// 경비 분류(식대, 교통비 등)는 관리자가 이 화면에서 바로 바꿉니다.
import { esc, busy, toast, confirmBox, empty, icon, won, bytes, readFile, dateTime, statusBadge, approverPicker, todayKey } from "../js/ui.js";

const MAX_FILES = 5;
const MAX_FILE_SIZE = 3 * 1024 * 1024;

export async function render(el, ctx) {
  const data = await ctx.api.rpc("expense_overview");
  const reload = () => render(el, ctx);
  const unpaid = (data.all || []).filter((c) => c.status === "approved" && !c.paidAt);

  el.innerHTML = `
    ${ctx.header("지출 항목과 영수증을 올리면 전자결재로 올라갑니다. 승인 후 관리자가 지급 완료로 처리합니다.")}
    <div class="grid ${data.isAdmin ? "grid-side" : ""}">
      <section class="card">
        <div class="card-head"><h2>경비 신청</h2></div>
        <form class="form" id="expenseForm">
          <label class="field"><span>제목 (선택)</span><input class="input" name="title" maxlength="40" placeholder="예: 거래처 미팅" /></label>
          <div class="field">
            <span>지출 항목</span>
            <div class="table-wrap"><table class="table expense-items">
              <thead><tr><th>날짜</th><th>분류</th><th>내용</th><th>금액(원)</th><th></th></tr></thead>
              <tbody id="itemRows"></tbody>
            </table></div>
            <div class="expense-foot">
              <button class="btn ghost small" type="button" id="addItem">${icon("plus", 14)}항목 추가</button>
              <strong id="total">합계 0원</strong>
            </div>
          </div>
          <div class="field">
            <span>영수증 첨부 (선택, ${MAX_FILES}개까지, 하나에 3MB까지)</span>
            <div><label class="btn ghost small upload-btn">${icon("upload", 14)}파일 고르기<input type="file" id="receipts" multiple accept="image/*,application/pdf,.txt" hidden /></label></div>
            <div id="fileList" class="file-chips"></div>
          </div>
          <div class="field">
            <span>결재선</span>
            <div id="approvers"></div>
            <small>${data.canAutoApprove ? "결재자를 비워 두면 바로 승인됩니다(관리자 본인 신청)." : "결재자를 순서대로 지정하세요."}</small>
          </div>
          <div><button class="btn" type="submit" id="submitExpense">신청</button></div>
        </form>
      </section>

      ${data.isAdmin ? `<div class="grid">
        
          <section class="card">
            <div class="card-head"><h2>지급 대기</h2><p>승인된 정산</p></div>
            ${unpaid.length ? `<ul class="list">${unpaid.map((c) => `
              <li><span style="flex:1"><strong>${esc(c.member)}</strong> · ${esc(c.title)}<br /><small style="color:var(--ink-3)">${esc(won(c.total))}</small></span>
                <button class="btn small" type="button" data-paid="${esc(c.id)}" data-label="${esc(`${c.member} ${won(c.total)}`)}">지급 완료</button></li>`).join("")}</ul>`
              : empty("지급할 정산이 없습니다.")}
          </section>
          <section class="card">
            <div class="card-head"><h2>경비 분류</h2><p>관리자만 바꿀 수 있습니다</p></div>
            <div class="chips" id="categoryChips"></div>
            <form class="comment-form" id="categoryForm" style="margin-top:10px">
              <input class="input" name="name" maxlength="20" placeholder="새 분류 (예: 식자재)" aria-label="새 분류" />
              <button class="btn ghost" type="submit">추가</button>
            </form>
            <div style="margin-top:10px"><button class="btn small" type="button" id="saveCategories" disabled>분류 저장</button></div>
          </section>
      </div>` : ""}
    </div>

    <section class="card">
      <div class="card-head"><h2>${data.isAdmin ? "전체 정산" : "내 정산 내역"}</h2></div>
      ${renderClaims(data.isAdmin ? data.all : data.mine, data.isAdmin)}
    </section>`;

  /* 지출 항목 입력 */
  const rows = el.querySelector("#itemRows");
  const categories = data.categories;
  const addRow = (item = {}) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input class="input" type="date" name="date" value="${esc(item.date || todayKey())}" aria-label="날짜" /></td>
      <td><select class="select" name="category" aria-label="분류">${categories.map((c) => `<option>${esc(c)}</option>`).join("")}</select></td>
      <td><input class="input" name="description" maxlength="100" placeholder="내용" aria-label="내용" /></td>
      <td><input class="input amount" name="amount" inputmode="numeric" placeholder="0" aria-label="금액" /></td>
      <td><button class="icon-btn" type="button" data-remove aria-label="항목 빼기">${icon("close", 14)}</button></td>`;
    rows.appendChild(tr);
    tr.querySelector("[data-remove]").addEventListener("click", () => {
      if (rows.children.length > 1) tr.remove();
      updateTotal();
    });
    tr.querySelector(".amount").addEventListener("input", (event) => {
      const digits = event.target.value.replace(/[^0-9]/g, "");
      event.target.value = digits ? Number(digits).toLocaleString("ko-KR") : "";
      updateTotal();
    });
  };
  const readItems = () => [...rows.querySelectorAll("tr")].map((tr) => ({
    date: tr.querySelector('[name="date"]').value,
    category: tr.querySelector('[name="category"]').value,
    description: tr.querySelector('[name="description"]').value.trim(),
    amount: Number(tr.querySelector('[name="amount"]').value.replace(/[^0-9]/g, "")) || 0,
  }));
  const updateTotal = () => {
    el.querySelector("#total").textContent = `합계 ${won(readItems().reduce((sum, item) => sum + item.amount, 0))}`;
  };
  addRow();
  el.querySelector("#addItem").addEventListener("click", () => addRow());

  /* 영수증 */
  let files = [];
  const fileList = el.querySelector("#fileList");
  const drawFiles = () => {
    fileList.innerHTML = files.map((f, i) => `<span class="chip">${esc(f.name)} <small>${esc(bytes(f.size))}</small><button type="button" data-file="${i}" aria-label="첨부 빼기">${icon("close", 12)}</button></span>`).join("");
    fileList.querySelectorAll("[data-file]").forEach((button) => {
      button.addEventListener("click", () => {
        files.splice(Number(button.dataset.file), 1);
        drawFiles();
      });
    });
  };
  el.querySelector("#receipts").addEventListener("change", async (event) => {
    const picked = [...event.target.files];
    event.target.value = "";
    for (const file of picked) {
      if (files.length >= MAX_FILES) {
        toast(`영수증은 ${MAX_FILES}개까지 첨부할 수 있습니다.`, "error");
        break;
      }
      if (file.size > MAX_FILE_SIZE) {
        toast(`"${file.name}" 파일은 3MB를 넘어 첨부할 수 없습니다.`, "error");
        continue;
      }
      files.push(await readFile(file));
    }
    drawFiles();
  });

  /* 결재선, 신청 */
  const picker = approverPicker(el.querySelector("#approvers"), data.approvers, data.approvers.length && !data.canAutoApprove ? [data.approvers[0].id] : []);
  const form = el.querySelector("#expenseForm");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const items = readItems();
    if (items.some((item) => !item.amount)) {
      toast("금액이 비어 있는 항목이 있습니다.", "error");
      return;
    }
    busy(el.querySelector("#submitExpense"), async () => {
      const result = await ctx.api.rpc("expense_request", {
        p_title: new FormData(form).get("title") || null, p_items: items, p_approvers: picker.value(), p_files: files,
      });
      toast(result.status === "approved" ? "경비를 등록했습니다. (바로 승인)" : "경비 정산을 신청했습니다.");
      await ctx.refreshCounts();
      reload();
    });
  });

  /* 관리자: 지급 완료, 분류 */
  el.querySelectorAll("[data-paid]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!(await confirmBox(`${button.dataset.label}을 지급 완료로 처리할까요?`, "지급 완료", false, ["신청한 사람에게 지급 알림이 갑니다."]))) return;
      busy(button, async () => {
        await ctx.api.rpc("expense_mark_paid", { p_claim: button.dataset.paid });
        toast("지급 완료로 처리했습니다.");
        reload();
      });
    });
  });

  const chips = el.querySelector("#categoryChips");
  if (chips) {
    let list = categories.slice();
    const saveButton = el.querySelector("#saveCategories");
    const drawChips = () => {
      chips.innerHTML = list.map((c, i) => `<span class="chip">${esc(c)}<button type="button" data-cat="${i}" aria-label="${esc(c)} 빼기">${icon("close", 12)}</button></span>`).join("");
      chips.querySelectorAll("[data-cat]").forEach((button) => {
        button.addEventListener("click", () => {
          if (list.length <= 1) {
            toast("분류는 하나 이상 있어야 합니다.", "error");
            return;
          }
          list.splice(Number(button.dataset.cat), 1);
          drawChips();
        });
      });
      saveButton.disabled = JSON.stringify(list) === JSON.stringify(categories);
    };
    drawChips();
    const categoryForm = el.querySelector("#categoryForm");
    categoryForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const input = categoryForm.querySelector("input");
      const name = input.value.trim();
      if (!name) return;
      if (list.includes(name)) {
        toast("이미 있는 분류입니다.", "error");
        return;
      }
      list.push(name);
      input.value = "";
      drawChips();
    });
    saveButton.addEventListener("click", () => busy(saveButton, async () => {
      await ctx.api.rpc("expense_save_categories", { p_categories: list });
      toast("경비 분류를 저장했습니다.");
      reload();
    }));
  }

  el.querySelectorAll("[data-doc]").forEach((row) => {
    row.addEventListener("click", () => ctx.go(`#/approvals/${row.dataset.doc}`));
  });
}

function renderClaims(claims, isAdmin) {
  if (!claims || !claims.length) return empty("정산 내역이 없습니다.");
  return `
    <div class="table-wrap"><table class="table">
      <thead><tr>${isAdmin ? "<th>신청자</th>" : ""}<th>제목</th><th>금액</th><th>상태</th><th>지급</th><th>신청</th></tr></thead>
      <tbody>${claims.map((c) => `
        <tr class="clickable ${c.status === "canceled" || c.status === "rejected" ? "muted" : ""}" data-doc="${esc(c.documentId)}" tabindex="0">
          ${isAdmin ? `<td>${esc(c.member)}</td>` : ""}
          <td class="text-left">${esc(c.title)}</td><td>${esc(won(c.total))}</td><td>${statusBadge(c.status)}</td>
          <td>${c.paidAt ? `<span class="badge approved">지급 완료</span>` : c.status === "approved" ? '<span class="badge pending">지급 대기</span>' : "-"}</td>
          <td>${esc(dateTime(c.createdAt))}</td>
        </tr>`).join("")}
      </tbody>
    </table></div>`;
}
