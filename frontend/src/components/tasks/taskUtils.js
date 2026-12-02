export const COLUMNS = [
  { id: "ASSIGNED", title: "Assigned", tint: "bg-slate-100", header: "text-slate-700", icon: "Inbox" },
  { id: "ONGOING", title: "Ongoing", tint: "bg-sky-50", header: "text-sky-800", icon: "PlayCircle" },
  { id: "PENDING_REVIEW", title: "Pending Review", tint: "bg-amber-50", header: "text-amber-800", icon: "Clock" },
  { id: "APPROVED", title: "Approved", tint: "bg-emerald-50", header: "text-emerald-800", icon: "CheckCircle2" },
  { id: "REVISION_REQUIRED", title: "Revision Required", tint: "bg-rose-50", header: "text-rose-800", icon: "RotateCcw" },
];

export function boardStatus(status) {
  if (status === "COMPLETED") return "PENDING_REVIEW";
  return status;
}

export function notifyPriority(priority) {
  if (priority === "URGENT" || priority === "HIGH") return "URGENT";
  if (priority === "MEDIUM") return "MEDIUM";
  return "NORMAL";
}

export function priorityStyle(priority) {
  const p = notifyPriority(priority);
  if (p === "URGENT") return { badge: "bg-rose-50 text-rose-700", dot: "bg-rose-500", label: "Urgent" };
  if (p === "MEDIUM") return { badge: "bg-amber-50 text-amber-800", dot: "bg-amber-400", label: "Medium" };
  return { badge: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500", label: "Normal" };
}

export function initials(name = "") {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("") || "?";
}

export function progressFor(status) {
  const map = {
    ASSIGNED: 8,
    ONGOING: 42,
    REVISION_REQUIRED: 38,
    PENDING_REVIEW: 78,
    COMPLETED: 78,
    APPROVED: 100,
  };
  return map[status] || 0;
}

export function isOverdue(assignment) {
  if (!assignment.deadline) return false;
  if (boardStatus(assignment.status) === "APPROVED") return false;
  return new Date(assignment.deadline).getTime() < Date.now();
}

export function validTargets(assignment, role) {
  const status = boardStatus(assignment.status);
  if (role === "ADMIN") {
    const map = {
      ASSIGNED: ["ONGOING"],
      ONGOING: ["PENDING_REVIEW", "APPROVED", "REVISION_REQUIRED"],
      PENDING_REVIEW: ["APPROVED", "REVISION_REQUIRED"],
      REVISION_REQUIRED: ["ONGOING", "APPROVED"],
      APPROVED: [],
    };
    return map[status] || [];
  }
  const map = {
    ASSIGNED: ["ONGOING"],
    ONGOING: ["PENDING_REVIEW"],
    PENDING_REVIEW: [],
    REVISION_REQUIRED: ["ONGOING", "PENDING_REVIEW"],
    APPROVED: [],
  };
  return map[status] || [];
}

export function canDrag(assignment, user) {
  if (!user) return false;
  if (user.role === "ADMIN") return validTargets(assignment, "ADMIN").length > 0;
  if (assignment.assignedToId !== user.id) return false;
  return validTargets(assignment, "EMPLOYEE").length > 0;
}

export function applyFilters(list, filters, today) {
  return list.filter((a) => {
    const status = boardStatus(a.status);
    if (filters.quick === "today" && a.assignmentDate !== today) return false;
    if (filters.quick === "overdue" && !isOverdue(a)) return false;
    if (filters.quick === "urgent" && notifyPriority(a.priority) !== "URGENT") return false;
    if (filters.status && filters.status !== "ALL" && status !== filters.status) return false;
    if (filters.employee && a.assignedToId !== filters.employee) return false;
    if (filters.priority && notifyPriority(a.priority) !== filters.priority) return false;
    if (filters.category && (a.task.category || "") !== filters.category) return false;
    if (filters.deadline === "has" && !a.deadline) return false;
    if (filters.deadline === "none" && a.deadline) return false;
    if (filters.q) {
      const q = filters.q.toLowerCase();
      const hay = `${a.task.title} ${a.task.description || ""} ${a.instructions || ""} ${a.assignedTo?.fullName || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
