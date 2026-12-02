import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useNotifications } from "../context/NotificationContext";
import { formatDateTime } from "../utils/format";
import { highestUnreadPriority, notificationPath, priorityAccent, priorityDotClass } from "../utils/notifyPriority";
import StatusBadge from "./StatusBadge";

export default function NotificationBell() {
  const { items, unread, urgentUnread, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const navigate = useNavigate();
  const peak = highestUnreadPriority(items);

  useEffect(() => {
    function onDoc(e) {
      if (wrap.current && !wrap.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  async function openItem(n) {
    if (!n.read) await markRead([n.id]);
    setOpen(false);
    navigate(notificationPath(n));
  }

  return (
    <div className="relative" ref={wrap}>
      <button
        type="button"
        className={`relative rounded-xl p-2 hover:bg-slate-100 ${urgentUnread > 0 ? "bell-urgent" : ""}`}
        aria-label="Notifications"
        onClick={() => setOpen((v) => !v)}
      >
        <Bell size={20} className="text-slate-700" />
        {unread > 0 && (
          <span
            className={`absolute -right-0.5 -top-0.5 min-w-[1.1rem] rounded-full px-1 text-[10px] font-bold leading-4 text-white ${
              peak === "URGENT" ? "bg-rose-600" : peak === "MEDIUM" ? "bg-amber-500" : "bg-emerald-600"
            }`}
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <p className="text-sm font-semibold">Notifications</p>
              <p className="text-xs text-slate-500">{unread} unread</p>
            </div>
            <button type="button" className="text-xs font-semibold text-blue-600" onClick={() => markAllRead()}>
              Mark all as read
            </button>
          </div>
          <div className="max-h-[min(24rem,60vh)] overflow-y-auto">
            {items.slice(0, 12).map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => openItem(n)}
                className={`flex w-full gap-3 border-b border-slate-50 border-l-4 px-4 py-3 text-left hover:bg-slate-50 bg-blue-50/60 ${priorityAccent(n.priority)}`}
              >
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${priorityDotClass(n.priority)}`} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{n.title}</span>
                    <StatusBadge status={n.priority || "NORMAL"} />
                  </span>
                  <span className="mt-1 line-clamp-2 whitespace-pre-line text-xs text-slate-600">{n.body}</span>
                  <span className="mt-1 block text-[11px] text-slate-400">{formatDateTime(n.createdAt || n.sentAt)}</span>
                </span>
              </button>
            ))}
            {!items.length && <p className="px-4 py-8 text-center text-sm text-slate-500">No new notifications.</p>}
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <button
              type="button"
              className="text-xs font-semibold text-slate-600"
              onClick={() => {
                const unreadIds = items.filter((n) => !n.read).map((n) => n.id);
                if (unreadIds.length) markRead(unreadIds);
              }}
            >
              Mark as read
            </button>
            <button
              type="button"
              className="text-xs font-semibold text-blue-600"
              onClick={() => {
                setOpen(false);
                navigate("/notifications");
              }}
            >
              View all notifications
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
