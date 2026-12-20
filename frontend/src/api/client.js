import axios from 'axios';
import { useAuthStore } from '../store/authStore';

export const BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

const api = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
});

export const setToken = (accessToken) => useAuthStore.setState({ accessToken });
export const getToken = () => useAuthStore.getState().accessToken;

// Clears persisted auth so GuestGuard sees the user as logged out
const clearAuth = () => {
  try {
    localStorage.removeItem('cafe-pos-auth');
  } catch {
    // The in-memory session is already cleared if storage is unavailable.
  }
};

api.interceptors.request.use((config) => {
  config._authUserId = useAuthStore.getState().user?.id;
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refresh;
export function refreshAccessToken() {
  const { user, accessToken } = useAuthStore.getState();
  if (!user) return Promise.reject(new Error('No active session'));
  if (refresh?.userId === user.id && refresh.token === accessToken) return refresh.promise;
  const operation = { userId: user.id, token: accessToken };
  operation.promise = axios.post(`${BASE_URL}/auth/refresh`, {}, { withCredentials: true })
    .then(({ data }) => {
      const current = useAuthStore.getState();
      if (current.user?.id !== user.id || current.accessToken !== accessToken) {
        throw new Error('Session changed during refresh');
      }
      current.setAuth(current.user, data.accessToken);
      return data.accessToken;
    })
    .catch(error => {
      const current = useAuthStore.getState();
      if ([401, 403].includes(error.response?.status) &&
          current.user?.id === user.id && current.accessToken === accessToken) {
        current.logout();
        clearAuth();
        window.location.href = '/login';
      }
      throw error;
    })
    .finally(() => { if (refresh === operation) refresh = undefined; });
  refresh = operation;
  return operation.promise;
}

api.interceptors.response.use(
  (res) => res.data,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && original && !original._retry &&
        !/\/auth\/(?:login|signup|refresh|logout)$/.test(original.url || '') &&
        original._authUserId && original._authUserId === useAuthStore.getState().user?.id) {
      original._retry = true;
      try {
        const sentToken = original.headers.Authorization;
        const latest = getToken();
        const newAccessToken = sentToken && latest && sentToken !== `Bearer ${latest}`
          ? latest : await refreshAccessToken();
        original.headers.Authorization = `Bearer ${newAccessToken}`;
        return api(original);
      } catch { /* Report the failed request. Refresh handles an expired session. */ }
    }
    return Promise.reject(error.response?.data || error);
  }
);

export default api;
