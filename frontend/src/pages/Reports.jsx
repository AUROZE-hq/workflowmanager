import { useEffect, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import api, { downloadDailyHours } from "../api";

export default function Reports() {
  const [period, setPeriod] = useState("month");
  const [rows, setRows] = useState([]);
  const [social, setSocial] = useState(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  useEffect(() => {
    const params = period === "custom" ? { from, to } : { period };
    if (period === "custom" && (!from || !to)) return;
    api.get("/reports/performance", { params }).then(({ data }) => setRows(data.rows));
    api.get("/reports/social").then(({ data }) => setSocial(data));
  }, [period, from, to]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="page-title">Reports</h2>
        <p className="text-slate-500">Employee performance, attendance totals and social contribution.</p>
      </div>
      <div className="chip-row">
        {["today", "week", "month", "custom"].map((p) => (
          <button key={p} className={period === p ? "btn-primary" : "btn-secondary"} onClick={() => setPeriod(p)}>
            {p}
          </button>
        ))}
      </div>
      {period === "custom" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      )}
      <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => downloadDailyHours({ format: "xlsx", period, from, to })}>Export hours (Excel)</button>
      <div className="card h-64 p-4 sm:h-80 sm:p-5">
        <h3 className="mb-4 font-semibold">Working hours</h3>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows.map((r) => ({ name: r.employee.fullName.split(" ")[0], hours: r.workHours }))}>
            <XAxis dataKey="name" />
            <YAxis />
            <Tooltip />
            <Bar dataKey="hours" fill="#2563eb" radius={[8, 8, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="space-y-3 md:hidden">
        {rows.map((r) => (
          <div key={r.employee.id} className="card p-4">
            <p className="font-semibold">{r.employee.fullName}</p>
            <p className="mt-2 text-sm text-slate-600">Work {r.workHours} hrs · Break {r.breakHours} · OT {r.approvedOvertimeHours}</p>
            <p className="text-xs text-slate-500">Tasks {r.completedTasks}/{r.totalTasks} · {r.completionPct}%</p>
          </div>
        ))}
      </div>
      <div className="card overflow-hidden hidden md:block">
        <table className="data">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Work hrs</th>
              <th>Break hrs</th>
              <th>Approved OT</th>
              <th>Tasks</th>
              <th>Completion</th>
              <th>Posts created</th>
              <th>Published</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.employee.id}>
                <td>{r.employee.fullName}</td>
                <td>{r.workHours}</td>
                <td>{r.breakHours}</td>
                <td>{r.approvedOvertimeHours}</td>
                <td>{r.completedTasks}/{r.totalTasks}</td>
                <td>{r.completionPct}%</td>
                <td>{r.postsCreated}</td>
                <td>{r.postsPublished}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {social && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Object.entries(social.counts).map(([k, v]) => (
            <div key={k} className="card p-4">
              <p className="text-xs uppercase text-slate-500">{k.replaceAll("_", " ")}</p>
              <p className="text-2xl font-semibold">{v}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
