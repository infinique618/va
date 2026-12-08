// 관리자: 회사·연차 기준, 구성원, 부서·쉬는 날, 변경 기록
// 최고 관리자·관리자만 메뉴가 보이고, 서버 함수도 같은 권한을 다시 확인합니다.
import { esc, days, fullDate, dateTime, empty, busy, toast, confirmBox, roleBadge, icon } from "../js/ui.js";
import { openMemberForm } from "../js/member-form.js";

const TABS = [
  { id: "policy", label: "회사·연차 기준" },
  { id: "members", label: "구성원" },
  { id: "org", label: "부서·쉬는 날" },
  { id: "logs", label: "변경 기록" },
];

const ROLES = { owner: "최고 관리자", admin: "관리자", manager: "결재권자", member: "구성원" };

const ACTIONS = {
  "company.create": "회사 만들기", "company.update": "회사 정보 변경", "policy.leave": "연차 기준 변경",
  "member.add": "구성원 추가", "member.update": "구성원 수정", "member.login": "로그인 계정 연결",
  "member.resign": "퇴사 처리", "member.rejoin": "재직 복귀",
  "department.save": "부서 저장", "department.delete": "부서 삭제",
  "holiday.save": "쉬는 날 저장", "holiday.delete": "쉬는 날 삭제",
  "document.create": "문서 작성", "document.approve": "승인", "document.reject": "반려", "document.cancel": "취소",
};

export async function render(el, ctx) {
  const tab = TABS.some((t) => t.id === ctx.rest[0]) ? ctx.rest[0] : "policy";
  const data = await ctx.api.rpc("admin_overview");
  draw(el, ctx, tab, data);
}

function draw(el, ctx, tab, data) {
  el.innerHTML = `
    ${ctx.header("회사 설정과 구성원을 관리합니다. 이 화면의 내용은 직원에게 보이지 않습니다.")}
    <div class="tabs" role="tablist">
      ${TABS.map((t) => `<button type="button" role="tab" data-tab="${t.id}" aria-selected="${t.id === tab}">${esc(t.label)}</button>`).join("")}
    </div>
    <div id="tabBody"></div>`;
  el.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => ctx.go(`#/admin/${button.dataset.tab}`));
  });
  const body = el.querySelector("#tabBody");
  const redraw = (next) => draw(el, ctx, tab, next);
  ({ policy: drawPolicy, members: drawMembers, org: drawOrg, logs: drawLogs })[tab](body, ctx, data, redraw);
}

/* 회사·연차 기준 */

function drawPolicy(body, ctx, data, redraw) {
  const p = data.policy;
  body.innerHTML = `
    <div class="grid grid-side">
      <section class="card">
        <div class="card-head"><h2>연차 기준</h2><p>직원 화면에는 계산 결과만 보입니다.</p></div>
        <form class="form" id="policyForm">
          <div class="form-row">
            <label class="field"><span>기본 연차 일수</span><input class="input" name="defaultDays" type="number" min="0" max="60" step="1" value="${esc(p.defaultDays)}" required /></label>
            <label class="field"><span>연차 기간</span>
              <select class="select" name="yearBasis">
                <option value="calendar" ${p.yearBasis === "calendar" ? "selected" : ""}>1. 1.~12. 31. (회계연도)</option>
                <option value="hire" ${p.yearBasis === "hire" ? "selected" : ""}>입사일부터 1년</option>
              </select></label>
          </div>
          <p class="notice" id="policyHint"></p>
          <div><button class="btn" type="submit" id="policySave" disabled>저장</button></div>
        </form>
      </section>
      <section class="card">
        <div class="card-head"><h2>회사 정보</h2></div>
        <form class="form" id="companyForm">
          <label class="field"><span>회사 이름</span><input class="input" name="name" maxlength="60" value="${esc(data.company.name)}" required /></label>
          <div><button class="btn ghost" type="submit">저장</button></div>
        </form>
      </section>
    </div>`;

  const form = body.querySelector("#policyForm");
  const read = () => {
    const fd = new FormData(form);
    return { yearBasis: fd.get("yearBasis"), defaultDays: Number(fd.get("defaultDays")) };
  };
  const sync = () => {
    const v = read();
    const n = Number.isFinite(v.defaultDays) ? v.defaultDays : "N";
    body.querySelector("#policyHint").textContent = v.yearBasis === "hire"
      ? `입사일마다 연 ${n}일이 새로 생기고 1년 뒤 남은 연차가 소멸합니다. 입사일이 없는 사람은 1. 1.~12. 31. 기준입니다. 사람마다 다르게 주려면 구성원 탭에서 연차 일수를 입력하세요.`
      : `매년 1. 1.에 연 ${n}일이 생기고 12. 31.에 남은 연차가 소멸합니다. 사람마다 다르게 주려면 구성원 탭에서 연차 일수를 입력하세요.`;
    body.querySelector("#policySave").disabled = v.yearBasis === p.yearBasis && v.defaultDays === Number(p.defaultDays);
  };
  form.addEventListener("input", sync);
  form.addEventListener("change", sync);
  sync();
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    busy(body.querySelector("#policySave"), async () => {
      const next = await ctx.api.rpc("admin_save_leave_policy", { p_policy: read() });
      toast("연차 기준을 저장했습니다. 모든 구성원의 연차가 다시 계산됩니다.");
      redraw(next);
    });
  });

  const companyForm = body.querySelector("#companyForm");
  companyForm.addEventListener("submit", (event) => {
    event.preventDefault();
    busy(companyForm.querySelector("button"), async () => {
      const next = await ctx.api.rpc("admin_save_company", { p_name: new FormData(companyForm).get("name") });
      toast("회사 이름을 저장했습니다. 새로고침하면 메뉴에도 반영됩니다.");
      redraw(next);
    });
  });
}

/* 구성원 */

function drawMembers(body, ctx, data, redraw) {
  const deptName = (id) => (data.departments.find((d) => d.id === id) || {}).name || "-";
  body.innerHTML = `
    <section class="card">
      <div class="card-head">
        <h2>구성원 ${data.members.filter((m) => m.active).length}명</h2>
        <button class="btn" type="button" id="addMember">${icon("plus", 16)}구성원 추가</button>
      </div>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>이름</th><th>부서</th><th>직급</th><th>권한</th><th>입사일</th><th>연차 일수</th><th>잔여 연차</th><th>로그인</th><th>상태</th><th>관리</th></tr></thead>
        <tbody>${data.members.map((m) => `
          <tr class="${m.active ? "" : "muted"}">
            <td><strong>${esc(m.name)}</strong></td><td>${esc(deptName(m.departmentId))}</td><td>${esc(m.position || "-")}</td>
            <td>${roleBadge(m.role, m.roleLabel) || esc(m.roleLabel)}</td><td>${esc(m.hireDate ? fullDate(m.hireDate) : "-")}</td>
            <td>${esc(m.leaveDays === null || m.leaveDays === undefined ? `기본 ${data.policy.defaultDays}일` : days(m.leaveDays))}</td>
            <td>${m.balance ? `${esc(days(m.balance.remaining))} / ${esc(days(m.balance.total))}` : "-"}</td>
            <td>${m.hasLogin ? "있음" : "없음"}</td>
            <td><span class="badge ${m.active ? "approved" : ""}">${m.active ? "재직" : "퇴사"}</span></td>
            <td><button class="btn ghost small" type="button" data-edit="${esc(m.id)}">수정</button></td>
          </tr>`).join("")}
        </tbody>
      </table></div>
    </section>`;

  body.querySelector("#addMember").addEventListener("click", () => openMemberForm(ctx, data, null, redraw));
  body.querySelectorAll("[data-edit]").forEach((button) => {
    button.addEventListener("click", () => openMemberForm(ctx, data, data.members.find((m) => m.id === button.dataset.edit), redraw));
  });
}

/* 부서·쉬는 날 */

function drawOrg(body, ctx, data, redraw) {
  body.innerHTML = `
    <div class="grid grid-2">
      <section class="card">
        <div class="card-head"><h2>부서</h2></div>
        ${data.departments.length ? `<div class="table-wrap"><table class="table">
          <thead><tr><th>부서 이름</th><th>인원</th><th>관리</th></tr></thead>
          <tbody>${data.departments.map((d) => `
            <tr>
              <td><input class="input" data-dept-name="${esc(d.id)}" value="${esc(d.name)}" maxlength="40" aria-label="부서 이름" style="height:36px;min-width:140px" /></td>
              <td>${esc(d.count)}명</td>
              <td><span style="display:inline-flex;gap:6px">
                <button class="btn ghost small" type="button" data-dept-save="${esc(d.id)}">저장</button>
                <button class="btn danger small" type="button" data-dept-del="${esc(d.id)}">삭제</button>
              </span></td>
            </tr>`).join("")}</tbody>
        </table></div>` : empty("부서가 없습니다.")}
        <form class="form" id="deptForm" style="margin-top:14px;grid-template-columns:1fr auto;align-items:end">
          <label class="field"><span>새 부서</span><input class="input" name="name" maxlength="40" required /></label>
          <button class="btn" type="submit">추가</button>
        </form>
      </section>

      <section class="card">
        <div class="card-head"><h2>회사 쉬는 날</h2><p>전국 공휴일은 자동으로 빠집니다.</p></div>
        ${data.holidays.length ? `<div class="table-wrap"><table class="table">
          <thead><tr><th>날짜</th><th>이름</th><th>관리</th></tr></thead>
          <tbody>${data.holidays.map((h) => `
            <tr><td>${esc(fullDate(h.date))}</td><td>${esc(h.name)}</td>
              <td><button class="btn danger small" type="button" data-hol-del="${esc(h.date)}">삭제</button></td></tr>`).join("")}</tbody>
        </table></div>` : empty("등록한 쉬는 날이 없습니다.")}
        <form class="form" id="holForm" style="margin-top:14px">
          <div class="form-row">
            <label class="field"><span>날짜</span><input class="input" name="date" type="date" required /></label>
            <label class="field"><span>이름</span><input class="input" name="name" maxlength="30" placeholder="예: 창립기념일" required /></label>
          </div>
          <div><button class="btn" type="submit">추가</button></div>
        </form>
      </section>
    </div>`;

  body.querySelectorAll("[data-dept-save]").forEach((button) => {
    button.addEventListener("click", () => busy(button, async () => {
      const name = body.querySelector(`[data-dept-name="${button.dataset.deptSave}"]`).value;
      redraw(await ctx.api.rpc("admin_save_department", { p_id: button.dataset.deptSave, p_name: name }));
      toast("부서 이름을 저장했습니다.");
    }));
  });
  body.querySelectorAll("[data-dept-del]").forEach((button) => {
    button.addEventListener("click", async () => {
      const dept = data.departments.find((d) => d.id === button.dataset.deptDel);
      if (!(await confirmBox(`${dept.name}을 삭제합니다. 소속 구성원은 부서 없음이 됩니다.`, "삭제", true))) return;
      busy(button, async () => {
        redraw(await ctx.api.rpc("admin_delete_department", { p_id: dept.id }));
        toast("부서를 삭제했습니다.");
      });
    });
  });
  const deptForm = body.querySelector("#deptForm");
  deptForm.addEventListener("submit", (event) => {
    event.preventDefault();
    busy(deptForm.querySelector("button"), async () => {
      redraw(await ctx.api.rpc("admin_save_department", { p_id: null, p_name: new FormData(deptForm).get("name") }));
      toast("부서를 추가했습니다.");
    });
  });
  body.querySelectorAll("[data-hol-del]").forEach((button) => {
    button.addEventListener("click", () => busy(button, async () => {
      redraw(await ctx.api.rpc("admin_delete_holiday", { p_date: button.dataset.holDel }));
      toast("쉬는 날을 삭제했습니다.");
    }));
  });
  const holForm = body.querySelector("#holForm");
  holForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const fd = new FormData(holForm);
    busy(holForm.querySelector("button"), async () => {
      redraw(await ctx.api.rpc("admin_save_holiday", { p_date: fd.get("date"), p_name: fd.get("name") }));
      toast("쉬는 날을 추가했습니다. 휴가 일수 계산에서 빠집니다.");
    });
  });
}

/* 변경 기록 */

function drawLogs(body, ctx, data) {
  body.innerHTML = `
    <section class="card">
      <div class="card-head"><h2>최근 변경 기록</h2><p>최근 50건</p></div>
      ${data.logs.length ? `<div class="table-wrap"><table class="table">
        <thead><tr><th>시각</th><th>누가</th><th>무엇을</th><th>내용</th></tr></thead>
        <tbody>${data.logs.map((l) => `
          <tr><td>${esc(dateTime(l.createdAt))}</td><td>${esc(l.actor || "-")}</td><td>${esc(ACTIONS[l.action] || l.action)}</td>
            <td class="text-left">${esc(summary(l.detail))}</td></tr>`).join("")}</tbody>
      </table></div>` : empty("기록이 없습니다.")}
    </section>`;
}

function summary(detail) {
  if (!detail || typeof detail !== "object") return "";
  if (detail.title) return detail.comment ? `${detail.title} · 의견: ${detail.comment}` : detail.title;
  if (detail.yearBasis) return `기본 ${detail.defaultDays}일 · ${detail.yearBasis === "hire" ? "입사일부터 1년" : "1. 1.~12. 31."}`;
  const parts = [];
  if (detail.name) parts.push(detail.name);
  if (detail.role) parts.push(`권한 ${ROLES[detail.role] || detail.role}`);
  if (detail.active === false) parts.push("퇴사 처리");
  if (detail.hireChanged) parts.push("입사일 변경");
  if (detail.leaveDaysChanged) parts.push("연차 일수 변경");
  return parts.join(" · ");
}
