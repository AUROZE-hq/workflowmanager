import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { asyncHandler, fail, ok } from "../lib/response.js";
import { requireAuth } from "../middleware/auth.js";
import { colomboDateKey, nowUtc, serializeBigInt } from "../lib/time.js";
import { recalcAttendance, todayPayload } from "../services/attendance.js";
import { logActivity } from "../services/activity.js";

const router = Router();
router.use(requireAuth);

router.get(
  "/today",
  asyncHandler(async (req, res) => {
    const dateKey = req.query.date || colomboDateKey();
    const userId = req.user.role === "ADMIN" && req.query.userId ? req.query.userId : req.user.id;
    if (req.user.role !== "ADMIN" && userId !== req.user.id) return fail(res, "Access denied.", 403);
    const payload = await todayPayload(userId, dateKey);
    return ok(res, serializeBigInt(payload));
  })
);

router.post(
  "/start",
  asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const dateKey = colomboDateKey();
    const now = nowUtc();

    const result = await prisma.$transaction(async (tx) => {
      const activeWork = await tx.workSession.findFirst({ where: { userId, isActive: true } });
      const activeBreak = await tx.breakSession.findFirst({ where: { userId, isActive: true } });
      if (activeWork) throw Object.assign(new Error("You already have an active work session."), { status: 409 });
      if (activeBreak) throw Object.assign(new Error("Resume from break instead of starting a new session."), { status: 409 });

      const session = await tx.workSession.create({
        data: { userId, dateKey, startTime: now, isActive: true },
      });
      return session;
    });

    await recalcAttendance(userId, dateKey);
    await logActivity({ userId, action: "WORK_START", entityType: "WorkSession", entityId: result.id });
    return ok(res, serializeBigInt({ session: result, ...(await todayPayload(userId, dateKey)) }));
  })
);

router.post(
  "/break",
  asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const dateKey = colomboDateKey();
    const now = nowUtc();
    const reason = typeof req.body?.reason === "string" ? req.body.reason.slice(0, 500) : null;

    const result = await prisma.$transaction(async (tx) => {
      const activeWork = await tx.workSession.findFirst({ where: { userId, isActive: true } });
      if (!activeWork) throw Object.assign(new Error("Start work before taking a break."), { status: 409 });
      const activeBreak = await tx.breakSession.findFirst({ where: { userId, isActive: true } });
      if (activeBreak) throw Object.assign(new Error("A break is already in progress."), { status: 409 });

      await tx.workSession.update({
        where: { id: activeWork.id },
        data: { endTime: now, isActive: false },
      });
      const brk = await tx.breakSession.create({
        data: {
          userId,
          workSessionId: activeWork.id,
          dateKey,
          startTime: now,
          reason,
          isActive: true,
        },
      });
      return brk;
    });

    await recalcAttendance(userId, dateKey);
    await logActivity({ userId, action: "BREAK_START", entityType: "BreakSession", entityId: result.id });
    return ok(res, serializeBigInt({ break: result, ...(await todayPayload(userId, dateKey)) }));
  })
);

router.post(
  "/resume",
  asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const dateKey = colomboDateKey();
    const now = nowUtc();

    const result = await prisma.$transaction(async (tx) => {
      const activeBreak = await tx.breakSession.findFirst({ where: { userId, isActive: true } });
      if (!activeBreak) throw Object.assign(new Error("There is no active break to resume from."), { status: 409 });
      const activeWork = await tx.workSession.findFirst({ where: { userId, isActive: true } });
      if (activeWork) throw Object.assign(new Error("A work session is already active."), { status: 409 });

      await tx.breakSession.update({
        where: { id: activeBreak.id },
        data: { endTime: now, isActive: false },
      });
      const session = await tx.workSession.create({
        data: { userId, dateKey, startTime: now, isActive: true },
      });
      return session;
    });

    await recalcAttendance(userId, dateKey);
    await logActivity({ userId, action: "WORK_RESUME", entityType: "WorkSession", entityId: result.id });
    return ok(res, serializeBigInt({ session: result, ...(await todayPayload(userId, dateKey)) }));
  })
);

router.post(
  "/end",
  asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const dateKey = colomboDateKey();
    const now = nowUtc();

    const result = await prisma.$transaction(async (tx) => {
      const activeWork = await tx.workSession.findFirst({ where: { userId, isActive: true } });
      const activeBreak = await tx.breakSession.findFirst({ where: { userId, isActive: true } });
      if (!activeWork && !activeBreak) {
        throw Object.assign(new Error("There is no active workday to end."), { status: 409 });
      }
      if (activeBreak) {
        await tx.breakSession.update({
          where: { id: activeBreak.id },
          data: { endTime: now, isActive: false },
        });
      }
      if (activeWork) {
        await tx.workSession.update({
          where: { id: activeWork.id },
          data: { endTime: now, isActive: false },
        });
      }
      return true;
    });

    const attendance = await recalcAttendance(userId, dateKey);
    await prisma.dailyAttendance.update({
      where: { id: attendance.id },
      data: { lastEndTime: now, status: "FINISHED" },
    });
    await logActivity({ userId, action: "WORKDAY_END", entityType: "DailyAttendance", entityId: attendance.id });
    return ok(res, serializeBigInt({ ended: result, ...(await todayPayload(userId, dateKey)) }));
  })
);

export default router;
