// 공지·게시판: 공지(관리자만, 상단 고정·필독 읽음 확인)와 자유 게시판, 댓글
// 주소: #/board(목록) · #/board/notice · #/board/free · #/board/new · #/board/<글 id> · #/board/<글 id>/edit
import { esc, busy, toast, confirmBox, empty, icon, dateTime } from "../js/ui.js";

const TABS = [
  { id: "all", label: "전체" },
  { id: "notice", label: "공지" },
  { id: "free", label: "자유" },
];

export async function render(el, ctx) {
  const [first, second] = ctx.rest;
  if (first === "new") return renderForm(el, ctx, null);
  if (first && !TABS.some((t) => t.id === first)) {
    return second === "edit" ? renderForm(el, ctx, first) : renderPost(el, ctx, first);
  }
  return renderList(el, ctx, first || "all");
}

async function renderList(el, ctx, tab) {
  const data = await ctx.api.rpc("board_list", { p_kind: tab === "all" ? null : tab });
  el.innerHTML = `
    ${ctx.header(data.unreadRequired ? `아직 읽지 않은 필독 공지가 ${data.unreadRequired}건 있습니다.` : "공지와 자유 게시판을 함께 봅니다.",
      `<a class="btn" href="#/board/new">${icon("plus", 16)}글쓰기</a>`)}
    <section class="card">
      <div class="tabs" role="tablist">
        ${TABS.map((t) => `<button type="button" role="tab" data-tab="${t.id}" aria-selected="${t.id === tab}">${esc(t.label)}</button>`).join("")}
      </div>
      ${data.posts.length ? `
        <div class="table-wrap"><table class="table">
          <thead><tr><th>구분</th><th>제목</th><th>작성자</th><th>작성</th></tr></thead>
          <tbody>${data.posts.map((p) => `
            <tr class="clickable ${p.read ? "" : "unread"}" data-post="${esc(p.id)}" tabindex="0">
              <td>${p.kind === "notice" ? `<span class="badge pending">공지</span>${p.required ? ' <span class="badge rejected">필독</span>' : ""}` : '<span class="badge">자유</span>'}</td>
              <td class="text-left">${p.pinned ? `<span class="pin" title="상단 고정">${icon("pin", 14)}</span>` : ""}${p.read ? "" : '<span class="new-dot" aria-label="안 읽음"></span>'}${esc(p.title)}${p.comments ? ` <span class="comment-count">[${esc(p.comments)}]</span>` : ""}</td>
              <td>${esc(p.author)}</td><td>${esc(dateTime(p.createdAt))}</td>
            </tr>`).join("")}
          </tbody>
        </table></div>` : empty("글이 없습니다.")}
    </section>`;

  el.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => ctx.go(button.dataset.tab === "all" ? "#/board" : `#/board/${button.dataset.tab}`));
  });
  el.querySelectorAll("[data-post]").forEach((row) => {
    const open = () => ctx.go(`#/board/${row.dataset.post}`);
    row.addEventListener("click", open);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter") open();
    });
  });
}

async function renderPost(el, ctx, id) {
  const p = await ctx.api.rpc("post_detail", { p_id: id });
  ctx.refreshCounts();
  el.innerHTML = `
    ${ctx.header("", `<a class="btn ghost" href="#/board">${icon("back", 16)}목록</a>`)}
    <div class="grid ${p.reads ? "grid-side" : ""}">
      <section class="card">
        <div class="card-head" style="align-items:flex-start">
          <div>
            <p class="stat-label">${p.kind === "notice" ? "공지" : "자유 게시판"}${p.required ? " · 필독" : ""}${p.pinned ? " · 상단 고정" : ""}</p>
            <h2 style="margin-top:4px;font-size:19px">${esc(p.title)}</h2>
            <div class="doc-meta"><span>${esc(p.author)}</span><span>${esc(dateTime(p.createdAt))}</span></div>
          </div>
          ${p.canEdit ? `<span style="display:flex;gap:6px">
            <a class="btn ghost small" href="#/board/${esc(p.id)}/edit">수정</a>
            <button class="btn danger small" type="button" id="deletePost">삭제</button></span>` : ""}
        </div>
        <div class="doc-body">${esc(p.body || "내용 없음")}</div>

        <h3 class="sub-title">댓글 ${p.comments.length}</h3>
        ${p.comments.length ? `<ul class="list">${p.comments.map((c) => `
          <li style="align-items:flex-start">
            <span style="flex:1"><strong>${esc(c.author)}</strong> <span class="time" style="margin-left:6px">${esc(dateTime(c.createdAt))}</span><br />${esc(c.body)}</span>
            ${c.canDelete ? `<button class="icon-btn" type="button" data-del-comment="${esc(c.id)}" aria-label="댓글 삭제">${icon("trash", 14)}</button>` : ""}
          </li>`).join("")}</ul>` : ""}
        <form class="comment-form" id="commentForm">
          <input class="input" name="body" maxlength="1000" placeholder="댓글 쓰기" aria-label="댓글" required />
          <button class="btn" type="submit">등록</button>
        </form>
      </section>
      ${p.reads ? `
        <section class="card">
          <div class="card-head"><h2>읽음 현황</h2><p>관리자만 보입니다</p></div>
          <p class="stat-value">${esc(p.reads.read)}<small>/ ${esc(p.reads.total)}명</small></p>
          ${p.reads.unread.length ? `<p class="stat-note" style="margin-top:10px">안 읽은 사람</p><p style="margin-top:4px;font-weight:600">${p.reads.unread.map(esc).join(", ")}</p>` : `<p class="stat-note">모두 읽었습니다.</p>`}
        </section>` : ""}
    </div>`;

  const commentForm = el.querySelector("#commentForm");
  commentForm.addEventListener("submit", (event) => {
    event.preventDefault();
    busy(commentForm.querySelector("button"), async () => {
      await ctx.api.rpc("comment_add", { p_post: id, p_body: new FormData(commentForm).get("body") });
      await renderPost(el, ctx, id);
    });
  });
  el.querySelectorAll("[data-del-comment]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!(await confirmBox("댓글을 삭제할까요?", "삭제", true))) return;
      busy(button, async () => {
        await ctx.api.rpc("comment_delete", { p_id: button.dataset.delComment });
        await renderPost(el, ctx, id);
      });
    });
  });
  const del = el.querySelector("#deletePost");
  if (del) {
    del.addEventListener("click", async () => {
      if (!(await confirmBox(`"${p.title}" 글을 삭제할까요? 댓글도 함께 지워집니다.`, "삭제", true))) return;
      busy(del, async () => {
        await ctx.api.rpc("post_delete", { p_id: id });
        toast("글을 삭제했습니다.");
        ctx.go("#/board");
      });
    });
  }
}

async function renderForm(el, ctx, id) {
  const isAdmin = ["owner", "admin"].includes(ctx.me.role);
  const p = id ? await ctx.api.rpc("post_detail", { p_id: id }) : { kind: isAdmin ? "notice" : "free", title: "", body: "", pinned: false, required: false };
  el.innerHTML = `
    ${ctx.header(id ? "글을 고칩니다." : "새 글을 씁니다.", `<a class="btn ghost" href="${id ? `#/board/${esc(id)}` : "#/board"}">${icon("back", 16)}취소</a>`)}
    <section class="card">
      <form class="form" id="postForm">
        <div class="form-row">
          <label class="field"><span>게시판</span><select class="select" name="kind">
            ${isAdmin ? `<option value="notice" ${p.kind === "notice" ? "selected" : ""}>공지</option>` : ""}
            <option value="free" ${p.kind === "free" ? "selected" : ""}>자유</option>
          </select>${isAdmin ? "" : "<small>공지는 관리자만 쓸 수 있습니다.</small>"}</label>
          <div class="field" data-notice>
            <span>공지 설정</span>
            <label class="check"><input type="checkbox" name="pinned" ${p.pinned ? "checked" : ""} /><span>목록 맨 위에 고정</span></label>
            <label class="check"><input type="checkbox" name="required" ${p.required ? "checked" : ""} /><span>필독 (누가 읽었는지 확인)</span></label>
          </div>
        </div>
        <label class="field"><span>제목</span><input class="input" name="title" maxlength="100" value="${esc(p.title)}" required /></label>
        <label class="field"><span>내용</span><textarea class="textarea" name="body" rows="10">${esc(p.body)}</textarea></label>
        <div><button class="btn" type="submit">${id ? "저장" : "올리기"}</button></div>
      </form>
    </section>`;

  const form = el.querySelector("#postForm");
  const notice = form.querySelector("[data-notice]");
  const sync = () => { notice.hidden = form.querySelector('[name="kind"]').value !== "notice"; };
  form.querySelector('[name="kind"]').addEventListener("change", sync);
  sync();
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const fd = new FormData(form);
    busy(form.querySelector('button[type="submit"]'), async () => {
      const result = await ctx.api.rpc("post_save", {
        p_id: id || null, p_kind: fd.get("kind"), p_title: fd.get("title"), p_body: fd.get("body") || "",
        p_pinned: fd.get("pinned") === "on", p_required: fd.get("required") === "on",
      });
      toast(id ? "글을 저장했습니다." : fd.get("kind") === "notice" ? "공지를 올렸습니다. 모든 구성원에게 알림이 갑니다." : "글을 올렸습니다.");
      ctx.go(`#/board/${result.id}`);
    });
  });
}
