import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import StatusBadge from "../components/StatusBadge";
import { formatDateTime } from "../utils/format";
import { notificationPath, priorityAccent, priorityDotClass } from "../utils/notifyPriority";
import { useNotifications } from "../context/NotificationContext";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "read", label: "Read" },
  { id: "urgent", label: "Urgent" },
  { id: "medium", label: "Medium" },
  { id: "normal", label: "Normal" },
];

export default function Notifications() {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const navigate = useNavigate();
  const { refresh, markRead, markAllRead } = useNotifications();

  async function load(nextPage = page, nextFilter = filter) {
    const { data } = await api.get("/notifications", {
      params: { filter: nextFilter, page: nextPage, limit: 20 },
    });
    setItems(data.notifications || []);
    setPages(data.pages || 1);
  }

  useEffect(() => {
    load(1, filter);
    setPage(1);
  }, [filter]);

  async function openItem(n) {
    if (!n.read) {
      await markRead([n.id]);
      await load(page, filter);
      await refresh();
    }
    navigate(notificationPath(n));
  }

  async function markOne(e, n) {
    e.stopPropagation();
    await markRead([n.id]);
    await load(page, filter);
  }

  async function removeOne(e, n) {
    e.stopPropagation();
    if (!window.confirm("Delete this notification?")) return;
    await api.delete(`/notifications/${n.id}`);
    await load(page, filter);
    await refresh();
  }

  return (
    <div className="space-y-6">
      <div className="page-actions">
        <h2 className="page-title">Notifications</h2>
        <button
          className="btn-secondary"
          onClick={async () => {
            await markAllRead();
            await load(page, filter);
          }}
        >
          Mark all as read
        </button>
      </div>
      <div className="chip-row">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              filter === f.id ? "bg-blue-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"
            }`}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="space-y-3">
        {items.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => openItem(n)}
            className={`card w-full border-l-4 p-4 text-left ${priorityAccent(n.priority)} ${n.read ? "" : "bg-blue-50/50 border-blue-200"}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${priorityDotClass(n.priority)}`} />
                <div className="min-w-0">
                  <p className="font-semibold">{n.title}</p>
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{n.body}</p>
                  <p className="mt-2 text-xs text-slate-400">{formatDateTime(n.createdAt || n.sentAt)}</p>
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2">
                <StatusBadge status={n.priority || "NORMAL"} />
                <div className="flex flex-col items-end gap-2">
                  {!n.read && (
                    <span
                      role="button"
                      tabIndex={0}
                      className="text-xs font-semibold text-blue-600"
                      onClick={(e) => markOne(e, n)}
                    >
                      Mark as read
                    </span>
                  )}
                  <span
                    role="button"
                    tabIndex={0}
                    className="text-xs font-semibold text-rose-600"
                    onClick={(e) => removeOne(e, n)}
                  >
                    Delete
                  </span>
                </div>
              </div>
            </div>
          </button>
        ))}
        {!items.length && <p className="text-slate-500">No notifications in this filter.</p>}
      </div>
      {pages > 1 && (
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" disabled={page <= 1} onClick={() => { const p = page - 1; setPage(p); load(p); }}>
            Previous
          </button>
          <button className="btn-secondary" disabled={page >= pages} onClick={() => { const p = page + 1; setPage(p); load(p); }}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}
