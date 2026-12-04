// 로그인 상태. 과제 1은 메모리에만 보관해 새로고침하면 로그아웃됐다.
// 변경: sessionStorage에 보관해 같은 탭에서는 새로고침해도 유지, 탭을 닫으면 사라짐 (가정 A5)
import { reactive } from 'vue';

const KEY = 'game-test-feedback.session';

function restore() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (saved?.accessToken && saved?.user) return saved;
  } catch { /* 손상된 값은 무시 */ }
  return { accessToken: '', user: null };
}

export const session = reactive(restore());

export function saveSession({ accessToken, user }) {
  session.accessToken = accessToken;
  session.user = user;
  sessionStorage.setItem(KEY, JSON.stringify({ accessToken, user }));
}

export function clearSession() {
  session.accessToken = '';
  session.user = null;
  sessionStorage.removeItem(KEY);
}
