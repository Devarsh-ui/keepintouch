import { configureStore, createSlice } from "@reduxjs/toolkit";
import axios from "axios";
import { io } from "socket.io-client";

const slice = createSlice({
  name: "app",
  initialState: {
    user: null,
    token: null,
    ready: false,
    theme: localStorage.getItem("kit-theme") || "system",
    toast: "",
    settings: {},
  },
  reducers: {
    session(state, action) {
      state.user = action.payload?.user || null;
      state.token = action.payload?.accessToken || null;
      state.ready = true;
      if (state.user) state.theme = state.user.theme || "system";
    },
    profile(state, action) {
      state.user = action.payload;
      state.theme = action.payload.theme || "system";
    },
    theme(state, action) {
      state.theme = action.payload;
    },
    toast(state, action) {
      state.toast = action.payload
        ? typeof action.payload === "string"
          ? { title: action.payload }
          : action.payload
        : null;
    },
    settings(state, action) {
      state.settings = action.payload;
    },
  },
});
export const { session, profile, theme, toast, settings } = slice.actions;
export const store = configureStore({ reducer: slice.reducer });
const API_ORIGIN = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
const SOCKET_ORIGIN = (
  import.meta.env.VITE_SOCKET_URL || API_ORIGIN
).replace(/\/+$/, "");
export const api = axios.create({
  baseURL: `${API_ORIGIN}/api`,
  withCredentials: true,
});
export const socket = io(SOCKET_ORIGIN || undefined, {
  autoConnect: false,
  transports: ["websocket", "polling"],
  auth: (cb) => cb({ token: store.getState().token }),
});
let refreshPromise;
export async function refresh() {
  const requestRefresh = () =>
    api.post("/auth/refresh", {}, { skipRefresh: true, timeout: 15000 });
  if (!refreshPromise)
    refreshPromise = (
      navigator.locks
        ? navigator.locks.request("kit-refresh", requestRefresh)
        : requestRefresh()
    )
      .then(({ data }) => {
        store.dispatch(session(data));
        return data;
      })
      .catch((error) => {
        store.dispatch(session(null));
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  return refreshPromise;
}
api.interceptors.request.use((config) => {
  if (config.method === "get" && !config.timeout) config.timeout = 20000;
  const value = store.getState().token;
  if (value) config.headers.Authorization = `Bearer ${value}`;
  return config;
});
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    if (
      error.response?.status === 401 &&
      config &&
      !config.skipRefresh &&
      !config.retried &&
      !config.url.startsWith("/auth/")
    ) {
      config.retried = true;
      await refresh();
      return api(config);
    }
    throw error;
  },
);
export const errorText = (error) =>
  error?.response?.data?.error || error?.message || "Something went wrong";
export function showError(error) {
  store.dispatch(toast(errorText(error)));
}
export async function request(method, url, data, config) {
  return (await api({ method, url, data, ...config })).data;
}
export function emit(event, data) {
  if (!socket.connected)
    return Promise.reject(new Error("Connection unavailable"));
  return new Promise((resolve, reject) => {
    socket.timeout(12000).emit(event, data, (error, result) => {
      if (error || result?.error)
        reject(new Error(result?.error || "Connection unavailable"));
      else resolve(result?.data);
    });
  });
}
export function clearSession() {
  socket.disconnect();
  sessionStorage.removeItem("kit-invite");
  store.dispatch(session(null));
}
