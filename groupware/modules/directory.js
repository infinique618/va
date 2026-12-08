// 조직도·주소록 (입사일 같은 개인 정보는 서버 함수 directory가 빼고 보냅니다)
import { esc, roleBadge, empty } from "../js/ui.js";

export async function render(el, ctx) {
  const data = await ctx.api.rpc("directory");

  el.innerHTML = `
    ${ctx.header(`구성원 ${data.members.length}명`)}
    <section class="card">
      <div class="card-head">
        <input class="input" type="search" id="search" placeholder="이름·직급·이메일 검색" aria-label="구성원 검색" style="max-width:320px" />
      </div>
      <div id="groups"></div>
    </section>`;

  const groupsEl = el.querySelector("#groups");
  const draw = (query = "") => {
    const q = query.trim().toLowerCase();
    const match = (m) => !q || [m.name, m.position, m.email, m.roleLabel].some((v) => String(v || "").toLowerCase().includes(q));
    const groups = data.departments.map((dp) => ({ name: dp.name, members: data.members.filter((m) => m.departmentId === dp.id) }));
    const none = data.members.filter((m) => !m.departmentId || !data.departments.some((dp) => dp.id === m.departmentId));
    if (none.length) groups.push({ name: "부서 없음", members: none });
    const html = groups
      .map((g) => ({ ...g, members: g.members.filter(match) }))
      .filter((g) => g.members.length)
      .map((g) => `
        <div class="dept">
          <h3>${esc(g.name)} <small>${g.members.length}명</small></h3>
          <div class="people">${g.members.map((m) => `
            <div class="person">
              <span class="avatar">${esc(m.name.slice(0, 1))}</span>
              <strong>${esc(m.name)} ${roleBadge(m.role, m.roleLabel)}</strong>
              <small>${esc([m.position, m.email].filter(Boolean).join(" · ") || "-")}</small>
            </div>`).join("")}
          </div>
        </div>`).join("");
    groupsEl.innerHTML = html || empty("찾는 구성원이 없습니다.");
  };
  el.querySelector("#search").addEventListener("input", (event) => draw(event.target.value));
  draw();
}
