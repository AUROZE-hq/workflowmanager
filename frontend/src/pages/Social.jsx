import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DndContext, DragOverlay, PointerSensor, TouchSensor, closestCorners, useSensor, useSensors } from "@dnd-kit/core";
import { Plus, Search, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../api";
import Modal from "../components/Modal";
import { localInputToISO, todayKey, toDatetimeLocal } from "../utils/format";
import SocialColumn from "../components/social/SocialColumn";
import { SocialCardPreview } from "../components/social/SocialCard";
import SocialDrawer from "../components/social/SocialDrawer";
import { applySocialFilters, canDragSocial, SOCIAL_COLUMNS, validSocialTargets } from "../components/social/socialUtils";

const PLATFORMS = ["INSTAGRAM", "FACEBOOK", "TIKTOK", "LINKEDIN"];
const emptyFilters = { q: "", quick: "all", employee: "", platform: "", status: "ALL", priority: "" };

export default function Social() {
  const { user } = useAuth();
  const isAdmin = user.role === "ADMIN";
  const [tasks, setTasks] = useState([]);
  const [people, setPeople] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(null);
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filters, setFilters] = useState(emptyFilters);
  const [activeId, setActiveId] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const skipOpen = useRef(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [form, setForm] = useState({
    title: "",
    idea: "",
    platforms: ["INSTAGRAM"],
    creatorId: "",
    publisherId: "",
    scheduledAt: "",
    priority: "MEDIUM",
    requireAsset: true,
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } })
  );

  async function load() {
    try {
      const [{ data }, dir] = await Promise.all([api.get("/social"), api.get("/users/directory")]);
      setTasks(data.tasks || []);
      setPeople((dir.data.users || []).filter((u) => u.role === "EMPLOYEE"));
    } catch (err) {
      setError(err.response?.data?.message || "Could not load social posts.");
    } finally {
      setLoaded(true);
    }
  }
  useEffect(() => { load(); }, []);

  useEffect(() => {
    const id = searchParams.get("post");
    if (!id) return;
    const found = tasks.find((t) => t.id === id);
    if (found) {
      setActive(found);
      return;
    }
    if (!loaded) return;
    api.get(`/social/${id}`).then(({ data }) => setActive(data.task)).catch(() => setError("This social post is no longer available."));
  }, [searchParams, tasks, loaded]);

  const today = todayKey();
  const visible = useMemo(() => applySocialFilters(tasks, filters, today), [tasks, filters, today]);
  const grouped = useMemo(() => {
    const map = Object.fromEntries(SOCIAL_COLUMNS.map((c) => [c.id, []]));
    for (const t of visible) {
      if (map[t.status]) map[t.status].push(t);
    }
    return map;
  }, [visible]);
  const dragging = tasks.find((t) => t.id === activeId);

  function replaceTask(updated) {
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setActive((cur) => (cur?.id === updated.id ? updated : cur));
  }

  async function create(e) {
    e.preventDefault();
    setError("");
    try {
      await api.post("/social", {
        ...form,
        scheduledAt: form.scheduledAt ? localInputToISO(form.scheduledAt) : undefined,
        creatorId: form.creatorId,
        publisherId: form.publisherId,
        requireAsset: form.requireAsset,
      });
      setOpen(false);
      setNotice("Social post created.");
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Could not create idea.");
    }
  }

  async function saveEdit(e) {
    e.preventDefault();
    setError("");
    try {
      const { data } = await api.patch(`/social/${edit.id}`, {
        title: edit.title,
        idea: edit.idea,
        platforms: edit.platforms,
        creatorId: edit.creatorId || null,
        publisherId: edit.publisherId || null,
        scheduledAt: edit.scheduledAt ? localInputToISO(edit.scheduledAt) : null,
        priority: edit.priority,
        requireAsset: edit.requireAsset,
      });
      setEdit(null);
      replaceTask(data.task);
      setNotice("Post updated.");
    } catch (err) {
      setError(err.response?.data?.message || "Could not update idea.");
    }
  }

  async function removeTask(id) {
    if (!window.confirm("Delete this social media item?")) return;
    await api.delete(`/social/${id}`);
    setActive(null);
    await load();
  }

  async function advance(id, status, extra = {}) {
    const { data } = await api.post(`/social/${id}/advance`, { status, ...extra });
    replaceTask(data.task);
    setNotice("Workflow updated.");
    return data.task;
  }

  async function onDragEnd(event) {
    setActiveId(null);
    const { active: drag, over } = event;
    if (!over) return;
    const task = tasks.find((t) => t.id === drag.id);
    const target = SOCIAL_COLUMNS.some((c) => c.id === over.id) ? over.id : tasks.find((t) => t.id === over.id)?.status;
    if (!task || !target || task.status === target) return;
    if (!validSocialTargets(task, user).includes(target)) {
      setError(target === "ADMIN_VERIFIED" ? "Only admin can verify published work." : "That workflow step is not allowed.");
      return;
    }
    if (target === "READY_TO_PUBLISH" && !task.driveLink) {
      setActive(task);
      setError("Add a Google Drive link in the details panel, then submit.");
      return;
    }
    if (target === "PUBLISHED" && !(task.publishedUrls && Object.keys(task.publishedUrls).length)) {
      setActive(task);
      setError("Add a published post URL in the details panel, then mark as published.");
      return;
    }
    const snapshot = tasks;
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: target } : t)));
    try {
      await advance(task.id, target);
    } catch (err) {
      setTasks(snapshot);
      setError(err.response?.data?.message || "Could not update.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="page-actions">
        <div>
          <h2 className="page-title">Social Media Management</h2>
          <p className="text-slate-500">Idea → create → publish → admin verified, with real work timing.</p>
        </div>
        {isAdmin && (
          <button className="btn-primary" onClick={() => setOpen(true)}>
            <Plus size={16} /> New idea
          </button>
        )}
      </div>

      <div className="card space-y-3 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input className="input pl-9" placeholder="Search by post title" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
          </label>
          <div className="chip-row">
            {[
              { id: "all", label: "All Posts" },
              { id: "today", label: "Today's Posts" },
              { id: "upcoming", label: "Upcoming" },
              { id: "overdue", label: "Overdue" },
              { id: "pending_publish", label: "Pending Publishing" },
              { id: "pending_verify", label: "Pending Verification" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`rounded-full px-3 py-1.5 text-sm font-medium ${filters.quick === f.id ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}
                onClick={() => setFilters({ ...filters, quick: f.id })}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {isAdmin && (
            <select className="input" value={filters.employee} onChange={(e) => setFilters({ ...filters, employee: e.target.value })}>
              <option value="">Employee</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
            </select>
          )}
          <select className="input" value={filters.platform} onChange={(e) => setFilters({ ...filters, platform: e.target.value })}>
            <option value="">Platform</option>
            {PLATFORMS.map((p) => <option key={p}>{p}</option>)}
          </select>
          <select className="input" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="ALL">Workflow status</option>
            {SOCIAL_COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <select className="input" value={filters.priority} onChange={(e) => setFilters({ ...filters, priority: e.target.value })}>
            <option value="">Priority</option>
            <option value="URGENT">Urgent</option>
            <option value="MEDIUM">Medium</option>
            <option value="NORMAL">Normal</option>
          </select>
        </div>
        <button type="button" className="text-sm font-semibold text-slate-500" onClick={() => setFilters(emptyFilters)}>Clear filters</button>
      </div>

      {error && <p className="text-sm text-rose-600">{error}</p>}
      {notice && (
        <p className="flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {notice}
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss"><X size={14} /></button>
        </p>
      )}
      {!loaded && <p className="text-slate-500">Loading posts…</p>}

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={({ active: a }) => { skipOpen.current = true; setActiveId(a.id); }}
        onDragEnd={(e) => { onDragEnd(e); setTimeout(() => { skipOpen.current = false; }, 120); }}
        onDragCancel={() => { setActiveId(null); setTimeout(() => { skipOpen.current = false; }, 120); }}
      >
        <div className="-mx-3 flex snap-x gap-4 overflow-x-auto px-3 pb-4 sm:-mx-0 sm:px-0">
          {SOCIAL_COLUMNS.map((col) => (
            <SocialColumn
              key={col.id}
              column={col}
              items={grouped[col.id]}
              onOpen={(t) => { if (!skipOpen.current) setActive(t); }}
              canDrag={(t) => canDragSocial(t, user)}
              highlighted={dragging ? validSocialTargets(dragging, user).includes(col.id) : false}
            />
          ))}
        </div>
        <DragOverlay>{dragging ? <SocialCardPreview task={dragging} /> : null}</DragOverlay>
      </DndContext>

      {open && (
        <Modal title="Create social media idea" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={create}>
            <input className="input" placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            <textarea className="input" placeholder="Idea" value={form.idea} onChange={(e) => setForm({ ...form, idea: e.target.value })} required />
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((p) => (
                <label key={p} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.platforms.includes(p)} onChange={(e) => setForm({ ...form, platforms: e.target.checked ? [...form.platforms, p] : form.platforms.filter((x) => x !== p) })} />
                  {p}
                </label>
              ))}
            </div>
            <label className="block text-sm font-medium text-slate-600">
              Content creator
              <select className="input mt-1" value={form.creatorId} onChange={(e) => setForm({ ...form, creatorId: e.target.value })} required>
                <option value="">Select creator</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-600">
              Publisher
              <select className="input mt-1" value={form.publisherId} onChange={(e) => setForm({ ...form, publisherId: e.target.value })} required>
                <option value="">Select publisher</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={form.requireAsset} onChange={(e) => setForm({ ...form, requireAsset: e.target.checked })} />
              Require a Google Drive link or content file
            </label>
            <select className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>URGENT</option>
            </select>
            <input className="input" type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} />
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn-primary w-full sm:w-auto">Create</button>
            </div>
          </form>
        </Modal>
      )}

      {edit && (
        <Modal title="Edit social media idea" onClose={() => setEdit(null)}>
          <form className="space-y-3" onSubmit={saveEdit}>
            <input className="input" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} required />
            <textarea className="input" value={edit.idea} onChange={(e) => setEdit({ ...edit, idea: e.target.value })} required />
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((p) => (
                <label key={p} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={edit.platforms.includes(p)} onChange={(e) => setEdit({ ...edit, platforms: e.target.checked ? [...edit.platforms, p] : edit.platforms.filter((x) => x !== p) })} />
                  {p}
                </label>
              ))}
            </div>
            <label className="block text-sm font-medium text-slate-600">
              Content creator
              <select className="input mt-1" value={edit.creatorId} onChange={(e) => setEdit({ ...edit, creatorId: e.target.value })} required>
                <option value="">Select creator</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-600">
              Publisher
              <select className="input mt-1" value={edit.publisherId} onChange={(e) => setEdit({ ...edit, publisherId: e.target.value })} required>
                <option value="">Select publisher</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={edit.requireAsset !== false} onChange={(e) => setEdit({ ...edit, requireAsset: e.target.checked })} />
              Require a Google Drive link or content file
            </label>
            <select className="input" value={edit.priority} onChange={(e) => setEdit({ ...edit, priority: e.target.value })}>
              <option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>URGENT</option>
            </select>
            <input className="input" type="datetime-local" value={edit.scheduledAt} onChange={(e) => setEdit({ ...edit, scheduledAt: e.target.value })} />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => setEdit(null)}>Cancel</button>
              <button className="btn-primary w-full sm:w-auto">Save changes</button>
            </div>
          </form>
        </Modal>
      )}

      {active && (
        <SocialDrawer
          task={active}
          user={user}
          people={people}
          onClose={() => {
            setActive(null);
            if (searchParams.get("post")) {
              searchParams.delete("post");
              setSearchParams(searchParams, { replace: true });
            }
          }}
          onStartWork={async (id) => {
            const { data } = await api.post(`/social/${id}/start-work`);
            replaceTask(data.task);
            setNotice("Content creation started.");
          }}
          onSubmitContent={async (id, payload) => {
            const { data } = await api.post(`/social/${id}/submit-content`, payload);
            replaceTask(data.task);
            setNotice("Content handed over to the publisher.");
          }}
          onStartPublish={async (id) => {
            const { data } = await api.post(`/social/${id}/start-publish`);
            replaceTask(data.task);
            setNotice("Publishing started.");
          }}
          onMarkPublished={async (id, payload) => {
            const { data } = await api.post(`/social/${id}/mark-published`, payload);
            replaceTask(data.task);
            setNotice("Marked as published.");
          }}
          onApprove={async (id, message) => {
            await advance(id, "ADMIN_VERIFIED", { adminNotes: message, message });
            setNotice("Post verified.");
          }}
          onPause={async (id, kind) => {
            const { data } = await api.post(`/social/${id}/pause`, { kind });
            replaceTask(data.task);
          }}
          onResume={async (id, kind) => {
            const { data } = await api.post(`/social/${id}/resume`, { kind });
            replaceTask(data.task);
          }}
          onComment={async (id, message) => {
            if (!message?.trim()) return;
            const { data } = await api.post(`/social/${id}/comment`, { message });
            replaceTask(data.task);
          }}
          onRevision={async (id, target, message) => {
            const { data } = await api.post(`/social/${id}/revision`, { target, message });
            replaceTask(data.task);
          }}
          onEdit={() => setEdit({
            id: active.id,
            title: active.title,
            idea: active.idea,
            platforms: active.platforms,
            creatorId: active.creatorId || "",
            publisherId: active.publisherId || "",
            scheduledAt: active.scheduledAt ? toDatetimeLocal(new Date(active.scheduledAt)) : "",
            priority: active.priority || "MEDIUM",
            requireAsset: active.requireAsset !== false,
          })}
          onDelete={() => removeTask(active.id)}
        />
      )}
    </div>
  );
}
