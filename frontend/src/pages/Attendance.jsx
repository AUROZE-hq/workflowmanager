import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import api, { downloadDailyHours } from "../api";
import StatusBadge from "../components/StatusBadge";
import Modal from "../components/Modal";
import { formatDuration, formatTime, todayKey } from "../utils/format";

export default function Attendance() {
  const { user } = useAuth();
  if (user.role === "ADMIN") return <AdminAttendance />;
  return <MyAttendance />;
}

function CorrectionForm({ sessions, breaks, onSaved }) {
  const [target, setTarget] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const items = [
    ...sessions.map((s) => ({ ...s, type: "work", label: `Work ${formatTime(s.startTime)}` })),
    ...breaks.map((s) => ({ ...s, type: "break", label: `Break ${formatTime(s.startTime)}` })),
  ];

  async function save(e) {
    e.preventDefault();
    setError("");
    const item = items.find((i) => i.id === target);
    if (!item) return;
    try {
      await api.patch(`/attendance/session/${item.id}`, {
        type: item.type,
        startTime: startTime ? new Date(startTime).toISOString() : undefined,
        endTime: endTime ? new Date(endTime).toISOString() : undefined,
        reason,
      });
      setReason("");
      await onSaved();
    } catch (err) {
      setError(err.response?.data?.message || "Correction failed.");
    }
  }

  if (!items.length) return null;
  return (
    <form className="mt-6 space-y-2 rounded-xl bg-slate-50 p-4" onSubmit={save}>
      <h4 className="font-semibold">Correct a timestamp</h4>
      <select className="input" value={target} onChange={(e) => setTarget(e.target.value)} required>
        <option value="">Select session</option>
        {items.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
      </select>
      <input className="input" type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
      <input className="input" type="datetime-local" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
      <input className="input" placeholder="Correction reason" value={reason} onChange={(e) => setReason(e.target.value)} required />
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <button className="btn-secondary">Save correction</button>
    </form>
  );
}

function MyAttendance() {
  const [records, setRecords] = useState([]);
  useEffect(() => {
    api.get("/attendance/me", { params: { period: "month" } }).then(({ data }) => setRecords(data.records));
  }, []);
  return (
    <div className="space-y-6">
      <h2 className="page-title">Attendance</h2>
      <div className="space-y-3 md:hidden">
        {records.map((r) => (
          <div key={r.id} className="card p-4">
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold">{r.dateKey}</p>
              <StatusBadge status={r.status} />
            </div>
            <p className="mt-2 text-sm text-slate-600">{formatTime(r.firstStartTime)} – {formatTime(r.lastEndTime)}</p>
            <p className="text-xs text-slate-500">Work {formatDuration(r.totalWorkMs)} · Break {formatDuration(r.totalBreakMs)}</p>
          </div>
        ))}
      </div>
      <div className="card overflow-hidden hidden md:block">
        <table className="data">
          <thead>
            <tr>
              <th>Date</th>
              <th>First start</th>
              <th>Last end</th>
              <th>Work</th>
              <th>Break</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id}>
                <td>{r.dateKey}</td>
                <td>{formatTime(r.firstStartTime)}</td>
                <td>{formatTime(r.lastEndTime)}</td>
                <td>{formatDuration(r.totalWorkMs)}</td>
                <td>{formatDuration(r.totalBreakMs)}</td>
                <td><StatusBadge status={r.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminAttendance() {
  const [period, setPeriod] = useState("today");
  const [from, setFrom] = useState(todayKey());
  const [to, setTo] = useState(todayKey());
  const [rows, setRows] = useState([]);
  const [daily, setDaily] = useState([]);
  const [detail, setDetail] = useState(null);
  const [people, setPeople] = useState([]);
  const [userId, setUserId] = useState("");

  async function load() {
    const params = period === "custom" ? { from, to } : { period };
    const live = await api.get("/attendance/live", { params: { ...params, date: period === "custom" ? from : undefined } });
    setRows(live.data.rows);
    const d = await api.get("/attendance/daily", { params: { ...params, userId: userId || undefined } });
    setDaily(d.data.rows);
  }

  useEffect(() => {
    api.get("/users/directory").then(({ data }) => setPeople(data.users.filter((u) => u.role === "EMPLOYEE")));
  }, []);
  useEffect(() => { load(); }, [period, from, to, userId]);

  async function openDetail(empId, dateKey) {
    const { data } = await api.get(`/attendance/${empId}/${dateKey}`);
    setDetail(data);
  }

  async function verify(id, verified) {
    await api.patch(`/attendance/${id}/verify`, { verified });
    await load();
    if (detail?.attendance) {
      const { data } = await api.get(`/attendance/${detail.user.id}/${detail.dateKey}`);
      setDetail(data);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="page-title">Attendance</h2>
        <p className="text-slate-500">Live employee status and daily working hours.</p>
      </div>
      <div className="chip-row">
        {["today", "yesterday", "week", "month", "custom"].map((p) => (
          <button key={p} className={period === p ? "btn-primary" : "btn-secondary"} onClick={() => setPeriod(p)}>
            {p === "week" ? "This week" : p === "month" ? "This month" : p[0].toUpperCase() + p.slice(1)}
          </button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {period === "custom" && (
          <>
            <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </>
        )}
        <select className="input" value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="">All employees</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
        </select>
      </div>
      <div className="card overflow-hidden">
        <div className="p-4 font-semibold sm:p-5">Live status</div>
        <div className="space-y-3 px-4 pb-4 md:hidden">
          {rows.map((r) => (
            <button key={r.employee.id} type="button" className="w-full rounded-xl bg-slate-50 p-3 text-left" onClick={() => openDetail(r.employee.id, r.dateKey)}>
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium">{r.employee.fullName}</p>
                <StatusBadge status={r.status} />
              </div>
              <p className="mt-1 text-xs text-slate-500">Start {formatTime(r.startTime)} · Work {formatDuration(r.totals.workMs)} · Break {formatDuration(r.totals.breakMs)}</p>
            </button>
          ))}
        </div>
        <div className="table-wrap hidden md:block">
        <table className="data">
          <thead>
            <tr>
              <th>Employee</th><th>Start time</th><th>Current status</th><th>Total worked</th><th>Break time</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.employee.id} className="cursor-pointer hover:bg-slate-50" onClick={() => openDetail(r.employee.id, r.dateKey)}>
                <td className="font-medium">{r.employee.fullName}</td>
                <td>{formatTime(r.startTime)}</td>
                <td><StatusBadge status={r.status} /></td>
                <td>{formatDuration(r.totals.workMs)}</td>
                <td>{formatDuration(r.totals.breakMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <h3 className="font-semibold">Daily working hours</h3>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button type="button" className="btn-secondary w-full" onClick={() => downloadDailyHours({ format: "csv", period, from, to, userId: userId || undefined })}>CSV</button>
            <button type="button" className="btn-secondary w-full" onClick={() => downloadDailyHours({ format: "xlsx", period, from, to, userId: userId || undefined })}>Excel</button>
          </div>
        </div>
        <div className="space-y-3 px-4 pb-4 md:hidden">
          {daily.map((r) => (
            <button key={r.id} type="button" className="w-full rounded-xl bg-slate-50 p-3 text-left" onClick={() => openDetail(r.userId, r.dateKey)}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{r.user.fullName}</p>
                  <p className="text-xs text-slate-500">{r.dateKey}</p>
                </div>
                <StatusBadge status={r.status} />
              </div>
              <p className="mt-2 text-xs text-slate-500">Work {r.workHours} hrs · Break {r.breakHours} · OT {r.overtimeHours}</p>
            </button>
          ))}
        </div>
        <div className="table-wrap hidden md:block">
        <table className="data">
          <thead>
            <tr>
              <th>Employee</th><th>Date</th><th>First start</th><th>Last end</th><th>Sessions</th><th>Breaks</th><th>Work hours</th><th>Break hours</th><th>Overtime</th><th>Status</th><th>Verified</th>
            </tr>
          </thead>
          <tbody>
            {daily.map((r) => (
              <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => openDetail(r.userId, r.dateKey)}>
                <td>{r.user.fullName}</td>
                <td>{r.dateKey}</td>
                <td>{formatTime(r.firstStartTime)}</td>
                <td>{formatTime(r.lastEndTime)}</td>
                <td>{r.workSessionCount}</td>
                <td>{r.breakCount}</td>
                <td>{r.workHours}</td>
                <td>{r.breakHours}</td>
                <td>{r.overtimeHours}</td>
                <td><StatusBadge status={r.status} /></td>
                <td>{r.adminVerified ? "Yes" : "No"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
      {detail && (
        <Modal title={`${detail.user.fullName} · ${detail.dateKey}`} onClose={() => setDetail(null)} wide>
          <StatusBadge status={detail.status} />
          <p className="mt-2 text-sm text-slate-500">Work {formatDuration(detail.totals.workMs)} · Break {formatDuration(detail.totals.breakMs)}</p>
          <h4 className="mt-4 font-semibold">Sessions</h4>
          {detail.sessions.map((s) => (
            <p key={s.id} className="text-sm">{formatTime(s.startTime)} – {s.endTime ? formatTime(s.endTime) : "active"}</p>
          ))}
          <h4 className="mt-4 font-semibold">Breaks</h4>
          {detail.breaks.map((s) => (
            <p key={s.id} className="text-sm">{formatTime(s.startTime)} – {s.endTime ? formatTime(s.endTime) : "active"} {s.reason ? `· ${s.reason}` : ""}</p>
          ))}
          {detail.attendance && (
            <button className="btn-primary mt-4 w-full sm:w-auto" onClick={() => verify(detail.attendance.id, !detail.attendance.adminVerified)}>
              {detail.attendance.adminVerified ? "Unverify" : "Mark verified"}
            </button>
          )}
          <CorrectionForm sessions={detail.sessions} breaks={detail.breaks} onSaved={async () => {
            const { data } = await api.get(`/attendance/${detail.user.id}/${detail.dateKey}`);
            setDetail(data);
            await load();
          }} />
          {!!detail.corrections?.length && (
            <div className="mt-4">
              <h4 className="font-semibold">Audit log</h4>
              {detail.corrections.map((c) => (
                <p key={c.id} className="text-xs text-slate-500">{c.admin.fullName}: {c.reason}</p>
              ))}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
