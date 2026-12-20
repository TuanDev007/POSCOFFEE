import { io } from 'socket.io-client';
import { BASE_URL, getToken, refreshAccessToken } from './client';
import { useAuthStore } from '../store/authStore';

export function connectRealtime() {
  const endpoint = new URL(BASE_URL, window.location.origin).origin;
  const userId = useAuthStore.getState().user?.id;
  const socket = io(endpoint, {
    autoConnect: false,
    transports: ['websocket', 'polling'],
    withCredentials: true,
    auth: callback => callback({ token: getToken() }),
  });
  let closed = false;
  let refreshing = false;
  let retriedAuth = false;
  let retry;

  const currentSession = () => !closed && userId && userId === useAuthStore.getState().user?.id;
  async function reconnect() {
    if (!currentSession() || refreshing || retriedAuth) return;
    refreshing = true;
    retriedAuth = true;
    try {
      await refreshAccessToken();
      if (currentSession()) socket.connect();
    } catch (error) {
      if ((!error.response || error.response.status >= 500 || error.response.status === 429) && currentSession()) {
        retry = setTimeout(() => {
          retriedAuth = false;
          reconnect();
        }, 5000);
      }
    } finally {
      refreshing = false;
    }
  }
  socket.on('connect', () => { retriedAuth = false; });
  socket.on('connect_error', error => {
    if (error.data?.code === 'AUTH_REQUIRED') reconnect();
  });
  socket.on('disconnect', reason => {
    if (reason === 'io server disconnect') reconnect();
  });
  const unsubscribe = useAuthStore.subscribe(state => {
    if (state.user?.id !== userId) close();
  });
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(retry);
    unsubscribe();
    socket.disconnect();
  }
  socket.connect();
  return { socket, close };
}
