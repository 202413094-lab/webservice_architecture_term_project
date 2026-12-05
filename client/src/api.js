// 출처: 과제 1 frontend-vue/src/api.js (request(), Bearer 헤더, 401이면 로그인 해제, 오류 객체에 status·code)
// 변경: 회원가입·모집글 API, sessionStorage 세션, 상대경로 /api만 호출 (배포 후 localhost 호출 방지)
import { session, saveSession, clearSession } from './session.js';

export async function request(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (session.accessToken) headers.Authorization = `Bearer ${session.accessToken}`;
  let response;
  try {
    response = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error('서버에 연결하지 못했습니다. 네트워크 상태를 확인하세요.'), { status: 0 });
  }
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* JSON이 아닌 응답 */ }
  if (!response.ok) {
    if (response.status === 401) clearSession();
    const error = new Error(data?.message || `요청을 처리하지 못했습니다. (HTTP ${response.status})`);
    error.status = response.status;
    error.code = data?.code;
    throw error;
  }
  return data;
}

export const auth = {
  async login(email, password) {
    const data = await request('/auth/login', { method: 'POST', body: { email, password } });
    saveSession(data);
    return data.user;
  },
  async signup(email, nickname, password) {
    const data = await request('/auth/signup', { method: 'POST', body: { email, nickname, password } });
    saveSession(data);
    return data.user;
  },
  logout: clearSession,
};

export const recruitments = {
  list: ({ page = 1, search = '', sort = 'latest', available = false } = {}) => {
    const params = new URLSearchParams({ page, limit: 10, sort });
    if (search) params.set('search', search);
    if (available) params.set('available', 'true');
    return request(`/recruitments?${params}`);
  },
  listMine: () => request('/me/recruitments'),
  get: (id) => request(`/recruitments/${id}`),
  create: (input) => request('/recruitments', { method: 'POST', body: input }),
  update: (id, input) => request(`/recruitments/${id}`, { method: 'PUT', body: input }),
  close: (id) => request(`/recruitments/${id}/close`, { method: 'POST' }),
  remove: (id) => request(`/recruitments/${id}`, { method: 'DELETE' }),
};

export const applications = {
  apply: (recruitmentId) => request(`/recruitments/${recruitmentId}/applications`, { method: 'POST' }),
  mine: (recruitmentId) => request(`/recruitments/${recruitmentId}/my-application`),
  forRecruitment: (recruitmentId) => request(`/recruitments/${recruitmentId}/applications`),
  listMine: () => request('/me/applications'),
  approve: (id) => request(`/applications/${id}/approve`, { method: 'POST' }),
  reject: (id, reason) => request(`/applications/${id}/reject`, { method: 'POST', body: { reason } }),
  cancel: (id) => request(`/applications/${id}/cancel`, { method: 'POST' }),
};

export const feedbacks = {
  list: (recruitmentId) => request(`/recruitments/${recruitmentId}/feedbacks`),
  listMine: () => request('/me/feedbacks'),
  submit: (recruitmentId, content) => request(`/recruitments/${recruitmentId}/feedbacks`, { method: 'POST', body: { content } }),
  edit: (id, content) => request(`/feedbacks/${id}`, { method: 'PUT', body: { content } }),
  remove: (id) => request(`/feedbacks/${id}`, { method: 'DELETE' }),
  changeStatus: (id, status) => request(`/feedbacks/${id}/status`, { method: 'POST', body: { status } }),
  setMemo: (id, memo) => request(`/feedbacks/${id}/memo`, { method: 'PUT', body: { memo } }),
};

// 버튼 표시용. 실제 권한은 서버가 다시 검사한다 (과제 1 canEdit와 같은 원칙)
export const isAuthor = (r) => Boolean(session.user && r && session.user.id === r.authorId);
