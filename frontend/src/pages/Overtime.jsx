import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import api from "../api";
import StatusBadge from "../components/StatusBadge";
import Modal from "../components/Modal";
import { formatDateTime, formatDuration, localInputToISO, todayKey, toDatetimeLocal } from "../utils/format";

export default function Overtime() {
  const { user } = useAuth();
  const isAdmin = user.role === "ADMIN";
  const [requests, setRequests] = useState([]);
  const [summary, setSummary] = useState([]);
  const [open, setOpen] = useState(false);
  const [tasks, setTasks] = useState([]);
  const [form, setForm] = useState({
    dateKey: todayKey(),
    startTime: toDatetimeLocal(),
    endTime: toDatetimeLocal(new Date(Date.now() + 3600000)),
    reason: "",
    workDescription: "",
    taskAssignmentId: "",
  });
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState(null);

  async function load() {
    const { data } = await api.get("/overtime", { params: { status: filter || undefined } });
    setRequests(data.requests);
    if (isAdmin) {
      const s = await api.get("/overtime/summary");
      setSummary(s.data.rows);
    }
    const t = await api.get("/tasks/assignments");
    setTasks(t.data.assignments);
  }
  useEffect(() => { load(); }, [filter]);

  async function submit(e) {
    e.preventDefault();
    setError("");
    try {
      await api.post("/overtime", {
        ...form,
        startTime: localInputToISO(form.startTime),
        endTime: localInputToISO(form.endTime),
        taskAssignmentId: form.taskAssignmentId || undefined,
      });
      setOpen(false);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Could not submit overtime.");
    }
  }

  function canChange(r) {
    return isAdmin || r.status === "PENDING" || r.status === "MORE_INFO";
  }

  function startEdit(r) {
    setEdit({
      id: r.id,
      dateKey: r.dateKey,
      startTime: toDatetimeLocal(new Date(r.startTime)),
      endTime: toDatetimeLocal(new Date(r.endTime)),
      reason: r.reason,
      workDescription: r.workDescription,
      taskAssignmentId: r.taskAssignmentId || "",
    });
  }

  async function saveEdit(e) {
    e.preventDefault();
    setError("");
    try {
      await api.patch(`/overtime/${edit.id}`, {
        dateKey: edit.dateKey,
        startTime: localInputToISO(edit.startTime),
        endTime: localInputToISO(edit.endTime),
        reason: edit.reason,
        workDescription: edit.workDescription,
        taskAssignmentId: edit.taskAssignmentId || null,
      });
      setEdit(null);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Could not update overtime.");
    }
  }

  async function removeRequest(id) {
    if (!window.confirm("Delete this overtime request?")) return;
    try {
      await api.delete(`/overtime/${id}`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Could not delete overtime.");
    }
  }

  async function review(id, status) {
    const adminComments = window.prompt("Admin comments (optional)") || "";
    await api.post(`/overtime/${id}/review`, { status, adminComments });
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="page-actions">
        <div>
          <h2 className="page-title">Overtime</h2>
          <p className="text-slate-500">Submit overtime for approval. Extra hours in the timesheet are not auto-approved.</p>
        </div>
        <button className="btn-primary" onClick={() => setOpen(true)}>Submit overtime</button>
      </div>
      <div className="chip-row">
        {["", "PENDING", "APPROVED", "REJECTED", "MORE_INFO"].map((s) => (
          <button key={s} className={filter === s ? "btn-primary" : "btn-secondary"} onClick={() => setFilter(s)}>
            {s || "All"}
          </button>
        ))}
      </div>
      {isAdmin && (
        <div className="grid gap-3 md:grid-cols-3">
          {summary.map((row) => (
            <div key={row.user.id} className="card p-4">
              <p className="text-sm text-slate-500">{row.user.fullName}</p>
              <p className="text-xl font-semibold">{row.hours} hrs approved</p>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-3 md:hidden">
        {requests.map((r) => (
          <div key={r.id} className="card p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                {isAdmin && <p className="font-medium">{r.user.fullName}</p>}
                <p className="text-sm text-slate-600">{r.dateKey} · {formatDuration(r.durationMs)}</p>
                <p className="mt-1 text-sm">{r.reason}</p>
              </div>
              <StatusBadge status={r.status} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {isAdmin && r.status === "PENDING" && (
                <>
                  <button className="btn-secondary text-xs" onClick={() => review(r.id, "APPROVED")}>Approve</button>
                  <button className="btn-secondary text-xs" onClick={() => review(r.id, "REJECTED")}>Reject</button>
                  <button className="btn-secondary text-xs" onClick={() => review(r.id, "MORE_INFO")}>More</button>
                </>
              )}
              {canChange(r) && (
                <>
                  <button className="btn-secondary text-xs" onClick={() => startEdit(r)}>Edit</button>
                  <button className="btn-danger text-xs" onClick={() => removeRequest(r.id)}>Delete</button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="card overflow-hidden hidden md:block">
        <table className="data">
          <thead>
            <tr>
              {isAdmin && <th>Employee</th>}
              <th>Date</th>
              <th>Period</th>
              <th>Duration</th>
              <th>Reason</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {requests.map((r) => (
              <tr key={r.id}>
                {isAdmin && <td>{r.user.fullName}</td>}
                <td>{r.dateKey}</td>
                <td>{formatDateTime(r.startTime)} – {formatDateTime(r.endTime)}</td>
                <td>{formatDuration(r.durationMs)}</td>
                <td>{r.reason}</td>
                <td><StatusBadge status={r.status} /></td>
                <td className="space-x-2 whitespace-nowrap">
                  {isAdmin && r.status === "PENDING" && (
                    <>
                      <button className="text-sm font-semibold text-emerald-700" onClick={() => review(r.id, "APPROVED")}>Approve</button>
                      <button className="text-sm font-semibold text-rose-700" onClick={() => review(r.id, "REJECTED")}>Reject</button>
                      <button className="text-sm font-semibold text-amber-700" onClick={() => review(r.id, "MORE_INFO")}>More info</button>
                    </>
                  )}
                  {canChange(r) && (
                    <>
                      <button className="text-sm font-semibold text-blue-600" onClick={() => startEdit(r)}>Edit</button>
                      <button className="text-sm font-semibold text-rose-600" onClick={() => removeRequest(r.id)}>Delete</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && !open && !edit && <p className="text-sm text-rose-600">{error}</p>}
      {edit && (
        <Modal title="Edit overtime" onClose={() => setEdit(null)}>
          <form className="space-y-3" onSubmit={saveEdit}>
            <input className="input" type="date" value={edit.dateKey} onChange={(e) => setEdit({ ...edit, dateKey: e.target.value })} />
            <input className="input" type="datetime-local" value={edit.startTime} onChange={(e) => setEdit({ ...edit, startTime: e.target.value })} />
            <input className="input" type="datetime-local" value={edit.endTime} onChange={(e) => setEdit({ ...edit, endTime: e.target.value })} />
            <input className="input" placeholder="Reason" value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} required />
            <textarea className="input" placeholder="Work description" value={edit.workDescription} onChange={(e) => setEdit({ ...edit, workDescription: e.target.value })} required />
            <select className="input" value={edit.taskAssignmentId} onChange={(e) => setEdit({ ...edit, taskAssignmentId: e.target.value })}>
              <option value="">Related task (optional)</option>
              {tasks.map((t) => <option key={t.id} value={t.id}>{t.task.title}</option>)}
            </select>
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => setEdit(null)}>Cancel</button>
              <button className="btn-primary w-full sm:w-auto">Save changes</button>
            </div>
          </form>
        </Modal>
      )}
      {open && (
        <Modal title="Submit overtime" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={submit}>
            <input className="input" type="date" value={form.dateKey} onChange={(e) => setForm({ ...form, dateKey: e.target.value })} />
            <input className="input" type="datetime-local" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
            <input className="input" type="datetime-local" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
            <input className="input" placeholder="Reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required />
            <textarea className="input" placeholder="Work description" value={form.workDescription} onChange={(e) => setForm({ ...form, workDescription: e.target.value })} required />
            <select className="input" value={form.taskAssignmentId} onChange={(e) => setForm({ ...form, taskAssignmentId: e.target.value })}>
              <option value="">Related task (optional)</option>
              {tasks.map((t) => <option key={t.id} value={t.id}>{t.task.title}</option>)}
            </select>
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn-primary w-full sm:w-auto">Submit for approval</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
