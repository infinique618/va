// 문서함: 폴더별 파일 보관. 전사 폴더는 모두, 부서 폴더는 그 부서와 관리자만 봅니다.
// 폴더 만들기·고치기·삭제는 관리자가 이 화면에서 바로 합니다. 파일은 볼 수 있는 사람이면 누구나 올립니다.
import { esc, busy, toast, confirmBox, openModal, empty, icon, bytes, readFile, downloadFile, dateTime } from "../js/ui.js";

const MAX_SIZE = 5 * 1024 * 1024;

export async function render(el, ctx) {
  const data = await ctx.api.rpc("files_overview", { p_folder: ctx.rest[0] || null });
  const folder = data.folders.find((f) => f.id === data.folderId);
  const reload = () => render(el, ctx);

  el.innerHTML = `
    ${ctx.header("폴더별로 파일을 보관하고 내려받습니다.", data.canManage ? `<button class="btn ghost" type="button" id="addFolder">${icon("plus", 16)}폴더 추가</button>` : "")}
    <div class="files-layout">
      <section class="card folder-list">
        <div class="card-head"><h2>폴더</h2></div>
        ${data.folders.length ? `<nav>${data.folders.map((f) => `
          <a href="#/files/${esc(f.id)}" class="${f.id === data.folderId ? "active" : ""}">
            ${icon("files", 16)}<span>${esc(f.name)}</span><small>${f.department ? esc(f.department) : "전사"} · ${esc(f.count)}</small>
          </a>`).join("")}</nav>` : empty(data.canManage ? "폴더가 없습니다. 폴더 추가를 눌러 만드세요." : "볼 수 있는 폴더가 없습니다.")}
      </section>

      <section class="card">
        ${folder ? `
          <div class="card-head">
            <div><h2>${esc(folder.name)}</h2><p>${folder.department ? `${esc(folder.department)}와 관리자만 볼 수 있습니다.` : "회사 전체가 볼 수 있습니다."}</p></div>
            <span style="display:flex;gap:6px;flex-wrap:wrap">
              ${data.canManage ? `<button class="btn ghost small" type="button" id="editFolder">폴더 수정</button>` : ""}
              <label class="btn small upload-btn">${icon("upload", 14)}파일 올리기<input type="file" id="upload" multiple hidden /></label>
            </span>
          </div>
          ${data.files.length ? `
            <div class="table-wrap"><table class="table">
              <thead><tr><th>이름</th><th>크기</th><th>올린 사람</th><th>올린 날</th><th>관리</th></tr></thead>
              <tbody>${data.files.map((f) => `
                <tr>
                  <td class="text-left">${esc(f.name)}</td><td>${esc(bytes(f.size))}</td><td>${esc(f.owner || "-")}</td><td>${esc(dateTime(f.createdAt))}</td>
                  <td><span style="display:inline-flex;gap:6px">
                    <button class="btn ghost small" type="button" data-download="${esc(f.id)}">${icon("download", 14)}내려받기</button>
                    ${f.canDelete ? `<button class="btn danger small" type="button" data-delete="${esc(f.id)}" data-name="${esc(f.name)}">삭제</button>` : ""}
                  </span></td>
                </tr>`).join("")}
              </tbody>
            </table></div>` : empty("파일이 없습니다. 파일 올리기를 눌러 추가하세요.")}
          <p class="footnote">파일은 하나에 5MB까지 올릴 수 있습니다.</p>` : empty("폴더를 고르세요.")}
      </section>
    </div>`;

  const upload = el.querySelector("#upload");
  if (upload) {
    upload.addEventListener("change", async () => {
      const picked = [...upload.files];
      upload.value = "";
      let done = 0;
      for (const file of picked) {
        if (file.size > MAX_SIZE) {
          toast(`"${file.name}" 파일은 5MB를 넘어 올릴 수 없습니다.`, "error");
          continue;
        }
        try {
          const f = await readFile(file);
          await ctx.api.rpc("file_upload", { p_folder: folder.id, p_name: f.name, p_mime: f.mime, p_size: f.size, p_data: f.data });
          done += 1;
        } catch (error) {
          toast(error.message, "error");
        }
      }
      if (done) toast(`파일 ${done}개를 올렸습니다.`);
      reload();
    });
  }

  el.querySelectorAll("[data-download]").forEach((button) => {
    button.addEventListener("click", () => busy(button, async () => {
      const f = await ctx.api.rpc("file_download", { p_id: button.dataset.download });
      downloadFile(f.name, f.mime, f.data);
    }));
  });
  el.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!(await confirmBox(`"${button.dataset.name}" 파일을 삭제할까요?`, "삭제", true, ["삭제한 파일은 되돌릴 수 없습니다."]))) return;
      busy(button, async () => {
        await ctx.api.rpc("file_delete", { p_id: button.dataset.delete });
        toast("파일을 삭제했습니다.");
        reload();
      });
    });
  });

  const add = el.querySelector("#addFolder");
  if (add) add.addEventListener("click", () => folderForm(ctx, data, null));
  const edit = el.querySelector("#editFolder");
  if (edit) edit.addEventListener("click", () => folderForm(ctx, data, folder));
}

// 폴더 만들기·수정·삭제 (관리자)
function folderForm(ctx, data, folder) {
  const isNew = !folder;
  openModal(isNew ? "폴더 추가" : "폴더 수정", `
    <form id="folderForm">
      <div class="modal-body form">
        <label class="field"><span>폴더 이름</span><input class="input" name="name" maxlength="40" value="${esc(folder ? folder.name : "")}" required /></label>
        <label class="field"><span>볼 수 있는 사람</span><select class="select" name="department">
          <option value="">회사 전체</option>
          ${(data.departments || []).map((d) => `<option value="${esc(d.id)}" ${folder && folder.departmentId === d.id ? "selected" : ""}>${esc(d.name)}만 (관리자 포함)</option>`).join("")}
        </select></label>
      </div>
      <div class="modal-foot">
        ${isNew ? "" : `<button class="btn danger" type="button" id="deleteFolder">폴더 삭제</button>`}
        <span class="spacer"></span>
        <button class="btn" type="submit">${isNew ? "만들기" : "저장"}</button>
      </div>
    </form>`, (dialog, close) => {
    const form = dialog.querySelector("#folderForm");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const fd = new FormData(form);
      busy(form.querySelector('button[type="submit"]'), async () => {
        const result = await ctx.api.rpc("folder_save", { p_id: folder ? folder.id : null, p_name: fd.get("name"), p_department: fd.get("department") || null });
        close();
        toast(isNew ? "폴더를 만들었습니다." : "폴더를 저장했습니다.");
        goOrReload(ctx, `#/files/${result.id}`);
      });
    });
    const del = dialog.querySelector("#deleteFolder");
    if (del) {
      del.addEventListener("click", async () => {
        const details = folder.count ? [`안에 있는 파일 ${folder.count}개도 함께 삭제됩니다.`, "삭제한 폴더와 파일은 되돌릴 수 없습니다."] : ["삭제한 폴더는 되돌릴 수 없습니다."];
        if (!(await confirmBox(`${folder.name} 폴더를 삭제할까요?`, "삭제", true, details))) return;
        busy(del, async () => {
          await ctx.api.rpc("folder_delete", { p_id: folder.id });
          close();
          toast("폴더를 삭제했습니다.");
          goOrReload(ctx, "#/files");
        });
      });
    }
  });
}

// 같은 주소면 화면만 다시 그리고, 다른 주소면 이동합니다.
function goOrReload(ctx, path) {
  if (location.hash === path) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else ctx.go(path);
}
