export function mapNotifyPriority(taskPriority) {
  if (taskPriority === "URGENT" || taskPriority === "HIGH") return "URGENT";
  if (taskPriority === "MEDIUM") return "MEDIUM";
  return "NORMAL";
}

export function priorityDotClass(priority) {
  if (priority === "URGENT") return "bg-rose-500";
  if (priority === "MEDIUM") return "bg-amber-400";
  return "bg-emerald-500";
}

export function priorityAccent(priority) {
  if (priority === "URGENT") return "border-l-rose-500";
  if (priority === "MEDIUM") return "border-l-amber-400";
  return "border-l-emerald-500";
}

export function highestUnreadPriority(items) {
  const unread = (items || []).filter((n) => !n.read);
  if (unread.some((n) => n.priority === "URGENT")) return "URGENT";
  if (unread.some((n) => n.priority === "MEDIUM")) return "MEDIUM";
  if (unread.length) return "NORMAL";
  return null;
}

export function notificationPath(n) {
  if (n.entityType === "TaskAssignment" && n.entityId) {
    return `/tasks?assignment=${encodeURIComponent(n.entityId)}`;
  }
  if (n.entityType === "OvertimeRequest") return "/overtime";
  if (n.entityType === "SocialMediaTask" && n.entityId) {
    return `/social?post=${encodeURIComponent(n.entityId)}`;
  }
  if (n.entityType === "SocialMediaTask") return "/social";
  return "/notifications";
}
