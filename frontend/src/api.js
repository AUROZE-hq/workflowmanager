import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  withCredentials: true,
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const url = err.config?.url || "";
    const onLogin = window.location.pathname.startsWith("/login");
    if (err.response?.status === 401 && !onLogin && !url.includes("/auth/me")) {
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
