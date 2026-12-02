import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { Calendar, Link2, Paperclip } from "lucide-react";
import { formatDateTime } from "../../utils/format";
import { initials, isOverdue, priorityStyle, socialProgress, taskDriveLinks } from "./socialUtils";

function Avatar({ name }) {
  return (
    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-[9px] font-bold text-white" title={name}>
      {initials(name)}
    </span>
  );
}

export default function SocialCard({ task, onOpen, disabled }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    disabled,
    data: { task },
  });
  const style = { transform: CSS.Translate.toString(transform), opacity: isDragging ? 0.35 : 1 };
  const pri = priorityStyle(task.priority);
  const overdue = isOverdue(task);
  const urls = task.publishedUrls && typeof task.publishedUrls === "object" ? Object.values(task.publishedUrls).filter(Boolean) : [];
  const driveLinks = taskDriveLinks(task);

  return (
    <article
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className="cursor-grab rounded-2xl border border-slate-100 bg-white p-3.5 shadow-card active:cursor-grabbing"
      onClick={() => { if (!isDragging) onOpen(task); }}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${pri.badge}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${pri.dot}`} />
          {pri.label}
        </span>
        {overdue && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">Overdue</span>}
      </div>
      <h4 className="text-sm font-semibold text-slate-900">{task.title}</h4>
      <p className="mt-1 line-clamp-2 text-xs text-slate-500">{task.idea}</p>
      <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">{(task.platforms || []).join(" · ")}</p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-blue-500" style={{ width: `${socialProgress(task.status)}%` }} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center -space-x-1">
          {task.creator && <Avatar name={task.creator.fullName} />}
          {task.publisher && task.publisher.id !== task.creator?.id && <Avatar name={task.publisher.fullName} />}
        </div>
        <div className="flex items-center gap-1.5 text-slate-400">
          {driveLinks.length > 0 && <Paperclip size={13} title="Google Drive attached" />}
          {urls.length > 0 && <Link2 size={13} title="Published URL" />}
        </div>
      </div>
      <p className="mt-2 truncate text-[11px] text-slate-600"><span className="font-semibold text-slate-500">Creator:</span> {task.creator?.fullName || "—"}</p>
      <p className="truncate text-[11px] text-slate-600"><span className="font-semibold text-slate-500">Publisher:</span> {task.publisher?.fullName || "—"}</p>
      {task.creatorSubmittedAt && <p className="mt-1 text-[11px] font-medium text-amber-700">Creator submitted</p>}
      {task.scheduledAt && (
        <p className={`mt-1 inline-flex items-center gap-1 text-[11px] ${overdue ? "font-semibold text-rose-600" : "text-slate-400"}`}>
          <Calendar size={12} /> {formatDateTime(task.scheduledAt)}
        </p>
      )}
    </article>
  );
}

export function SocialCardPreview({ task }) {
  if (!task) return null;
  return (
    <div className="w-72 rounded-2xl border border-blue-100 bg-white p-3.5 shadow-xl">
      <p className="text-sm font-semibold">{task.title}</p>
      <p className="mt-1 text-xs text-slate-500">{(task.platforms || []).join(" · ")}</p>
    </div>
  );
}
