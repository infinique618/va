// 조직도·주소록 (입사일 같은 개인 정보는 서버 함수 directory가 빼고 보냅니다)
// 관리자는 여기서 사람을 눌러 바로 수정하고, 구성원을 추가할 수 있습니다. (관리자 화면 구성원 탭과 같은 창)
import { esc, roleBadge, empty, icon } from "../js/ui.js";
import { openMemberForm } from "../js/member-form.js";

export async function render(el, ctx) {
  const isAdmin = ["owner", "admin"].includes(ctx.me.role);
  const data = await ctx.api.rpc("directory");
  const admin = isAdmin ? await ctx.api.rpc("admin_overview") : null;
  const reload = () => render(el, ctx);

  el.innerHTML = `
    ${ctx.header(
      isAdmin ? `구성원 ${data.members.length}명 · 이름을 누르면 바로 수정할 수 있습니다.` : `구성원 ${data.members.length}명`,
      isAdmin ? `<button class="btn" type="button" id="addMember">${icon("plus", 16)}구성원 추가</button>` : "",
    )}
    <section class="card">
      <div class="card-head">
        <input class="input" type="search" id="search" placeholder="이름·직급·이메일 검색" aria-label="구성원 검색" style="max-width:320px" />
      </div>
      <div id="groups"></div>
    </section>`;

  const groupsEl = el.querySelector("#groups");
  const full = (id) => (admin ? admin.members.find((m) => m.id === id) : null);

  const draw = (query = "") => {
    const q = query.trim().toLowerCase();
    const match = (m) => !q || [m.name, m.position, m.email, m.roleLabel].some((v) => String(v || "").toLowerCase().includes(q));
    const groups = data.departments.map((dp) => ({ name: dp.name, members: data.members.filter((m) => m.departmentId === dp.id) }));
    const none = data.members.filter((m) => !m.departmentId || !data.departments.some((dp) => dp.id === m.departmentId));
    if (none.length) groups.push({ name: "부서 없음", members: none });
    const person = (m) => {
      const inner = `
        <span class="avatar">${esc(m.name.slice(0, 1))}</span>
        <strong>${esc(m.name)} ${roleBadge(m.role, m.roleLabel)}</strong>
        <small>${esc([m.position, m.email].filter(Boolean).join(" · ") || "-")}</small>`;
      return isAdmin
        ? `<button class="person editable" type="button" data-member="${esc(m.id)}" aria-label="${esc(m.name)} 수정">${inner}</button>`
        : `<div class="person">${inner}</div>`;
    };
    const html = groups
      .map((g) => ({ ...g, members: g.members.filter(match) }))
      .filter((g) => g.members.length)
      .map((g) => `
        <div class="dept">
          <h3>${esc(g.name)} <small>${g.members.length}명</small></h3>
          <div class="people">${g.members.map(person).join("")}</div>
        </div>`).join("");
    groupsEl.innerHTML = html || empty("찾는 구성원이 없습니다.");

    groupsEl.querySelectorAll("[data-member]").forEach((button) => {
      button.addEventListener("click", () => openMemberForm(ctx, admin, full(button.dataset.member), reload));
    });
  };

  el.querySelector("#search").addEventListener("input", (event) => draw(event.target.value));
  const add = el.querySelector("#addMember");
  if (add) add.addEventListener("click", () => openMemberForm(ctx, admin, null, reload));
  draw();
}

