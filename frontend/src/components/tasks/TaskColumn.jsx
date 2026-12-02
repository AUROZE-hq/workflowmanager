import { useDroppable } from "@dnd-kit/core";
import { CheckCircle2, Clock, Inbox, PlayCircle, RotateCcw } from "lucide-react";
import TaskCard from "./TaskCard";

const ICONS = { Inbox, PlayCircle, Clock, CheckCircle2, RotateCcw };

export default function TaskColumn({ column, items, onOpen, canDrag, highlighted, isAdmin, people, onReassign }) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const Icon = ICONS[column.icon] || Inbox;
  return (
    <section
      ref={setNodeRef}
      className={`flex w-[min(19rem,85vw)] shrink-0 snap-start flex-col rounded-2xl ${column.tint} ${
        isOver || highlighted ? "ring-2 ring-blue-400 ring-offset-2" : ""
      }`}
    >
      <header className="flex items-center justify-between px-3 py-3">
        <div className={`flex items-center gap-2 text-sm font-semibold ${column.header}`}>
          <Icon size={16} />
          {column.title}
        </div>
        <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-bold text-slate-600">{items.length}</span>
      </header>
      <div className="min-h-[12rem] flex-1 space-y-3 overflow-y-auto px-3 pb-3" style={{ maxHeight: "calc(100vh - 22rem)" }}>
        {items.map((a) => (
          <TaskCard
            key={a.id}
            assignment={a}
            onOpen={onOpen}
            disabled={!canDrag(a)}
            isAdmin={isAdmin}
            people={people}
            onReassign={onReassign}
          />
        ))}
        {!items.length && (
          <p className="rounded-xl border border-dashed border-slate-200 bg-white/60 px-3 py-8 text-center text-xs text-slate-400">
            No tasks in this column
          </p>
        )}
      </div>
    </section>
  );
}
