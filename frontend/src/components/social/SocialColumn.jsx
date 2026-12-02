import { useDroppable } from "@dnd-kit/core";
import SocialCard from "./SocialCard";

export default function SocialColumn({ column, items, onOpen, canDrag, highlighted }) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  return (
    <section
      ref={setNodeRef}
      className={`flex w-[min(19rem,85vw)] shrink-0 snap-start flex-col rounded-2xl ${column.tint} ${
        isOver || highlighted ? "ring-2 ring-blue-400 ring-offset-2" : ""
      }`}
    >
      <header className="flex items-center justify-between px-3 py-3">
        <p className={`text-sm font-semibold ${column.header}`}>{column.title}</p>
        <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-bold text-slate-600">{items.length}</span>
      </header>
      <div className="min-h-[12rem] flex-1 space-y-3 overflow-y-auto px-3 pb-3" style={{ maxHeight: "calc(100vh - 22rem)" }}>
        {items.map((t) => (
          <SocialCard key={t.id} task={t} onOpen={onOpen} disabled={!canDrag(t)} />
        ))}
        {!items.length && (
          <p className="rounded-xl border border-dashed border-slate-200 bg-white/60 px-3 py-8 text-center text-xs text-slate-400">
            No posts in this column
          </p>
        )}
      </div>
    </section>
  );
}
