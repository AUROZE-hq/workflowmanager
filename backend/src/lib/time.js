import { DateTime } from "luxon";

export const ZONE = "Asia/Colombo";

export function nowUtc() {
  return new Date();
}

export function colomboDateKey(date = new Date()) {
  return DateTime.fromJSDate(date, { zone: "utc" }).setZone(ZONE).toISODate();
}

export function dayWindowUtc(dateKey) {
  const start = DateTime.fromISO(dateKey, { zone: ZONE }).startOf("day").toUTC();
  const end = DateTime.fromISO(dateKey, { zone: ZONE }).endOf("day").toUTC();
  return { start: start.toJSDate(), end: end.toJSDate() };
}

export function dateKeysInRange(fromKey, toKey) {
  const keys = [];
  let cursor = DateTime.fromISO(fromKey, { zone: ZONE }).startOf("day");
  const end = DateTime.fromISO(toKey, { zone: ZONE }).startOf("day");
  while (cursor <= end) {
    keys.push(cursor.toISODate());
    cursor = cursor.plus({ days: 1 });
  }
  return keys;
}

export function periodRange(period, from, to) {
  const today = colomboDateKey();
  if (from && to) return { from, to };
  const now = DateTime.now().setZone(ZONE);
  if (period === "yesterday") {
    const y = now.minus({ days: 1 }).toISODate();
    return { from: y, to: y };
  }
  if (period === "week") {
    return { from: now.startOf("week").toISODate(), to: today };
  }
  if (period === "month") {
    return { from: now.startOf("month").toISODate(), to: today };
  }
  return { from: today, to: today };
}

export function overlapMs(start, end, windowStart, windowEnd) {
  const s = Math.max(new Date(start).getTime(), windowStart.getTime());
  const e = Math.min(new Date(end || nowUtc()).getTime(), windowEnd.getTime());
  return Math.max(0, e - s);
}

export function formatDuration(ms) {
  const totalMinutes = Math.floor(Number(ms) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} hr${hours === 1 ? "" : "s"}`;
  return `${hours} hr${hours === 1 ? "" : "s"} ${minutes} min`;
}

export function hoursFromMs(ms) {
  return Math.round((Number(ms) / 3600000) * 100) / 100;
}

export function serializeBigInt(value) {
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(serializeBigInt);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = serializeBigInt(v);
    return out;
  }
  return value;
}
