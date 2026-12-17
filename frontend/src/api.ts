import axios from "axios";

declare module "axios" {
  interface InternalAxiosRequestConfig {
    _retry?: boolean;
  }
}

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:8000/api/v1",
  withCredentials: true,
});

let refreshPromise: Promise<string> | null = null;

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("incidentiq_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const requestUrl = error?.config?.url || "";
    const isAuthRequest = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"]
      .some((path) => requestUrl.endsWith(path));
    const config = error?.config;
    if (error?.response?.status === 401 && !isAuthRequest && config && !config._retry) {
      config._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = axios
            .post(`${api.defaults.baseURL}/auth/refresh`, undefined, { withCredentials: true })
            .then(({ data }) => {
              localStorage.setItem("incidentiq_token", data.access_token);
              return data.access_token as string;
            })
            .finally(() => {
              refreshPromise = null;
            });
        }
        const accessToken = await refreshPromise;
        config.headers.Authorization = `Bearer ${accessToken}`;
        return api(config);
      } catch (refreshError) {
        if (axios.isAxiosError(refreshError) && refreshError.response?.status === 401) {
          localStorage.removeItem("incidentiq_token");
          sessionStorage.setItem("incidentiq_session_expired", "true");
          if (window.location.pathname !== "/login" && window.location.pathname !== "/logout") {
            window.location.assign("/login");
          }
        }
        return Promise.reject(refreshError);
      }
    }
    return Promise.reject(error);
  },
);
