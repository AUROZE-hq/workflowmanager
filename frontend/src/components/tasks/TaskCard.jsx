import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { Calendar, Clock, Paperclip, MessageSquare } from "lucide-react";
import { formatDate, formatDateTime } from "../../utils/format";
import { initials, isOverdue, notifyPriority, priorityStyle, progressFor } from "./taskUtils";

export default function TaskCard({ assignment, onOpen, disabled, isAdmin, people, onReassign }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: assignment.id,
    disabled,
    data: { assignment },
  });
  const style = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.35 : 1,
  };
  const pri = priorityStyle(assignment.priority);
  const overdue = isOverdue(assignment);
  const comments = (assignment.history || []).filter((h) => h.message).length;
  const hasFiles = Array.isArray(assignment.attachments) && assignment.attachments.length > 0;
  const progress = progressFor(assignment.status);

  return (
    <article
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className="cursor-grab touch-manipulation rounded-2xl border border-slate-100 bg-white p-3.5 shadow-card active:cursor-grabbing"
      onClick={(e) => {
        e.stopPropagation();
        if (!isDragging) onOpen(assignment);
      }}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${pri.badge}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${pri.dot}`} />
          {pri.label}
        </span>
        {overdue && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">Overdue</span>}
      </div>
      <h4 className="text-sm font-semibold leading-snug text-slate-900">{assignment.task.title}</h4>
      {(assignment.instructions || assignment.task.description) && (
        <p className="mt-1 line-clamp-2 text-xs text-slate-500">{assignment.instructions || assignment.task.description}</p>
      )}
      {assignment.task.category && (
        <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">{assignment.task.category}</p>
      )}
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${notifyPriority(assignment.priority) === "URGENT" ? "bg-rose-500" : "bg-blue-500"}`}
          style={{ width: `${progress}%` }}
        />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2" onPointerDown={(e) => isAdmin && e.stopPropagation()} onClick={(e) => isAdmin && e.stopPropagation()}>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-white">
            {initials(assignment.assignedTo?.fullName)}
          </span>
          {isAdmin ? (
            <select
              className="min-w-0 max-w-[9.5rem] truncate rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-xs font-medium text-slate-700"
              value={assignment.assignedToId}
              title="Change assigned employee"
              onChange={(e) => onReassign(assignment.id, e.target.value)}
            >
              {!people?.some((p) => p.id === assignment.assignedToId) && (
                <option value={assignment.assignedToId}>{assignment.assignedTo?.fullName}</option>
              )}
              {(people || []).map((p) => (
                <option key={p.id} value={p.id}>{p.fullName}</option>
              ))}
            </select>
          ) : (
            <span className="truncate text-xs font-medium text-slate-600">{assignment.assignedTo?.fullName}</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5 text-slate-400">
          {hasFiles && <Paperclip size={13} />}
          {comments > 0 && (
            <span className="inline-flex items-center gap-0.5 text-[10px]">
              <MessageSquare size={13} />
              {comments}
            </span>
          )}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <Calendar size={12} />
          {formatDate(assignment.assignmentDate)}
        </span>
        {assignment.deadline && (
          <span className={`inline-flex items-center gap-1 ${overdue ? "font-semibold text-rose-600" : ""}`}>
            <Clock size={12} />
            {formatDateTime(assignment.deadline)}
          </span>
        )}
      </div>
    </article>
  );
}

export function TaskCardPreview({ assignment }) {
  if (!assignment) return null;
  const pri = priorityStyle(assignment.priority);
  return (
    <div className="w-72 rounded-2xl border border-blue-100 bg-white p-3.5 shadow-xl">
      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${pri.badge}`}>{pri.label}</span>
      <p className="mt-2 text-sm font-semibold">{assignment.task.title}</p>
      <p className="mt-1 text-xs text-slate-500">{assignment.assignedTo?.fullName}</p>
    </div>
  );
}
