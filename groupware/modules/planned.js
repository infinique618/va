// 준비 중 모듈: 예정 기능과 만들 때 쓰는 공통 기능을 보여 주는 자리
// 실제로 만들 때는 이 파일 대신 modules/<이름>.js를 만들고 js/modules.js의 load를 바꿉니다.
import { esc } from "../js/ui.js";

// 예정 기능 안내. 새 모듈을 만들기 전에 메뉴에 먼저 보여 줄 때 씁니다.
// 예) js/modules.js에 booking: { title: "자원 예약", icon: "booking", planned: true, load: () => import("../modules/planned.js") }
const PLANS = {
  booking: {
    summary: "회의실·차량·장비를 시간 단위로 예약합니다.",
    features: ["자원별 예약 현황", "시간 겹침 막기", "승인이 필요한 자원은 결재로 연결"],
    uses: ["결재 엔진(documents)", "캘린더", "알림"],
    tables: ["resources (자원)", "bookings (예약)"],
  },
};

export async function render(el, ctx) {
  const plan = PLANS[ctx.id] || { summary: "", features: [], uses: [], tables: [] };
  el.innerHTML = `
    ${ctx.header(plan.summary)}
    <div class="grid grid-3">
      <section class="card">
        <div class="card-head"><h2>예정 기능</h2></div>
        <ul class="plan-list">${plan.features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
      </section>
      <section class="card">
        <div class="card-head"><h2>같이 쓰는 공통 기능</h2></div>
        <ul class="plan-list">${plan.uses.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
      </section>
      <section class="card">
        <div class="card-head"><h2>추가할 데이터</h2></div>
        <ul class="plan-list">${plan.tables.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
      </section>
    </div>
    <section class="card">
      <div class="card-head"><h2>만드는 순서</h2></div>
      <ul class="plan-list">
        <li><span class="code">db/schema.sql</span>에 테이블과 화면용 함수를 추가하고, 결재가 필요하면 <span class="code">on_document_decided</span>에 한 줄을 넣습니다.</li>
        <li><span class="code">modules/${esc(ctx.id)}.js</span>를 만들고 <span class="code">js/modules.js</span>에서 이 모듈의 load를 새 파일로 바꿉니다.</li>
        <li>데모 모드에서 권한별로 확인한 뒤 서버에 같은 SQL을 적용합니다.</li>
      </ul>
    </section>`;
}
