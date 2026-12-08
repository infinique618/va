// =====================================================================
// 구성원 추가·수정 창 (관리자 화면의 구성원 탭과 조직도에서 같이 씀)
//   data   : admin_overview 결과 (부서 목록, 연차 기준, 내 권한)
//   member : 수정할 구성원 (비우면 새로 추가)
//   onSaved: 저장 후 새 admin_overview 결과를 받아 화면을 다시 그리는 함수
// =====================================================================

import { esc, busy, toast, openModal, confirmBox } from "./ui.js";

export function openMemberForm(ctx, data, member, onSaved) {
  const isNew = !member;
  const m = member || { name: "", email: "", departmentId: null, position: "", role: "member", hireDate: "", leaveDays: null, active: true, hasLogin: false };
  const owner = data.myRole === "owner";
  const roles = [
    { value: "owner", label: "최고 관리자", ownerOnly: true, hideOnNew: true },
    { value: "admin", label: "관리자", ownerOnly: true },
    { value: "manager", label: "결재권자" },
    { value: "member", label: "구성원" },
  ].filter((r) => (!r.ownerOnly || owner || r.value === m.role) && !(isNew && r.hideOnNew));
  const server = ctx.mode === "server";

  openModal(isNew ? "구성원 추가" : `${m.name} 수정`, `
    <form id="memberForm">
      <div class="modal-body form">
        <div class="form-row">
          <label class="field"><span>이름</span><input class="input" name="name" maxlength="30" value="${esc(m.name)}" required /></label>
          <label class="field"><span>이메일 (로그인 아이디)</span><input class="input" name="email" type="email" value="${esc(m.email || "")}" ${server && isNew ? "required" : ""} /></label>
        </div>
        <div class="form-row">
          <label class="field"><span>부서</span><select class="select" name="department">
            <option value="">부서 없음</option>
            ${data.departments.map((d) => `<option value="${esc(d.id)}" ${d.id === m.departmentId ? "selected" : ""}>${esc(d.name)}</option>`).join("")}
          </select></label>
          <label class="field"><span>직급</span><input class="input" name="position" maxlength="20" value="${esc(m.position || "")}" /></label>
        </div>
        <div class="form-row">
          <label class="field"><span>권한</span><select class="select" name="role">
            ${roles.map((r) => `<option value="${r.value}" ${r.value === m.role ? "selected" : ""}>${esc(r.label)}</option>`).join("")}
          </select><small>결재권자 이상만 결재선에 넣을 수 있습니다.</small></label>
          <label class="field"><span>입사일</span><input class="input" name="hire" type="date" value="${esc(m.hireDate || "")}" /></label>
        </div>
        <label class="field"><span>연차 일수</span><input class="input" name="leaveDays" type="number" min="0" max="60" step="1" value="${m.leaveDays ?? ""}" placeholder="비우면 기본 ${esc(data.policy.defaultDays)}일" /></label>
        ${isNew && server ? `<label class="field"><span>처음 비밀번호 (8자 이상)</span><input class="input" name="password" type="password" minlength="8" autocomplete="new-password" required /><small>구성원이 처음 로그인한 뒤 내 정보에서 바꿉니다.</small></label>` : ""}
        ${isNew && !server ? `<p class="notice">데모 모드에서는 로그인 계정이 자동으로 생깁니다. 로그인 화면의 사용자 목록에 추가됩니다.</p>` : ""}
        ${!isNew && server && !m.hasLogin ? `<label class="field"><span>로그인 계정 만들기 (처음 비밀번호)</span><input class="input" name="password" type="password" minlength="8" autocomplete="new-password" /><small>입력하면 위 이메일로 로그인 계정을 만듭니다.</small></label>` : ""}
      </div>
      <div class="modal-foot">
        ${!isNew && m.id !== ctx.me.id ? (m.active
          ? `<button class="btn danger" type="button" data-status="resign">퇴사 처리</button>`
          : `<button class="btn ghost" type="button" data-status="rejoin">재직으로 되돌리기</button>`) : ""}
        <span class="spacer"></span>
        <button class="btn" type="submit">${isNew ? "추가" : "저장"}</button>
      </div>
    </form>`, (dialog, close) => {
    const form = dialog.querySelector("#memberForm");

    // 퇴사·재직 복귀는 저장과 따로, 확인 창을 한 번 더 거칩니다.
    const statusButton = dialog.querySelector("[data-status]");
    if (statusButton) {
      statusButton.addEventListener("click", async () => {
        const resign = statusButton.dataset.status === "resign";
        let info;
        try {
          info = await ctx.api.rpc("admin_member_status_info", { p_id: m.id });
        } catch (error) {
          toast(error.message, "error");
          return;
        }
        const details = resign
          ? [
            "로그인할 수 없게 되고, 조직도와 결재자 목록에서 빠집니다.",
            "휴가 기록과 결재 문서는 지우지 않고 남겨 둡니다.",
            info.waitingApprovals ? `이 사람이 결재할 차례인 문서가 ${info.waitingApprovals}건 있습니다. 퇴사 후에는 관리자가 취소하고 다시 올려야 합니다.` : "",
            info.ownPending ? `이 사람이 올린 문서 중 결재가 끝나지 않은 문서가 ${info.ownPending}건 있습니다.` : "",
            "나중에 관리자 화면 구성원 탭에서 재직으로 되돌릴 수 있습니다.",
          ].filter(Boolean)
          : ["다시 로그인할 수 있고, 조직도와 결재자 목록에 다시 보입니다."];
        const ok = await confirmBox(
          resign ? `${m.name}님을 퇴사 처리할까요?` : `${m.name}님을 재직으로 되돌릴까요?`,
          resign ? "퇴사 처리" : "되돌리기",
          resign,
          details,
        );
        if (!ok) return;
        busy(statusButton, async () => {
          const next = await ctx.api.rpc("admin_set_member_active", { p_id: m.id, p_active: !resign });
          close();
          toast(resign ? `${m.name}님을 퇴사 처리했습니다.` : `${m.name}님을 재직으로 되돌렸습니다.`);
          onSaved(next);
        });
      });
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const fd = new FormData(form);
      const leaveDays = fd.get("leaveDays");
      const params = {
        p_name: fd.get("name"),
        p_email: fd.get("email") || null,
        p_department: fd.get("department") || null,
        p_position: fd.get("position") || null,
        p_role: fd.get("role"),
        p_hire: fd.get("hire") || null,
        p_leave_days: leaveDays === null || leaveDays === "" ? null : Number(leaveDays),
      };
      busy(form.querySelector("button[type=submit]"), async () => {
        let next;
        if (isNew) {
          const added = await ctx.api.rpc("admin_add_member", params);
          if (server) {
            await ctx.api.accountCall("create_login", { memberId: added.id, email: params.p_email, password: fd.get("password") });
          } else {
            await ctx.api.rpc("demo_link_login", { p_member: added.id });
          }
          next = await ctx.api.rpc("admin_overview");
          toast(`${params.p_name}님을 추가했습니다.`);
        } else {
          next = await ctx.api.rpc("admin_save_member", { p_id: m.id, ...params, p_active: m.active });
          if (server && !m.hasLogin && fd.get("password")) {
            await ctx.api.accountCall("create_login", { memberId: m.id, email: params.p_email, password: fd.get("password") });
            next = await ctx.api.rpc("admin_overview");
          }
          toast(`${params.p_name}님 정보를 저장했습니다.`);
        }
        close();
        onSaved(next);
      });
    });
  });
}
