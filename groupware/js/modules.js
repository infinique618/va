// =====================================================================
// 모듈 등록부
// 새 기능은 modules/ 폴더에 파일을 만들고 여기에 한 줄을 추가한 뒤, config.js의 modules에 이름을 넣습니다.
//
//   title  : 메뉴 이름
//   icon   : js/ui.js의 아이콘 이름
//   roles  : 볼 수 있는 권한 (없으면 모두)
//   planned: 준비 중 모듈 (예정 기능 안내 화면)
//   count  : 메뉴 옆 숫자 (app_bootstrap의 counts 값)
//   hidden : 메뉴에는 안 보이는 화면
// =====================================================================

export const MODULES = {
  home: { title: "홈", icon: "home", load: () => import("../modules/home.js") },
  leave: { title: "근태·휴가", icon: "leave", load: () => import("../modules/leave.js") },
  approvals: { title: "전자결재", icon: "approval", count: "todo", load: () => import("../modules/approvals.js") },
  directory: { title: "조직도", icon: "people", load: () => import("../modules/directory.js") },

  calendar: { title: "캘린더", icon: "calendar", planned: true, load: () => import("../modules/planned.js") },
  board: { title: "공지·게시판", icon: "board", planned: true, load: () => import("../modules/planned.js") },
  booking: { title: "자원 예약", icon: "booking", planned: true, load: () => import("../modules/planned.js") },
  expense: { title: "경비 정산", icon: "expense", planned: true, load: () => import("../modules/planned.js") },
  files: { title: "문서함", icon: "files", planned: true, load: () => import("../modules/planned.js") },

  admin: { title: "관리자", icon: "settings", roles: ["owner", "admin"], load: () => import("../modules/admin.js") },
  profile: { title: "내 정보", icon: "user", hidden: true, load: () => import("../modules/profile.js") },
};
