import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DndContext, DragOverlay, PointerSensor, TouchSensor, closestCorners, useSensor, useSensors } from "@dnd-kit/core";
import { AlertTriangle, Plus, Search, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../api";
import Modal from "../components/Modal";
import { formatDateTime, localInputToISO, todayKey, toDatetimeLocal } from "../utils/format";
import { AssignmentNotifyList } from "../components/WhatsAppNotify";
import TaskColumn from "../components/tasks/TaskColumn";
import { TaskCardPreview } from "../components/tasks/TaskCard";
import TaskDrawer from "../components/tasks/TaskDrawer";
import { applyFilters, boardStatus, canDrag, COLUMNS, validTargets } from "../components/tasks/taskUtils";

const emptyFilters = {
  q: "",
  quick: "all",
  employee: "",
  priority: "",
  category: "",
  deadline: "",
  status: "ALL",
};

export default function Tasks() {
  const { user } = useAuth();
  const isAdmin = user.role === "ADMIN";
  const [assignments, setAssignments] = useState([]);
  const [library, setLibrary] = useState([]);
  const [people, setPeople] = useState([]);
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState(null);
  const [created, setCreated] = useState(null);
  const [editItem, setEditItem] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filters, setFilters] = useState(emptyFilters);
  const [activeId, setActiveId] = useState(null);
  const [workStatus, setWorkStatus] = useState(null);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [missingTask, setMissingTask] = useState("");
  const [loaded, setLoaded] = useState(false);
  const skipOpen = useRef(false);
  const emptyForm = {
    source: "new",
    taskId: "",
    libraryQuery: "",
    title: "",
    description: "",
    category: "",
    employeeIds: [],
    employeeQuery: "",
    assignmentDate: todayKey(),
    deadline: "",
    instructions: "",
    priority: "MEDIUM",
  };
  const [form, setForm] = useState(emptyForm);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } })
  );

  async function load() {
    setError("");
    try {
      const [{ data: a }, dir] = await Promise.all([
        api.get("/tasks/assignments"),
        api.get("/users/directory"),
      ]);
      setAssignments(a.assignments || []);
      setPeople((dir.data.users || []).filter((u) => u.role === "EMPLOYEE"));
      if (user?.role === "ADMIN") {
        const lib = await api.get("/tasks/library");
        setLibrary(lib.data.tasks || []);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Could not load tasks.");
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    if (user) load();
  }, [user]);

  useEffect(() => {
    api.get("/work/today").then(({ data }) => setWorkStatus(data.status || null)).catch(() => {});
  }, []);

  useEffect(() => {
    const id = searchParams.get("assignment");
    if (!id || !user) return;
    const found = assignments.find((a) => a.id === id);
    if (found) {
      setMissingTask("");
      setReview(found);
      return;
    }
    if (!loaded) return;
    api
      .get(`/tasks/assignments/${id}`)
      .then(({ data }) => {
        setMissingTask("");
        setReview(data.assignment);
      })
      .catch((err) => {
        setReview(null);
        setMissingTask(err.response?.data?.message || "This task is no longer available.");
      });
  }, [searchParams, assignments, user, loaded]);

  const today = todayKey();
  const visible = useMemo(() => applyFilters(assignments, filters, today), [assignments, filters, today]);
  const grouped = useMemo(() => {
    const map = Object.fromEntries(COLUMNS.map((c) => [c.id, []]));
    for (const a of visible) {
      const key = boardStatus(a.status);
      if (map[key]) map[key].push(a);
    }
    return map;
  }, [visible]);

  const totals = useMemo(() => ({
    total: assignments.length,
    today: assignments.filter((a) => a.assignmentDate === today).length,
    overdue: assignments.filter((a) => applyFilters([a], { ...emptyFilters, quick: "overdue" }, today).length).length,
    urgent: assignments.filter((a) => applyFilters([a], { ...emptyFilters, quick: "urgent" }, today).length).length,
  }), [assignments, today]);

  const categories = [...new Set(assignments.map((a) => a.task.category).filter(Boolean))];
  const activeAssignment = assignments.find((a) => a.id === activeId);

  async function assign(e) {
    e.preventDefault();
    setError("");
    try {
      const creatingNew = form.source === "new" || !form.taskId;
      if (creatingNew && !form.title.trim()) {
        setError("Type a task title, or choose a task from the library.");
        return;
      }
      if (!creatingNew && !form.taskId) {
        setError("Choose a library task, or switch to Create new task and type a title.");
        return;
      }
      const { data } = await api.post("/tasks/assignments", {
        taskId: creatingNew ? undefined : form.taskId,
        newTask: creatingNew ? { title: form.title, description: form.description, category: form.category, priority: form.priority } : undefined,
        employeeIds: form.employeeIds,
        assignmentDate: form.assignmentDate,
        deadline: form.deadline ? new Date(form.deadline).toISOString() : undefined,
        instructions: form.instructions,
        priority: form.priority,
      });
      setOpen(false);
      setCreated(data.assignments || []);
      await load();
      setNotice("Task created and assigned.");
    } catch (err) {
      setError(err.response?.data?.message || "Could not assign task.");
    }
  }

  async function changeStatus(id, status, message, attachments) {
    const { data } = await api.post(`/tasks/assignments/${id}/status`, { status, message, attachments });
    setAssignments((prev) => prev.map((a) => (a.id === id ? data.assignment : a)));
    setReview((cur) => (cur?.id === id ? data.assignment : cur));
    setNotice("Task updated.");
    return data.assignment;
  }

  async function reassign(id, assignedToId) {
    if (!assignedToId) return;
    setError("");
    try {
      const { data } = await api.patch(`/tasks/assignments/${id}`, { assignedToId });
      setAssignments((prev) => prev.map((a) => (a.id === id ? data.assignment : a)));
      setReview((cur) => (cur?.id === id ? data.assignment : cur));
      setNotice("Assigned employee updated.");
    } catch (err) {
      setError(err.response?.data?.message || "Could not change employee.");
    }
  }

  async function addComment(id, message) {
    const { data } = await api.post(`/tasks/assignments/${id}/comment`, { message });
    setAssignments((prev) => prev.map((a) => (a.id === id ? data.assignment : a)));
    setReview(data.assignment);
  }

  async function saveEdit(e) {
    e.preventDefault();
    setError("");
    try {
      await api.patch(`/tasks/assignments/${editItem.id}`, {
        title: editItem.title,
        description: editItem.description,
        instructions: editItem.instructions,
        assignmentDate: editItem.assignmentDate,
        deadline: editItem.deadline ? localInputToISO(editItem.deadline) : null,
        priority: editItem.priority,
        assignedToId: editItem.assignedToId,
      });
      setEditItem(null);
      await load();
      setNotice("Task details saved.");
    } catch (err) {
      setError(err.response?.data?.message || "Could not update task.");
    }
  }

  async function removeAssignment(id) {
    if (!window.confirm("Delete this task assignment? This cannot be undone.")) return;
    setError("");
    try {
      await api.delete(`/tasks/assignments/${id}`);
      setReview(null);
      setEditItem(null);
      await load();
      setNotice("Task deleted.");
    } catch (err) {
      setError(err.response?.data?.message || "Could not delete task.");
    }
  }

  function startEdit(a) {
    setEditItem({
      id: a.id,
      title: a.task.title,
      description: a.task.description || "",
      instructions: a.instructions || "",
      assignmentDate: a.assignmentDate,
      deadline: a.deadline ? toDatetimeLocal(new Date(a.deadline)) : "",
      priority: a.priority,
      assignedToId: a.assignedToId,
      assignedToName: a.assignedTo?.fullName || "",
    });
  }

  async function onDragEnd(event) {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;
    const assignment = assignments.find((a) => a.id === active.id);
    const target = COLUMNS.some((c) => c.id === over.id) ? over.id : boardStatus(assignments.find((a) => a.id === over.id)?.status);
    if (!assignment || !target || boardStatus(assignment.status) === target) return;
    const allowed = validTargets(assignment, user.role);
    if (!allowed.includes(target)) {
      setError(user.role === "EMPLOYEE" && target === "APPROVED"
        ? "Only admin can approve completed work."
        : "That status change is not allowed.");
      return;
    }
    if (target === "ONGOING" && assignment.status === "ASSIGNED" && workStatus === "ON_BREAK") {
      const go = window.confirm("You are currently on break. Start this task anyway? Attendance will not change.");
      if (!go) return;
    }
    if (target === "REVISION_REQUIRED") {
      const reason = window.prompt("Explain what needs to be revised:");
      if (!reason) return;
      const snapshot = assignments;
      setAssignments((prev) => prev.map((a) => (a.id === assignment.id ? { ...a, status: target } : a)));
      try {
        await changeStatus(assignment.id, target, reason);
      } catch (err) {
        setAssignments(snapshot);
        setError(err.response?.data?.message || "Could not update task.");
      }
      return;
    }
    const snapshot = assignments;
    setAssignments((prev) => prev.map((a) => (a.id === assignment.id ? { ...a, status: target } : a)));
    try {
      await changeStatus(assignment.id, target);
    } catch (err) {
      setAssignments(snapshot);
      setError(err.response?.data?.message || "Could not update task.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="page-actions">
        <div>
          <h2 className="page-title">Task Management</h2>
          <p className="text-slate-500">Plan, track and complete your work efficiently.</p>
        </div>
        {isAdmin && (
          <button className="btn-primary" onClick={() => { setForm({ ...emptyForm, assignmentDate: todayKey() }); setError(""); setOpen(true); }}>
            <Plus size={16} /> Create Task
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total Tasks" value={totals.total} />
        <Stat label="Today's Tasks" value={totals.today} />
        <Stat label="Overdue Tasks" value={totals.overdue} tone="rose" />
        <Stat label="Urgent Tasks" value={totals.urgent} tone="rose" />
      </div>

      <div className="card space-y-3 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              className="input pl-9"
              placeholder="Search by task title"
              value={filters.q}
              onChange={(e) => setFilters({ ...filters, q: e.target.value })}
            />
          </label>
          <div className="chip-row">
            {[
              { id: "all", label: "All Tasks" },
              { id: "today", label: "Today's Tasks" },
              { id: "overdue", label: "Overdue" },
              { id: "urgent", label: "Urgent" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`rounded-full px-3 py-1.5 text-sm font-medium ${
                  filters.quick === f.id ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
                onClick={() => setFilters({ ...filters, quick: f.id })}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {isAdmin && (
            <select className="input" value={filters.employee} onChange={(e) => setFilters({ ...filters, employee: e.target.value })}>
              <option value="">Employee</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
            </select>
          )}
          <select className="input" value={filters.priority} onChange={(e) => setFilters({ ...filters, priority: e.target.value })}>
            <option value="">Priority</option>
            <option value="URGENT">Urgent</option>
            <option value="MEDIUM">Medium</option>
            <option value="NORMAL">Normal</option>
          </select>
          <select className="input" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
            <option value="">Category</option>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select className="input" value={filters.deadline} onChange={(e) => setFilters({ ...filters, deadline: e.target.value })}>
            <option value="">Deadline</option>
            <option value="has">Has deadline</option>
            <option value="none">No deadline</option>
          </select>
          <select className="input" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="ALL">Status</option>
            {COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </div>
        <button type="button" className="text-sm font-semibold text-slate-500" onClick={() => setFilters(emptyFilters)}>
          Clear filters
        </button>
      </div>

      {workStatus === "ON_BREAK" && (
        <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <AlertTriangle size={16} /> You are on break. Starting a task will not change attendance.
        </p>
      )}
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {missingTask && <p className="text-sm text-rose-600">{missingTask}</p>}
      {notice && (
        <p className="flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {notice}
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss"><X size={14} /></button>
        </p>
      )}

      {!loaded && <p className="text-slate-500">Loading tasks…</p>}

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={({ active }) => {
          skipOpen.current = true;
          setActiveId(active.id);
        }}
        onDragEnd={(e) => {
          onDragEnd(e);
          setTimeout(() => { skipOpen.current = false; }, 120);
        }}
        onDragCancel={() => {
          setActiveId(null);
          setTimeout(() => { skipOpen.current = false; }, 120);
        }}
      >
        <div className="-mx-3 flex snap-x gap-4 overflow-x-auto px-3 pb-4 sm:-mx-0 sm:px-0">
          {COLUMNS.map((col) => (
            <TaskColumn
              key={col.id}
              column={col}
              items={grouped[col.id]}
              onOpen={(a) => { if (!skipOpen.current) setReview(a); }}
              canDrag={(a) => canDrag(a, user)}
              highlighted={activeAssignment ? validTargets(activeAssignment, user.role).includes(col.id) : false}
              isAdmin={isAdmin}
              people={people}
              onReassign={reassign}
            />
          ))}
        </div>
        <DragOverlay>{activeAssignment ? <TaskCardPreview assignment={activeAssignment} /> : null}</DragOverlay>
      </DndContext>

      {open && (
        <Modal title="Create task" onClose={() => setOpen(false)} wide>
          <form className="space-y-3" onSubmit={assign}>
            <p className="label">Task type</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={`rounded-xl border px-3 py-2 text-sm font-semibold ${form.source === "new" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}
                onClick={() => setForm({ ...form, source: "new", taskId: "", libraryQuery: "" })}
              >
                Create new task
              </button>
              <button
                type="button"
                className={`rounded-xl border px-3 py-2 text-sm font-semibold ${form.source === "library" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}
                onClick={() => setForm({ ...form, source: "library", title: "" })}
              >
                From library
              </button>
            </div>
            {form.source === "new" ? (
              <>
                <label className="label">Task title</label>
                <input
                  className="input"
                  autoFocus
                  placeholder="Type the new task name"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                />
                <textarea className="input" placeholder="Description (optional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                <input className="input" placeholder="Category (optional)" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
              </>
            ) : (
              <>
                <label className="label">Search library</label>
                <input
                  className="input"
                  placeholder="Type to find a saved task"
                  value={form.libraryQuery}
                  onChange={(e) => setForm({ ...form, libraryQuery: e.target.value })}
                />
                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200">
                  {library
                    .filter((t) => !form.libraryQuery || t.title.toLowerCase().includes(form.libraryQuery.toLowerCase()))
                    .map((t) => (
                      <label key={t.id} className={`flex cursor-pointer items-center gap-2 border-b border-slate-100 px-3 py-2 text-sm last:border-b-0 ${form.taskId === t.id ? "bg-blue-50 font-semibold text-blue-800" : "text-slate-700"}`}>
                        <input type="radio" name="libraryTask" checked={form.taskId === t.id} onChange={() => setForm({ ...form, taskId: t.id })} />
                        {t.title}
                      </label>
                    ))}
                  {library.length === 0 && <p className="px-3 py-4 text-sm text-slate-400">No saved tasks yet. Use Create new task and type a title.</p>}
                </div>
              </>
            )}
            <label className="label">Assign employees</label>
            <input
              className="input"
              placeholder="Type to find an employee"
              value={form.employeeQuery}
              onChange={(e) => setForm({ ...form, employeeQuery: e.target.value })}
            />
            <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200">
              {people
                .filter((p) => !form.employeeQuery || p.fullName.toLowerCase().includes(form.employeeQuery.toLowerCase()))
                .map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-center gap-2 border-b border-slate-100 px-3 py-2 text-sm last:border-b-0">
                    <input
                      type="checkbox"
                      checked={form.employeeIds.includes(p.id)}
                      onChange={(e) => setForm({
                        ...form,
                        employeeIds: e.target.checked ? [...form.employeeIds, p.id] : form.employeeIds.filter((id) => id !== p.id),
                      })}
                    />
                    {p.fullName}
                  </label>
                ))}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="label">Assignment date</label>
                <input className="input" type="date" value={form.assignmentDate} onChange={(e) => setForm({ ...form, assignmentDate: e.target.value })} />
              </div>
              <div>
                <label className="label">Deadline</label>
                <input className="input" type="datetime-local" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
              </div>
            </div>
            <select className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>URGENT</option>
            </select>
            <textarea className="input" placeholder="Instructions" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn-primary w-full sm:w-auto">Save the task</button>
            </div>
          </form>
        </Modal>
      )}

      {created && (
        <Modal title="Task successfully created" onClose={() => setCreated(null)} wide>
          <p className="text-sm text-slate-600">Assigned employees. Open WhatsApp only if you want to notify them — the chat will not send until you tap Send.</p>
          <div className="mt-4">
            <AssignmentNotifyList assignments={created} onNeedPhone={() => { setCreated(null); navigate("/users"); }} />
          </div>
          <button type="button" className="btn-primary mt-4 w-full sm:w-auto" onClick={() => setCreated(null)}>Done</button>
        </Modal>
      )}

      {editItem && (
        <Modal title="Edit task" onClose={() => setEditItem(null)} wide>
          <form className="space-y-3" onSubmit={saveEdit}>
            <input className="input" value={editItem.title} onChange={(e) => setEditItem({ ...editItem, title: e.target.value })} required />
            <textarea className="input" placeholder="Description" value={editItem.description} onChange={(e) => setEditItem({ ...editItem, description: e.target.value })} />
            <select className="input" value={editItem.assignedToId} onChange={(e) => setEditItem({ ...editItem, assignedToId: e.target.value })}>
              {!people.some((p) => p.id === editItem.assignedToId) && (
                <option value={editItem.assignedToId}>{editItem.assignedToName || "Current assignee"}</option>
              )}
              {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
            </select>
            <div className="grid gap-3 md:grid-cols-2">
              <input className="input" type="date" value={editItem.assignmentDate} onChange={(e) => setEditItem({ ...editItem, assignmentDate: e.target.value })} />
              <input className="input" type="datetime-local" value={editItem.deadline} onChange={(e) => setEditItem({ ...editItem, deadline: e.target.value })} />
            </div>
            <select className="input" value={editItem.priority} onChange={(e) => setEditItem({ ...editItem, priority: e.target.value })}>
              <option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>URGENT</option>
            </select>
            <textarea className="input" placeholder="Instructions" value={editItem.instructions} onChange={(e) => setEditItem({ ...editItem, instructions: e.target.value })} />
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => setEditItem(null)}>Cancel</button>
              <button className="btn-primary w-full sm:w-auto">Save changes</button>
            </div>
          </form>
        </Modal>
      )}

      {review && (
        <TaskDrawer
          assignment={review}
          isAdmin={isAdmin}
          onClose={() => {
            setReview(null);
            if (searchParams.get("assignment")) {
              searchParams.delete("assignment");
              setSearchParams(searchParams, { replace: true });
            }
          }}
          onStatus={changeStatus}
          onComment={addComment}
          onReassign={reassign}
          people={people}
          onEdit={() => startEdit(review)}
          onDelete={() => removeAssignment(review.id)}
          onNeedPhone={() => navigate("/users")}
        />
      )}
    </div>
  );
}

function Stat({ label, value, tone }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${tone === "rose" ? "text-rose-600" : "text-slate-900"}`}>{value}</p>
    </div>
  );
}
