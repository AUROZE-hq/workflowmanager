const ZONE = "Asia/Colombo";

export function formatTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleTimeString("en-LK", {
    timeZone: ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatDate(value) {
  if (!value) return "—";
  const d = typeof value === "string" && value.length === 10 ? `${value}T00:00:00+05:30` : value;
  return new Date(d).toLocaleDateString("en-GB", {
    timeZone: ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-GB", {
    timeZone: ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatDuration(ms) {
  const n = Number(ms || 0);
  const totalMinutes = Math.floor(n / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} hr${hours === 1 ? "" : "s"}`;
  return `${hours} hr${hours === 1 ? "" : "s"} ${minutes} min`;
}

export function todayKey() {
  return new Date().toLocaleDateString("en-CA", { timeZone: ZONE });
}

export function toDatetimeLocal(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

export function localInputToISO(value) {
  if (!value) return null;
  return new Date(`${value}:00+05:30`).toISOString();
}

export const statusLabel = {
  WORKING: "Working",
  ON_BREAK: "On Break",
  NOT_STARTED: "Not Started",
  FINISHED: "Finished",
  OVERTIME: "Overtime",
  INCOMPLETE: "Incomplete Record",
  ASSIGNED: "Assigned",
  ONGOING: "Ongoing",
  COMPLETED: "Completed",
  PENDING_REVIEW: "Pending Review",
  APPROVED: "Approved",
  REVISION_REQUIRED: "Revision Required",
  PENDING: "Pending",
  REJECTED: "Rejected",
  MORE_INFO: "More Info Needed",
  IDEA_CREATED: "Idea Created",
  CONTENT_CREATION: "Content Creation",
  READY_TO_PUBLISH: "Ready to Publish",
  PUBLISHED: "Published",
  ADMIN_VERIFIED: "Admin Verified",
  LOW: "Low",
  NORMAL: "Normal",
  HIGH: "High",
  URGENT: "Urgent",
  MEDIUM: "Medium",
};

export function badgeClass(status) {
  const map = {
    WORKING: "bg-emerald-50 text-emerald-700",
    ONGOING: "bg-emerald-50 text-emerald-700",
    APPROVED: "bg-emerald-50 text-emerald-700",
    PUBLISHED: "bg-emerald-50 text-emerald-700",
    ADMIN_VERIFIED: "bg-emerald-50 text-emerald-700",
    ON_BREAK: "bg-amber-50 text-amber-700",
    PENDING: "bg-amber-50 text-amber-700",
    PENDING_REVIEW: "bg-amber-50 text-amber-700",
    MORE_INFO: "bg-amber-50 text-amber-700",
    CONTENT_CREATION: "bg-amber-50 text-amber-700",
    READY_TO_PUBLISH: "bg-sky-50 text-sky-700",
    ASSIGNED: "bg-sky-50 text-sky-700",
    IDEA_CREATED: "bg-sky-50 text-sky-700",
    NOT_STARTED: "bg-slate-100 text-slate-600",
    FINISHED: "bg-indigo-50 text-indigo-700",
    COMPLETED: "bg-indigo-50 text-indigo-700",
    OVERTIME: "bg-violet-50 text-violet-700",
    INCOMPLETE: "bg-rose-50 text-rose-700",
    REJECTED: "bg-rose-50 text-rose-700",
    REVISION_REQUIRED: "bg-rose-50 text-rose-700",
    HIGH: "bg-rose-50 text-rose-700",
    URGENT: "bg-rose-50 text-rose-700",
    MEDIUM: "bg-amber-50 text-amber-800",
    NORMAL: "bg-emerald-50 text-emerald-700",
    LOW: "bg-emerald-50 text-emerald-700",
  };
  return map[status] || "bg-slate-100 text-slate-700";
}
