const TOKEN_KEY = 'tuition_token';
// Set VITE_API_BASE_URL when the frontend is hosted separately (e.g. Vercel)
// and the API lives elsewhere (e.g. Render). Empty = same origin.
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

let onUnauthorized = null;
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

export async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/api/auth/login') {
    setToken(null);
    if (onUnauthorized) onUnauthorized();
  }
  if (!res.ok) throw new Error(data.error || 'কিছু একটা সমস্যা হয়েছে');
  return data;
}

export const login = (password) =>
  api('/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) });
export const fetchStudents = () => api('/api/students');
export const createStudent = (body) =>
  api('/api/students', { method: 'POST', body: JSON.stringify(body) });
export const updateStudent = (id, body) =>
  api(`/api/students/${id}`, { method: 'PUT', body: JSON.stringify(body) });
export const archiveStudent = (id, archived) =>
  api(`/api/students/${id}/archive`, { method: 'PATCH', body: JSON.stringify({ archived }) });
export const deleteStudent = (id) => api(`/api/students/${id}`, { method: 'DELETE' });
export const fetchAttendance = (month) => api(`/api/attendance?month=${month}`);
export const markAttendance = (studentId, date, status, note = '') =>
  api('/api/attendance', { method: 'PUT', body: JSON.stringify({ studentId, date, status, note }) });
export const clearAttendance = (studentId, date) =>
  api(`/api/attendance/${studentId}/${date}`, { method: 'DELETE' });
export const fetchSummary = (month) => api(`/api/summary?month=${month}`);
export const fetchPayments = (month, studentId) => {
  const q = new URLSearchParams();
  if (month) q.set('month', month);
  if (studentId) q.set('studentId', studentId);
  return api(`/api/payments?${q.toString()}`);
};
export const addPayment = (body) =>
  api('/api/payments', { method: 'POST', body: JSON.stringify(body) });
export const deletePayment = (id) => api(`/api/payments/${id}`, { method: 'DELETE' });
