// 준비 중 모듈: 예정 기능과 만들 때 쓰는 공통 기능을 보여 주는 자리
// 실제로 만들 때는 이 파일 대신 modules/<이름>.js를 만들고 js/modules.js의 load를 바꿉니다.
import { esc } from "../js/ui.js";

const PLANS = {
  calendar: {
    summary: "개인·부서·전사 일정을 한 달력에서 봅니다. 승인된 휴가는 자동으로 표시됩니다.",
    features: ["월·주 보기, 개인·부서·전사 일정 구분", "승인된 휴가 자동 표시 (근태·휴가 모듈과 연결)", "일정 공유 범위 지정", "회의실 예약과 연결"],
    uses: ["근태·휴가의 leave_requests", "알림(notifications)", "권한(members.role)"],
    tables: ["events (일정)", "event_attendees (참석자)"],
  },
  board: {
    summary: "전사 공지와 부서 게시판. 필독 공지는 읽음 여부를 확인합니다.",
    features: ["전사 공지·부서 게시판", "필독 공지 읽음 확인", "첨부 파일", "댓글"],
    uses: ["알림(notifications)", "파일 저장소", "부서(departments)"],
    tables: ["posts (글)", "post_reads (읽음)", "post_comments (댓글)"],
  },
  booking: {
    summary: "회의실·차량·장비를 시간 단위로 예약합니다.",
    features: ["자원별 예약 현황", "시간 겹침 막기", "승인이 필요한 자원은 결재로 연결"],
    uses: ["결재 엔진(documents)", "캘린더", "알림"],
    tables: ["resources (자원)", "bookings (예약)"],
  },
  expense: {
    summary: "법인카드·개인 지출을 영수증과 함께 올리고 결재로 정산합니다.",
    features: ["지출 항목·금액·영수증 첨부", "결재 승인 후 정산 완료 처리", "월별 지출 내역 내려받기"],
    uses: ["결재 엔진(documents, on_document_decided)", "파일 저장소", "변경 기록(audit_logs)"],
    tables: ["expense_claims (정산 신청)", "expense_items (지출 항목)"],
  },
  files: {
    summary: "회사·부서 문서를 폴더로 보관하고 권한별로 엽니다.",
    features: ["폴더·파일 올리기", "부서·권한별 열람 범위", "최근 문서·검색"],
    uses: ["파일 저장소(Supabase Storage)", "부서·권한"],
    tables: ["folders (폴더)", "files (파일 정보)"],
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
