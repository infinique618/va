// =====================================================================
// 데이터 연결 창구
// 화면(모듈)은 이 파일의 api만 씁니다. 데모·서버 중 어디에 붙었는지는 몰라도 됩니다.
// =====================================================================

import { CONFIG } from "../config.js";

let backend = null;

export async function initBackend(onProgress) {
  backend = CONFIG.mode === "server" ? await import("./backend-server.js") : await import("./backend-demo.js");
  await backend.init(CONFIG, onProgress);
}

export const api = {
  mode: () => CONFIG.mode,

  // 데이터베이스 함수 호출. 예: api.rpc("leave_overview")
  rpc: (name, params = {}) => backend.rpc(name, params),

  // 로그인 상태
  userId: () => backend.userId(),
  signOut: () => backend.signOut(),

  // 서버 모드: 이메일 로그인, 계정 관련 서버 함수
  signIn: (email, password) => backend.signIn(email, password),
  accountCall: (action, body) => backend.accountCall(action, body),
  changePassword: (password) => backend.changePassword(password),

  // 데모 모드: 사용자 고르기, 데이터 초기화
  demoUsers: () => backend.demoUsers(),
  demoSignIn: (userId) => backend.demoSignIn(userId),
  demoReset: () => backend.reset(),
};
