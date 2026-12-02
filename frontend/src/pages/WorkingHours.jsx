import { useEffect, useState } from "react";
import api from "../api";
import WorkControls from "../components/WorkControls";
import StatusBadge from "../components/StatusBadge";
import { formatDuration, formatTime, todayKey } from "../utils/format";

export default function WorkingHours() {
  const [date, setDate] = useState(todayKey());
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get("/work/today", { params: { date } }).then(({ data: d }) => setData(d));
  }, [date]);

  return (
    <div className="space-y-6">
      <div className="page-actions">
        <div>
          <h2 className="page-title">My working hours</h2>
          <p className="text-slate-500">Daily timesheet with work sessions and breaks.</p>
        </div>
        <input className="input w-full sm:w-auto" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      {date === todayKey() && <WorkControls />}
      {data && (
        <div className="card p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <StatusBadge status={data.status} />
            <span className="text-sm text-slate-500">Work {formatDuration(data.totals.workMs)} · Break {formatDuration(data.totals.breakMs)}</span>
          </div>
          <h3 className="mb-2 font-semibold">Work sessions</h3>
          <Timeline items={data.sessions} empty="No work sessions." />
          <h3 className="mb-2 mt-6 font-semibold">Breaks</h3>
          <Timeline items={data.breaks} empty="No breaks." extra />
        </div>
      )}
    </div>
  );
}

function Timeline({ items, empty, extra }) {
  if (!items.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th>Start</th>
            <th>End</th>
            <th>Duration</th>
            {extra && <th>Reason</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const end = item.endTime ? new Date(item.endTime) : new Date();
            return (
              <tr key={item.id}>
                <td>{formatTime(item.startTime)}</td>
                <td>{item.endTime ? formatTime(item.endTime) : "In progress"}</td>
                <td>{formatDuration(end - new Date(item.startTime))}</td>
                {extra && <td>{item.reason || "—"}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
