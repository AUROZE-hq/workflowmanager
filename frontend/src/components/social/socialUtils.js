export const SOCIAL_COLUMNS = [
  { id: "IDEA_CREATED", title: "Idea Created", tint: "bg-slate-100", header: "text-slate-700" },
  { id: "CONTENT_CREATION", title: "Content Creation", tint: "bg-sky-50", header: "text-sky-800" },
  { id: "READY_TO_PUBLISH", title: "Ready to Publish", tint: "bg-amber-50", header: "text-amber-800" },
  { id: "PUBLISHED", title: "Published", tint: "bg-violet-50", header: "text-violet-800" },
  { id: "ADMIN_VERIFIED", title: "Admin Verified", tint: "bg-emerald-50", header: "text-emerald-800" },
];

export function initials(name = "") {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "?";
}

export function socialProgress(status) {
  return {
    IDEA_CREATED: 10,
    CONTENT_CREATION: 40,
    READY_TO_PUBLISH: 65,
    PUBLISHED: 85,
    ADMIN_VERIFIED: 100,
  }[status] || 0;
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

export function isOverdue(task) {
  if (!task.scheduledAt) return false;
  if (["PUBLISHED", "ADMIN_VERIFIED"].includes(task.status)) return false;
  return new Date(task.scheduledAt).getTime() < Date.now();
}

export function validSocialTargets(task, user) {
  const status = task.status;
  if (user.role === "ADMIN") {
    return {
      IDEA_CREATED: ["CONTENT_CREATION"],
      CONTENT_CREATION: ["READY_TO_PUBLISH"],
      READY_TO_PUBLISH: ["PUBLISHED"],
      PUBLISHED: ["ADMIN_VERIFIED"],
      ADMIN_VERIFIED: [],
    }[status] || [];
  }
  const isCreator = task.creatorId === user.id;
  const isPublisher = task.publisherId === user.id;
  if (status === "IDEA_CREATED" && isCreator) return ["CONTENT_CREATION"];
  if (status === "CONTENT_CREATION" && isCreator) return ["READY_TO_PUBLISH"];
  if (status === "READY_TO_PUBLISH" && isPublisher) return ["PUBLISHED"];
  return [];
}

export function canDragSocial(task, user) {
  return user.role === "ADMIN" && validSocialTargets(task, user).length > 0;
}

export function isDriveUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    return (url.protocol === "https:" || url.protocol === "http:") && ["drive.google.com", "docs.google.com"].includes(url.hostname);
  } catch {
    return false;
  }
}

export function taskDriveLinks(task) {
  const list = [];
  if (task?.driveLink) list.push(task.driveLink);
  if (Array.isArray(task?.driveLinks)) list.push(...task.driveLinks);
  if (Array.isArray(task?.handover?.driveLinks)) list.push(...task.handover.driveLinks);
  return [...new Set(list.filter(Boolean))];
}

export function applySocialFilters(list, filters, today) {
  return list.filter((t) => {
    if (filters.quick === "today") {
      const key = t.scheduledAt ? new Date(t.scheduledAt).toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" }) : "";
      if (key !== today) return false;
    }
    if (filters.quick === "upcoming" && (!t.scheduledAt || new Date(t.scheduledAt) <= new Date() || ["PUBLISHED", "ADMIN_VERIFIED"].includes(t.status))) return false;
    if (filters.quick === "overdue" && !isOverdue(t)) return false;
    if (filters.quick === "pending_publish" && t.status !== "READY_TO_PUBLISH") return false;
    if (filters.quick === "pending_verify" && t.status !== "PUBLISHED") return false;
    if (filters.status && filters.status !== "ALL" && t.status !== filters.status) return false;
    if (filters.employee && t.creatorId !== filters.employee && t.publisherId !== filters.employee) return false;
    if (filters.platform && !(t.platforms || []).includes(filters.platform)) return false;
    if (filters.priority && notifyPriority(t.priority) !== filters.priority) return false;
    if (filters.q) {
      const q = filters.q.toLowerCase();
      const hay = `${t.title} ${t.idea} ${(t.platforms || []).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
