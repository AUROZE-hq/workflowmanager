import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncHandler, fail, ok } from "../lib/response.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { colomboDateKey, hoursFromMs, periodRange, serializeBigInt } from "../lib/time.js";
import { getSettings, recalcAttendance, todayPayload } from "../services/attendance.js";
import { logActivity } from "../services/activity.js";

const router = Router();
router.use(requireAuth);

router.get(
  "/live",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { from, to } = periodRange(req.query.period || "today", req.query.from, req.query.to);
    const dateKey = req.query.date || from;
    const employees = await prisma.user.findMany({
      where: { role: "EMPLOYEE", status: "ACTIVE" },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, jobTitle: true, username: true },
    });
    const rows = [];
    for (const emp of employees) {
      await recalcAttendance(emp.id, dateKey);
      const payload = await todayPayload(emp.id, dateKey);
      rows.push({
        employee: emp,
        dateKey,
        status: payload.status,
        startTime: payload.sessions[0]?.startTime || null,
        totals: payload.totals,
      });
    }
    return ok(res, serializeBigInt({ dateKey, from, to, rows }));
  })
);

router.get(
  "/daily",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { from, to } = periodRange(req.query.period || "today", req.query.from, req.query.to);
    const where = { dateKey: { gte: from, lte: to } };
    if (req.query.userId) where.userId = req.query.userId;
    const records = await prisma.dailyAttendance.findMany({
      where,
      include: { user: { select: { id: true, fullName: true, jobTitle: true } } },
      orderBy: [{ dateKey: "desc" }, { user: { fullName: "asc" } }],
    });
    const settings = await getSettings();
    const standardMs = Number(settings.standardDailyHours) * 3600000;
    const rows = records.map((r) => ({
      ...r,
      totalWorkMs: Number(r.totalWorkMs),
      totalBreakMs: Number(r.totalBreakMs),
      workHours: hoursFromMs(r.totalWorkMs),
      breakHours: hoursFromMs(r.totalBreakMs),
      overtimeHours: hoursFromMs(Math.max(0, Number(r.totalWorkMs) - standardMs)),
    }));
    return ok(res, { from, to, rows, standardHours: Number(settings.standardDailyHours) });
  })
);

router.get(
  "/me",
  asyncHandler(async (req, res) => {
    const { from, to } = periodRange(req.query.period || "week", req.query.from, req.query.to);
    const records = await prisma.dailyAttendance.findMany({
      where: { userId: req.user.id, dateKey: { gte: from, lte: to } },
      orderBy: { dateKey: "desc" },
    });
    return ok(res, serializeBigInt({ from, to, records }));
  })
);

router.get(
  "/:userId/:dateKey",
  asyncHandler(async (req, res) => {
    if (req.user.role !== "ADMIN" && req.user.id !== req.params.userId) {
      return fail(res, "Access denied.", 403);
    }
    await recalcAttendance(req.params.userId, req.params.dateKey);
    const payload = await todayPayload(req.params.userId, req.params.dateKey);
    const user = await prisma.user.findUnique({
      where: { id: req.params.userId },
      select: { id: true, fullName: true, jobTitle: true },
    });
    const corrections = await prisma.attendanceCorrection.findMany({
      where: { attendance: { userId: req.params.userId, dateKey: req.params.dateKey } },
      include: { admin: { select: { fullName: true } } },
      orderBy: { createdAt: "desc" },
    });
    return ok(res, serializeBigInt({ user, ...payload, corrections }));
  })
);

router.patch(
  "/:id/verify",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const record = await prisma.dailyAttendance.update({
      where: { id: req.params.id },
      data: { adminVerified: Boolean(req.body.verified), adminNotes: req.body.notes || undefined },
    });
    await logActivity({
      userId: req.user.id,
      action: "ATTENDANCE_VERIFIED",
      entityType: "DailyAttendance",
      entityId: record.id,
    });
    return ok(res, serializeBigInt({ record }));
  })
);

router.patch(
  "/session/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      startTime: z.string().datetime({ offset: true }).optional(),
      endTime: z.string().datetime({ offset: true }).nullable().optional(),
      reason: z.string().min(3),
      type: z.enum(["work", "break"]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Provide valid timestamps and a correction reason.");
    const model = parsed.data.type === "work" ? prisma.workSession : prisma.breakSession;
    const current = await model.findUnique({ where: { id: req.params.id } });
    if (!current) return fail(res, "Record not found.", 404);
    const data = {};
    if (parsed.data.startTime) data.startTime = new Date(parsed.data.startTime);
    if (parsed.data.endTime !== undefined) {
      data.endTime = parsed.data.endTime ? new Date(parsed.data.endTime) : null;
      data.isActive = !parsed.data.endTime;
    }
    const updated = await model.update({ where: { id: req.params.id }, data });
    const attendance = await recalcAttendance(current.userId, current.dateKey);
    await prisma.attendanceCorrection.create({
      data: {
        attendanceId: attendance.id,
        adminId: req.user.id,
        field: `${parsed.data.type}:${req.params.id}`,
        oldValue: JSON.stringify({ startTime: current.startTime, endTime: current.endTime }),
        newValue: JSON.stringify({ startTime: updated.startTime, endTime: updated.endTime }),
        reason: parsed.data.reason,
      },
    });
    await logActivity({
      userId: req.user.id,
      action: "ATTENDANCE_CORRECTION",
      entityType: parsed.data.type === "work" ? "WorkSession" : "BreakSession",
      entityId: updated.id,
      metadata: { reason: parsed.data.reason },
    });
    return ok(res, serializeBigInt({ updated, attendance }));
  })
);

export default router;
