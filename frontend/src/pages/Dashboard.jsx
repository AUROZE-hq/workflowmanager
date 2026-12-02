import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api";
import WorkControls from "../components/WorkControls";
import StatusBadge from "../components/StatusBadge";
import { formatDuration, formatTime } from "../utils/format";

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get("/dashboard").then(({ data: d }) => setData(d));
    const t = setInterval(() => api.get("/dashboard").then(({ data: d }) => setData(d)), 20000);
    return () => clearInterval(t);
  }, []);

  if (!data) return <p className="text-slate-500">Loading dashboard…</p>;

  if (user.role === "ADMIN") return <AdminDash data={data} />;
  return <EmployeeDash data={data} user={user} />;
}

function EmployeeDash({ data, user }) {
  const todayTasks = data.assignments.filter((a) => a.assignmentDate === data.dateKey);
  return (
    <div className="space-y-6">
      <div>
        <h2 className="page-title">Welcome, {user.fullName.split(" ")[0]}</h2>
        <p className="text-slate-500">Your workday, tasks and updates in one place.</p>
      </div>
      <WorkControls />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Card title="Today’s tasks" value={todayTasks.length} />
        <Card title="Ongoing" value={data.assignments.filter((a) => a.status === "ONGOING").length} />
        <Card title="Completed / review" value={data.assignments.filter((a) => ["COMPLETED", "PENDING_REVIEW", "APPROVED"].includes(a.status)).length} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold">Assigned tasks</h3>
            <Link className="text-sm text-blue-600" to="/tasks">View all</Link>
          </div>
          <List items={data.assignments.slice(0, 6)} empty="No tasks yet." render={(a) => (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium break-words">{a.task.title}</p>
                <p className="text-xs text-slate-500">{a.assignmentDate}</p>
              </div>
              <StatusBadge status={a.status} />
            </div>
          )} />
        </div>
        <div className="card p-5">
          <h3 className="mb-3 font-semibold">Upcoming deadlines</h3>
          <List items={data.upcoming} empty="No upcoming deadlines." render={(a) => (
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 break-words">{a.task.title}</p>
              <StatusBadge status={a.status} />
            </div>
          )} />
        </div>
        <div className="card p-5">
          <h3 className="mb-3 font-semibold">Social media</h3>
          <List items={data.social} empty="No social assignments." render={(s) => (
            <div className="flex items-center justify-between">
              <p>{s.title}</p>
              <StatusBadge status={s.status} />
            </div>
          )} />
        </div>
        <div className="card p-5">
          <h3 className="mb-3 font-semibold">Notifications</h3>
          <List items={data.notifications} empty="You're all caught up." render={(n) => (
            <div>
              <p className="font-medium">{n.title}</p>
              <p className="text-xs text-slate-500">{n.body}</p>
            </div>
          )} />
        </div>
      </div>
    </div>
  );
}

function AdminDash({ data }) {
  const c = data.cards;
  return (
    <div className="space-y-6">
      <div>
        <h2 className="page-title">Company overview</h2>
        <p className="text-slate-500">Live status for {data.dateKey} (Asia/Colombo).</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Card title="Employees" value={c.totalEmployees} />
        <Card title="Working" value={c.currentlyWorking} />
        <Card title="On break" value={c.onBreak} />
        <Card title="Not started" value={c.notStarted} />
        <Card title="Finished" value={c.finished} />
        <Card title="Tasks" value={c.totalTasks} />
        <Card title="Ongoing tasks" value={c.ongoingTasks} />
        <Card title="Pending reviews" value={c.pendingReviews} />
        <Card title="Hours today" value={formatDuration(c.totalWorkingHoursTodayMs)} />
        <Card title="OT requests" value={c.pendingOvertime} />
      </div>
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
          <h3 className="font-semibold">Live employee status</h3>
          <Link className="shrink-0 text-sm text-blue-600" to="/attendance">Open attendance</Link>
        </div>
        <div className="space-y-3 p-4 pt-0 md:hidden">
          {data.live.map((row) => (
            <div key={row.employee.id} className="rounded-xl bg-slate-50 p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium">{row.employee.fullName}</p>
                <StatusBadge status={row.status} />
              </div>
              <p className="mt-2 text-xs text-slate-500">Start {formatTime(row.startTime)}</p>
              <p className="text-xs text-slate-500">Worked {formatDuration(row.totals.workMs)} · Break {formatDuration(row.totals.breakMs)}</p>
            </div>
          ))}
          {!data.live.length && <p className="text-sm text-slate-500">No employees yet.</p>}
        </div>
        <div className="table-wrap hidden md:block">
          <table className="data">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Start time</th>
                <th>Current status</th>
                <th>Total worked</th>
                <th>Break time</th>
              </tr>
            </thead>
            <tbody>
              {data.live.map((row) => (
                <tr key={row.employee.id}>
                  <td className="font-medium">{row.employee.fullName}</td>
                  <td>{formatTime(row.startTime)}</td>
                  <td><StatusBadge status={row.status} /></td>
                  <td>{formatDuration(row.totals.workMs)}</td>
                  <td>{formatDuration(row.totals.breakMs)}</td>
                </tr>
              ))}
              {!data.live.length && <tr><td colSpan={5} className="text-slate-500">No employees yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h3 className="mb-3 font-semibold">Upcoming deadlines</h3>
          <List items={data.upcoming} empty="None" render={(a) => (
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 break-words">{a.task.title} · {a.assignedTo.fullName}</span>
              <StatusBadge status={a.status} />
            </div>
          )} />
        </div>
        <div className="card p-5">
          <h3 className="mb-3 font-semibold">Recent activity</h3>
          <List items={data.recent} empty="None" render={(a) => (
            <p className="text-sm"><span className="font-medium">{a.user?.fullName || "System"}</span> · {a.action.replaceAll("_", " ")}</p>
          )} />
        </div>
      </div>
    </div>
  );
}

function Card({ title, value }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
    </div>
  );
}

function List({ items, empty, render }) {
  if (!items?.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={item.id} className="rounded-xl bg-slate-50 p-3">{render(item)}</div>
      ))}
    </div>
  );
}
