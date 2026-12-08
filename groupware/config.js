// =====================================================================
// 고객사 설정 파일
// 그룹웨어를 고객사에 맞출 때는 보통 이 파일만 바꿉니다.
// =====================================================================

export const CONFIG = {
  // demo   : 서버 없이 브라우저 안 데이터베이스로 실행 (데이터는 이 브라우저에만 저장)
  // server : Supabase 서버에 연결 (README의 "서버 연결" 참고)
  mode: "demo",

  server: {
    url: "",            // 예: https://xxxx.supabase.co
    publishableKey: "", // 예: sb_publishable_...
  },

  brand: {
    productName: "그룹웨어",
    logo: "./logo.svg",
    accent: "#2f5bea", // 대표 색 (버튼·선택 표시)
  },

  // 메뉴에 보일 모듈과 순서. 목록에서 빼면 메뉴에서 사라집니다.
  // 준비 중 모듈(calendar, board, booking, expense, files)은 예정 기능 안내 화면이 열립니다.
  modules: ["home", "leave", "approvals", "directory", "calendar", "board", "booking", "expense", "files", "admin"],
};
