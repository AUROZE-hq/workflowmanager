import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import api from "../api";
import { useAuth } from "./AuthContext";

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [urgentUnread, setUrgentUnread] = useState(0);

  const refresh = useCallback(async () => {
    if (!user) return;
    const { data } = await api.get("/notifications", { params: { filter: "unread", limit: 40, page: 1 } });
    setItems((data.notifications || []).filter((n) => !n.read));
    setUnread(data.unread || 0);
    setUrgentUnread(data.urgentUnread || 0);
  }, [user]);

  useEffect(() => {
    if (!user) {
      setItems([]);
      setUnread(0);
      setUrgentUnread(0);
      return;
    }
    refresh().catch(() => {});
  }, [user, refresh]);

  useEffect(() => {
    if (!user) return undefined;
    const url = import.meta.env.VITE_API_URL
      ? String(import.meta.env.VITE_API_URL).replace(/\/api\/?$/, "")
      : window.location.origin;
    const socket = io(url, { withCredentials: true, transports: ["websocket", "polling"] });
    let refreshingSession = false;
    socket.on("connect_error", async (error) => {
      if (error.message !== "unauthorized" || refreshingSession) return;
      refreshingSession = true;
      try {
        await api.post("/auth/refresh");
        socket.connect();
      } catch (refreshError) {
        if (refreshError.response?.status === 401) {
          if (!window.location.pathname.startsWith("/login")) window.location.href = "/login";
        } else {
          console.error("Unable to refresh notification socket session.", refreshError);
        }
      } finally {
        refreshingSession = false;
      }
    });
    socket.on("notification:new", (notification) => {
      if (!notification || notification.userId !== user.id) return;
      if (notification.read) return;
      setItems((prev) => {
        if (prev.some((n) => n.id === notification.id)) return prev;
        return [notification, ...prev];
      });
      setUnread((n) => n + 1);
      if (notification.priority === "URGENT") setUrgentUnread((n) => n + 1);
    });
    return () => socket.disconnect();
  }, [user]);

  const markRead = useCallback(async (ids) => {
    const list = Array.isArray(ids) ? ids : [ids];
    await api.post("/notifications/read", { ids: list });
    setItems((prev) => prev.filter((n) => !list.includes(n.id)));
    await refresh().catch(() => {});
  }, [refresh]);

  const markAllRead = useCallback(async () => {
    await api.post("/notifications/read", {});
    setItems([]);
    setUnread(0);
    setUrgentUnread(0);
  }, []);

  const value = useMemo(
    () => ({ items, unread, urgentUnread, refresh, markRead, markAllRead }),
    [items, unread, urgentUnread, refresh, markRead, markAllRead]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotifications must be used within NotificationProvider");
  return ctx;
}
