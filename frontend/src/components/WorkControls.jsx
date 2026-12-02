import { useEffect, useMemo, useState } from "react";
import { Coffee, Play, Pause, Square } from "lucide-react";
import api from "../api";
import { formatDuration } from "../utils/format";
import StatusBadge from "./StatusBadge";
import Modal from "./Modal";

export default function WorkControls({ compact }) {
  const [work, setWork] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [breakOpen, setBreakOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [, setTick] = useState(0);

  async function load() {
    const { data } = await api.get("/work/today");
    setWork(data);
  }

  useEffect(() => {
    load().catch(() => setError("Could not load working time."));
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    const poll = setInterval(() => load().catch(() => {}), 20000);
    return () => {
      clearInterval(t);
      clearInterval(poll);
    };
  }, []);

  const liveWork = useMemo(() => {
    if (!work) return 0;
    let ms = work.totals.workMs;
    if (work.activeSession) ms += Date.now() - new Date(work.activeSession.startTime).getTime();
    return ms;
  }, [work]);

  const liveBreak = useMemo(() => {
    if (!work) return 0;
    let ms = work.totals.breakMs;
    if (work.activeBreak) ms += Date.now() - new Date(work.activeBreak.startTime).getTime();
    return ms;
  }, [work]);

  async function run(path, body) {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.post(path, body);
      setWork(data);
      setBreakOpen(false);
      setEndOpen(false);
      setReason("");
    } catch (e) {
      setError(e.response?.data?.message || "Action failed.");
    } finally {
      setLoading(false);
    }
  }

  if (!work) return <div className="card p-6 text-sm text-slate-500">Loading working time…</div>;

  const status = work.status;
  const canStart = ["NOT_STARTED", "FINISHED"].includes(status);
  const canBreak = ["WORKING", "OVERTIME"].includes(status);
  const canResume = status === "ON_BREAK";
  const canEnd = ["WORKING", "ON_BREAK", "OVERTIME"].includes(status);

  return (
    <div className="card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">Working time</p>
          <h3 className="mt-1 text-lg sm:text-xl font-semibold">Today’s session</h3>
        </div>
        <StatusBadge status={status} />
      </div>
      <div className={`mt-4 grid gap-2 sm:gap-3 ${compact ? "grid-cols-2" : "grid-cols-2 md:grid-cols-4"}`}>
        <Stat label="Worked" value={formatDuration(liveWork)} />
        <Stat label="Breaks" value={formatDuration(liveBreak)} />
        <Stat label="Sessions" value={work.totals.sessionCount} />
        <Stat label="Potential OT" value={formatDuration(work.totals.potentialOvertimeMs)} />
      </div>
      {error && <p className="mt-4 text-sm text-rose-600">{error}</p>}
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3 md:grid-cols-4">
        <button className="btn-primary w-full" disabled={!canStart || loading} onClick={() => run("/work/start")}>
          <Play size={16} /> Start work
        </button>
        <button className="btn-secondary w-full" disabled={!canBreak || loading} onClick={() => setBreakOpen(true)}>
          <Coffee size={16} /> Take break
        </button>
        <button className="btn-primary w-full" disabled={!canResume || loading} onClick={() => run("/work/resume")}>
          <Pause size={16} /> Resume work
        </button>
        <button className="btn-danger w-full" disabled={!canEnd || loading} onClick={() => setEndOpen(true)}>
          <Square size={16} /> End workday
        </button>
      </div>
      {breakOpen && (
        <Modal title="Take a break" onClose={() => setBreakOpen(false)}>
          <label className="label">Break reason (optional)</label>
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Lunch, meeting, etc." />
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button className="btn-secondary w-full sm:w-auto" onClick={() => setBreakOpen(false)}>Cancel</button>
            <button className="btn-primary w-full sm:w-auto" disabled={loading} onClick={() => run("/work/break", { reason })}>Start break</button>
          </div>
        </Modal>
      )}
      {endOpen && (
        <Modal title="End workday?" onClose={() => setEndOpen(false)}>
          <p className="text-sm text-slate-600">This stops the current session. Time after this will not count as working hours. Logging out later will not change this record.</p>
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button className="btn-secondary w-full sm:w-auto" onClick={() => setEndOpen(false)}>Cancel</button>
            <button className="btn-danger w-full sm:w-auto" disabled={loading} onClick={() => run("/work/end")}>End workday</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
    </div>
  );
}
