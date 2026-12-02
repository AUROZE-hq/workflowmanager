import { useState } from "react";
import { X } from "lucide-react";
import StatusBadge from "../StatusBadge";
import { WhatsAppButton, WhatsAppHistory } from "../WhatsAppNotify";
import { formatDateTime } from "../../utils/format";
import { initials, isOverdue, progressFor } from "./taskUtils";

export default function TaskDrawer({
  assignment,
  isAdmin,
  people = [],
  onClose,
  onStatus,
  onEdit,
  onDelete,
  onComment,
  onNeedPhone,
  onReassign,
}) {
  const [message, setMessage] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const overdue = isOverdue(assignment);
  const drive = Array.isArray(assignment.attachments) ? assignment.attachments.find((a) => a.url)?.url : "";

  async function run(status, extraMessage) {
    setError("");
    try {
      await onStatus(assignment.id, status, extraMessage ?? message, link ? [{ url: link }] : undefined);
    } catch (err) {
      setError(err.response?.data?.message || "Could not update task.");
    }
  }

  async function comment() {
    if (!message.trim()) return;
    setError("");
    try {
      await onComment(assignment.id, message);
      setMessage("");
    } catch (err) {
      setError(err.response?.data?.message || "Could not add comment.");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" className="absolute inset-0 bg-slate-900/40" aria-label="Close details" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Task details</p>
            <h3 className="mt-1 text-lg font-bold text-slate-900">{assignment.task.title}</h3>
          </div>
          <button type="button" className="rounded-xl p-2 hover:bg-slate-100" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={assignment.status} />
            <StatusBadge status={assignment.priority} />
            {overdue && <span className="rounded-full bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white">Overdue</span>}
          </div>
          <p className="text-sm text-slate-600">{assignment.task.description || assignment.instructions || "No description."}</p>
          <div className="grid grid-cols-2 gap-3 text-sm">
            {isAdmin ? (
              <div className="col-span-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Assigned employee</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-white">
                    {initials(assignment.assignedTo?.fullName)}
                  </span>
                  <select
                    className="input"
                    value={assignment.assignedToId}
                    onChange={(e) => onReassign(assignment.id, e.target.value)}
                  >
                    {!people.some((p) => p.id === assignment.assignedToId) && (
                      <option value={assignment.assignedToId}>{assignment.assignedTo?.fullName}</option>
                    )}
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>{p.fullName}</option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <Meta label="Employee" value={assignment.assignedTo?.fullName} avatar={initials(assignment.assignedTo?.fullName)} />
            )}
            <Meta label="Assigned" value={assignment.assignmentDate} />
            <Meta label="Deadline" value={formatDateTime(assignment.deadline)} />
            <Meta label="Started" value={formatDateTime(assignment.startedAt)} />
            <Meta label="Submitted" value={formatDateTime(assignment.submittedAt)} />
            <Meta label="Approved" value={formatDateTime(assignment.approvedAt)} />
          </div>
          {assignment.task.category && <p className="text-xs uppercase tracking-wide text-slate-400">{assignment.task.category}</p>}
          <div>
            <p className="mb-1 text-xs font-semibold text-slate-500">Progress</p>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-blue-500" style={{ width: `${progressFor(assignment.status)}%` }} />
            </div>
          </div>
          {assignment.completionNote && (
            <div>
              <p className="text-xs font-semibold text-slate-500">Completion notes</p>
              <p className="mt-1 text-sm text-slate-700">{assignment.completionNote}</p>
            </div>
          )}
          {drive && (
            <a className="text-sm font-semibold text-blue-600" href={drive} target="_blank" rel="noreferrer">
              Open Google Drive link
            </a>
          )}
          {isAdmin && (
            <div>
              <WhatsAppButton assignment={assignment} onNeedPhone={onNeedPhone} />
              <WhatsAppHistory assignmentId={assignment.id} />
            </div>
          )}
          <div>
            <p className="mb-2 text-xs font-semibold text-slate-500">History</p>
            <div className="space-y-2">
              {(assignment.history || []).map((h) => (
                <p key={h.id} className="text-xs text-slate-500">
                  {formatDateTime(h.createdAt)} · {h.user.fullName} · {h.fromStatus && h.fromStatus !== h.toStatus ? `${h.fromStatus} → ${h.toStatus}` : h.toStatus}
                  {h.message ? ` · ${h.message}` : ""}
                </p>
              ))}
            </div>
          </div>
          <textarea className="input" placeholder="Completion notes, revision explanation or comment" value={message} onChange={(e) => setMessage(e.target.value)} />
          <input className="input" placeholder="Google Drive or file link" value={link} onChange={(e) => setLink(e.target.value)} />
          {error && <p className="text-sm text-rose-600">{error}</p>}
        </div>
        <footer className="space-y-2 border-t border-slate-100 px-5 py-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {!isAdmin && assignment.status === "ASSIGNED" && (
              <button className="btn-primary w-full sm:w-auto" onClick={() => run("ONGOING")}>Start task</button>
            )}
            {!isAdmin && assignment.status === "REVISION_REQUIRED" && (
              <button className="btn-primary w-full sm:w-auto" onClick={() => run("ONGOING")}>Resume work</button>
            )}
            {!isAdmin && ["ONGOING", "REVISION_REQUIRED"].includes(assignment.status) && (
              <button className="btn-primary w-full sm:w-auto" onClick={() => run("PENDING_REVIEW")}>Submit completed work</button>
            )}
            {isAdmin && ["PENDING_REVIEW", "COMPLETED"].includes(assignment.status) && (
              <>
                <button className="btn-primary w-full sm:w-auto" onClick={() => run("APPROVED")}>Approve</button>
                <button className="btn-danger w-full sm:w-auto" onClick={() => run("REVISION_REQUIRED")}>Request revision</button>
              </>
            )}
            <button type="button" className="btn-secondary w-full sm:w-auto" onClick={comment}>Add comment</button>
            {isAdmin && (
              <>
                <button type="button" className="btn-secondary w-full sm:w-auto" onClick={onEdit}>Edit</button>
                <button type="button" className="btn-danger w-full sm:w-auto" onClick={onDelete}>Delete</button>
              </>
            )}
          </div>
        </footer>
      </aside>
    </div>
  );
}

function Meta({ label, value, avatar }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-0.5 flex items-center gap-2 text-sm text-slate-800">
        {avatar && (
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-white">
            {avatar}
          </span>
        )}
        {value || "—"}
      </p>
    </div>
  );
}
