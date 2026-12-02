import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  withCredentials: true,
});

let refreshPromise;

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const config = err.config;
    const url = config?.url || "";
    const onLogin = window.location.pathname.startsWith("/login");
    const isLoginRequest = url.includes("/auth/login");
    const isRefreshRequest = url.includes("/auth/refresh");

    if (
      err.response?.status === 401 &&
      config &&
      !config._authRetry &&
      !isLoginRequest &&
      !isRefreshRequest
    ) {
      config._authRetry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = api.post("/auth/refresh").finally(() => {
            refreshPromise = null;
          });
        }
        await refreshPromise;
        return api(config);
      } catch (refreshError) {
        if (
          refreshError.response?.status === 401 &&
          !onLogin &&
          !url.includes("/auth/me")
        ) {
          window.location.href = "/login";
        }
        return Promise.reject(err);
      }
    }

    if (
      err.response?.status === 401 &&
      !onLogin &&
      !url.includes("/auth/me") &&
      !isLoginRequest &&
      !isRefreshRequest
    ) {
      window.location.href = "/login";
    }
    return Promise.reject(err);
  }
);

export default api;

export async function downloadDailyHours(params) {
  const res = await api.get("/reports/daily-hours/export", { params, responseType: "blob" });
  const ext = params.format === "csv" ? "csv" : "xlsx";
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = `daily-working-hours.${ext}`;
  a.click();
  URL.revokeObjectURL(url);
}
