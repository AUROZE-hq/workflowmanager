import { prisma } from "../lib/prisma.js";
import { colomboDateKey, dayWindowUtc, nowUtc, overlapMs } from "../lib/time.js";

export async function getSettings() {
  return prisma.companySettings.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });
}

export function liveStatus({ sessions, breaks, totalWorkMs, standardMs, dateKey }) {
  const activeWork = sessions.find((s) => s.isActive && !s.endTime);
  const activeBreak = breaks.find((b) => b.isActive && !b.endTime);
  const today = colomboDateKey();
  if (activeBreak) return "ON_BREAK";
  if (activeWork) return Number(totalWorkMs) > standardMs ? "OVERTIME" : "WORKING";
  if (!sessions.length) return "NOT_STARTED";
  const unfinished = sessions.some((s) => !s.endTime) || breaks.some((b) => !b.endTime);
  if (unfinished && dateKey !== today) return "INCOMPLETE";
  if (unfinished) return "WORKING";
  return "FINISHED";
}

export async function recalcAttendance(userId, dateKey) {
  const { start, end } = dayWindowUtc(dateKey);
  const [sessions, breaks, settings] = await Promise.all([
    prisma.workSession.findMany({
      where: {
        userId,
        OR: [
          { dateKey },
          { startTime: { lte: end }, AND: [{ OR: [{ endTime: null }, { endTime: { gte: start } }] }] },
        ],
      },
      orderBy: { startTime: "asc" },
    }),
    prisma.breakSession.findMany({
      where: {
        userId,
        OR: [
          { dateKey },
          { startTime: { lte: end }, AND: [{ OR: [{ endTime: null }, { endTime: { gte: start } }] }] },
        ],
      },
      orderBy: { startTime: "asc" },
    }),
    getSettings(),
  ]);

  let totalWorkMs = 0;
  let totalBreakMs = 0;
  const daySessions = [];
  for (const s of sessions) {
    const ms = overlapMs(s.startTime, s.endTime, start, end);
    if (ms > 0 || s.dateKey === dateKey) {
      totalWorkMs += ms;
      daySessions.push(s);
    }
  }
  const dayBreaks = [];
  for (const b of breaks) {
    const ms = overlapMs(b.startTime, b.endTime, start, end);
    if (ms > 0 || b.dateKey === dateKey) {
      totalBreakMs += ms;
      dayBreaks.push(b);
    }
  }

  const first = daySessions[0];
  const lastEnded = [...daySessions].reverse().find((s) => s.endTime);
  const standardMs = Number(settings.standardDailyHours) * 3600000;
  const status = liveStatus({
    sessions: daySessions,
    breaks: dayBreaks,
    totalWorkMs,
    standardMs,
    dateKey,
  });

  const firstStart = first
    ? new Date(Math.max(new Date(first.startTime).getTime(), start.getTime()))
    : null;
  const lastEnd = lastEnded
    ? new Date(Math.min(new Date(lastEnded.endTime).getTime(), end.getTime()))
    : daySessions.some((s) => s.isActive)
      ? null
      : lastEnded?.endTime || null;

  return prisma.dailyAttendance.upsert({
    where: { userId_dateKey: { userId, dateKey } },
    create: {
      userId,
      dateKey,
      firstStartTime: firstStart,
      lastEndTime: lastEnd,
      workSessionCount: daySessions.length,
      breakCount: dayBreaks.length,
      totalWorkMs,
      totalBreakMs,
      status,
    },
    update: {
      firstStartTime: firstStart,
      lastEndTime: lastEnd,
      workSessionCount: daySessions.length,
      breakCount: dayBreaks.length,
      totalWorkMs,
      totalBreakMs,
      status,
    },
  });
}

export async function todayPayload(userId, dateKey = colomboDateKey()) {
  const { start, end } = dayWindowUtc(dateKey);
  const [sessions, breaks, settings, attendance] = await Promise.all([
    prisma.workSession.findMany({
      where: { userId, dateKey },
      orderBy: { startTime: "asc" },
    }),
    prisma.breakSession.findMany({
      where: { userId, dateKey },
      orderBy: { startTime: "asc" },
    }),
    getSettings(),
    prisma.dailyAttendance.findUnique({ where: { userId_dateKey: { userId, dateKey } } }),
  ]);

  const standardMs = Number(settings.standardDailyHours) * 3600000;
  let workMs = 0;
  let breakMs = 0;
  for (const s of sessions) workMs += overlapMs(s.startTime, s.endTime, start, end);
  for (const b of breaks) breakMs += overlapMs(b.startTime, b.endTime, start, end);
  const potentialOvertimeMs = Math.max(0, workMs - standardMs);
  const status = liveStatus({ sessions, breaks, totalWorkMs: workMs, standardMs, dateKey });

  return {
    dateKey,
    status,
    sessions,
    breaks,
    totals: {
      workMs,
      breakMs,
      sessionCount: sessions.length,
      breakCount: breaks.length,
      potentialOvertimeMs,
      standardMs,
    },
    activeSession: sessions.find((s) => s.isActive) || null,
    activeBreak: breaks.find((b) => b.isActive) || null,
    attendance,
    now: nowUtc(),
  };
}
