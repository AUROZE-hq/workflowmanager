import { useMemo, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import StatusBadge from "../StatusBadge";
import { formatDateTime, formatDuration } from "../../utils/format";
import { initials, isDriveUrl, socialProgress, taskDriveLinks } from "./socialUtils";

const PLATFORMS = ["INSTAGRAM", "FACEBOOK", "TIKTOK", "LINKEDIN"];

export default function SocialDrawer({
  task,
  user,
  onClose,
  onStartWork,
  onSubmitContent,
  onStartPublish,
  onMarkPublished,
  onPause,
  onResume,
  onComment,
  onRevision,
  onApprove,
  onEdit,
  onDelete,
}) {
  const isAdmin = user.role === "ADMIN";
  const isCreator = task.creatorId === user.id;
  const isPublisher = task.publisherId === user.id;
  const links = taskDriveLinks(task);
  const locked = Boolean(task.submissionLocked);
  const urls = task.publishedUrls && typeof task.publishedUrls === "object" ? task.publishedUrls : {};
  const act = task.activity || {};
  const creationOpen = (task.workSessions || []).some((s) => s.kind === "CREATION" && s.isActive && s.userId === user.id);
  const publishOpen = (task.workSessions || []).some((s) => s.kind === "PUBLISHING" && s.isActive && s.userId === user.id);

  const [driveLinks, setDriveLinks] = useState(links.length ? links : [""]);
  const [attachments, setAttachments] = useState((task.attachments || []).map((a) => a.url || a).concat([""]));
  const [contentDescription, setContentDescription] = useState(task.contentDescription || "");
  const [message, setMessage] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [publishedUrls, setPublishedUrls] = useState(() => {
    const next = {};
    for (const p of task.platforms || []) next[p] = urls[p] || "";
    return next;
  });
  const [error, setError] = useState("");

  const canCreate = isAdmin || isCreator;
  const canPublish = isAdmin || isPublisher;
  const showHandover = links.length > 0 || task.creatorSubmittedAt;

  async function run(fn) {
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err.response?.data?.message || "Could not update.");
    }
  }

  const timeline = useMemo(() => (task.stages || []).map((s) => ({
    id: s.id,
    at: s.createdAt,
    who: s.user?.fullName,
    event: s.extra?.event || s.stage,
    message: s.message,
  })), [task.stages]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" className="absolute inset-0 bg-slate-900/40" aria-label="Close details" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Social post</p>
            <h3 className="mt-1 text-lg font-bold">{task.title}</h3>
          </div>
          <button type="button" className="rounded-xl p-2 hover:bg-slate-100" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap gap-2">
            <StatusBadge status={task.status} />
            <StatusBadge status={task.priority} />
            {task.creatorSubmittedAt && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Creator submitted</span>}
          </div>
          <p className="text-sm text-slate-600">{task.idea}</p>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{(task.platforms || []).join(" · ")}</p>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <Person label="Creator" name={task.creator?.fullName} />
            <Person label="Publisher" name={task.publisher?.fullName} />
            <Meta label="Scheduled" value={formatDateTime(task.scheduledAt)} />
            <Meta label="Asset required" value={task.requireAsset === false ? "Optional" : "Required"} />
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold text-slate-500">Progress</p>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-blue-500" style={{ width: `${socialProgress(task.status)}%` }} />
            </div>
          </div>

          {showHandover && (
            <section className="rounded-2xl border border-amber-100 bg-amber-50/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Google Drive handover</p>
              <p className="mt-1 text-xs text-amber-900/80">Publisher can open these files. Private Drive files still need shared access.</p>
              {task.contentDescription && <p className="mt-2 text-sm text-slate-700">{task.contentDescription}</p>}
              {task.creatorMessage && <p className="mt-1 text-sm text-slate-600">Notes: {task.creatorMessage}</p>}
              <p className="mt-1 text-xs text-slate-500">Submitted {formatDateTime(task.creatorSubmittedAt)}</p>
              <div className="mt-3 space-y-2">
                {links.map((link) => (
                  <a key={link} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-blue-700" href={link} target="_blank" rel="noreferrer">
                    Open Google Drive <ExternalLink size={14} />
                  </a>
                ))}
                {(task.attachments || []).map((file) => (
                  <a key={file.url || file} className="block truncate text-sm text-blue-600" href={file.url || file} target="_blank" rel="noreferrer">
                    {file.name || file.url || file}
                  </a>
                ))}
              </div>
            </section>
          )}

          {Object.keys(urls).length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500">Published URLs</p>
              {Object.entries(urls).map(([k, v]) => (
                <a key={k} className="mt-1 block truncate text-sm text-blue-600" href={v} target="_blank" rel="noreferrer">{k}: {v}</a>
              ))}
            </div>
          )}

          <section className="rounded-2xl bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Activity details</p>
            <dl className="mt-3 space-y-1.5 text-sm">
              <Row label="Creator login" value={formatDateTime(act.creatorLoginAt)} extra={act.creatorOnline ? "Online" : "Offline"} />
              <Row label="Publisher login" value={formatDateTime(act.publisherLoginAt)} extra={act.publisherOnline ? "Online" : "Offline"} />
              <Row label="Content creation started" value={formatDateTime(act.creationStartedAt)} />
              <Row label="Content submitted" value={formatDateTime(act.creationSubmittedAt)} />
              <Row label="Publishing started" value={formatDateTime(act.publishingStartedAt)} />
              <Row label="Published" value={formatDateTime(act.publishedAt)} />
              <Row label="Content creation duration" value={formatDuration(act.creationMs)} />
              <Row label="Publishing duration" value={formatDuration(act.publishingMs)} />
              <Row label="Total active task duration" value={formatDuration(act.totalMs)} />
            </dl>
          </section>

          <div>
            <p className="mb-2 text-xs font-semibold text-slate-500">Activity timeline</p>
            {timeline.map((s) => (
              <p key={s.id} className="text-xs text-slate-500">
                {formatDateTime(s.at)} · {s.who} · {s.event}{s.message ? ` · ${s.message}` : ""}
              </p>
            ))}
          </div>

          {task.status === "CONTENT_CREATION" && canCreate && !locked && (
            <section className="space-y-2 rounded-2xl border border-slate-100 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Submit content</p>
              <textarea className="input" placeholder="Content description" value={contentDescription} onChange={(e) => setContentDescription(e.target.value)} />
              <textarea className="input" placeholder="Completion message" value={message} onChange={(e) => setMessage(e.target.value)} />
              {driveLinks.map((link, i) => (
                <div key={i} className="flex gap-2">
                  <input className="input" placeholder="Google Drive link" value={link} onChange={(e) => setDriveLinks(driveLinks.map((v, idx) => (idx === i ? e.target.value : v)))} />
                  {isDriveUrl(link) && (
                    <a className="btn-secondary shrink-0" href={link} target="_blank" rel="noreferrer">Open</a>
                  )}
                </div>
              ))}
              <button type="button" className="text-sm font-semibold text-blue-600" onClick={() => setDriveLinks([...driveLinks, ""])}>Add another Drive link</button>
              {attachments.map((url, i) => (
                <input key={i} className="input" placeholder="Optional file URL" value={url} onChange={(e) => setAttachments(attachments.map((v, idx) => (idx === i ? e.target.value : v)))} />
              ))}
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                I confirm this content is ready to hand over to the publisher
              </label>
            </section>
          )}

          {task.status === "READY_TO_PUBLISH" && canPublish && (
            <section className="space-y-2 rounded-2xl border border-slate-100 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Mark as published</p>
              {(task.platforms || []).map((p) => (
                <input
                  key={p}
                  className="input"
                  placeholder={`${p} published URL`}
                  value={publishedUrls[p] || ""}
                  onChange={(e) => setPublishedUrls({ ...publishedUrls, [p]: e.target.value })}
                />
              ))}
              <textarea className="input" placeholder="Publishing completion message" value={message} onChange={(e) => setMessage(e.target.value)} />
            </section>
          )}

          {!(task.status === "CONTENT_CREATION" && canCreate) && !(task.status === "READY_TO_PUBLISH" && canPublish) && (
            <textarea className="input" placeholder="Comment or revision note" value={message} onChange={(e) => setMessage(e.target.value)} />
          )}
          {error && <p className="text-sm text-rose-600">{error}</p>}
        </div>
        <footer className="space-y-2 border-t border-slate-100 px-5 py-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {task.status === "IDEA_CREATED" && canCreate && (
              <button className="btn-primary w-full sm:w-auto" onClick={() => run(() => onStartWork(task.id))}>Start work</button>
            )}
            {task.status === "CONTENT_CREATION" && canCreate && (
              <>
                {creationOpen
                  ? <button className="btn-secondary w-full sm:w-auto" onClick={() => run(() => onPause(task.id, "CREATION"))}>Pause</button>
                  : <button className="btn-secondary w-full sm:w-auto" onClick={() => run(() => onResume(task.id, "CREATION"))}>Resume</button>}
                <button
                  className="btn-primary w-full sm:w-auto"
                  onClick={() => run(() => onSubmitContent(task.id, {
                    driveLinks: driveLinks.filter(Boolean),
                    attachments: attachments.filter(Boolean).map((url) => ({ url })),
                    contentDescription,
                    creatorMessage: message,
                    confirmed,
                  }))}
                >
                  Submit content
                </button>
              </>
            )}
            {task.status === "READY_TO_PUBLISH" && canPublish && (
              <>
                {!task.publisherStartedAt && (
                  <button className="btn-secondary w-full sm:w-auto" onClick={() => run(() => onStartPublish(task.id))}>Start publishing</button>
                )}
                {publishOpen && <button className="btn-secondary w-full sm:w-auto" onClick={() => run(() => onPause(task.id, "PUBLISHING"))}>Pause</button>}
                {task.publisherStartedAt && !publishOpen && (
                  <button className="btn-secondary w-full sm:w-auto" onClick={() => run(() => onResume(task.id, "PUBLISHING"))}>Resume</button>
                )}
                <button
                  className="btn-primary w-full sm:w-auto"
                  onClick={() => run(() => onMarkPublished(task.id, { publishedUrls, publisherMessage: message, publishedAt: new Date().toISOString() }))}
                >
                  Mark as published
                </button>
              </>
            )}
            {task.status === "PUBLISHED" && isAdmin && (
              <>
                <button className="btn-primary w-full sm:w-auto" onClick={() => run(() => onApprove(task.id, message))}>Approve</button>
                <button className="btn-danger w-full sm:w-auto" onClick={() => run(() => onRevision(task.id, "CREATOR", message))}>Revise creator</button>
                <button className="btn-danger w-full sm:w-auto" onClick={() => run(() => onRevision(task.id, "PUBLISHER", message))}>Revise publisher</button>
              </>
            )}
            <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => run(() => onComment(task.id, message))}>Add comment</button>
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

function Person({ label, name }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-0.5 flex items-center gap-2 text-sm">
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-white">{initials(name)}</span>
        {name || "—"}
      </p>
    </div>
  );
}

function Meta({ label, value }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-0.5 text-sm text-slate-800">{value || "—"}</p>
    </div>
  );
}

function Row({ label, value, extra }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-800">
        {value || "—"}
        {extra && <span className="ml-2 text-xs font-normal text-slate-400">{extra}</span>}
      </dd>
    </div>
  );
}
