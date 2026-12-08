// 내 정보: 소속·권한 확인, 비밀번호 변경(서버 모드)
import { esc, busy, toast } from "../js/ui.js";

export async function render(el, ctx) {
  const me = ctx.me;
  el.innerHTML = `
    ${ctx.header("소속과 권한은 관리자가 정합니다.")}
    <div class="grid grid-2">
      <section class="card">
        <div class="card-head"><h2>내 정보</h2></div>
        <dl class="kv">
          <dt>이름</dt><dd>${esc(me.name)}</dd>
          <dt>이메일</dt><dd>${esc(me.email || "-")}</dd>
          <dt>부서</dt><dd>${esc(me.department || "-")}</dd>
          <dt>직급</dt><dd>${esc(me.position || "-")}</dd>
          <dt>권한</dt><dd>${esc(me.roleLabel)}</dd>
        </dl>
      </section>
      <section class="card">
        <div class="card-head"><h2>비밀번호 변경</h2></div>
        ${ctx.mode === "demo" ? `<p class="notice">데모 모드에서는 비밀번호 없이 사용자를 골라서 들어갑니다.</p>` : `
          <form class="form" id="pwForm">
            <label class="field"><span>새 비밀번호 (8자 이상)</span><input class="input" name="pw" type="password" minlength="8" autocomplete="new-password" required /></label>
            <label class="field"><span>새 비밀번호 확인</span><input class="input" name="pw2" type="password" minlength="8" autocomplete="new-password" required /></label>
            <button class="btn" type="submit">변경</button>
          </form>`}
      </section>
    </div>`;

  const form = el.querySelector("#pwForm");
  if (!form) return;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const fd = new FormData(form);
    if (fd.get("pw") !== fd.get("pw2")) {
      toast("새 비밀번호와 확인이 다릅니다.", "error");
      return;
    }
    busy(form.querySelector("button"), async () => {
      await ctx.api.changePassword(fd.get("pw"));
      form.reset();
      toast("비밀번호를 바꿨습니다.");
    });
  });
}
