import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncHandler, fail, ok } from "../lib/response.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { hoursFromMs, serializeBigInt } from "../lib/time.js";
import { notify, notifyAdmins } from "../services/notifications.js";
import { logActivity } from "../services/activity.js";

const router = Router();
router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const where = {};
    if (req.user.role !== "ADMIN") where.userId = req.user.id;
    else if (req.query.userId) where.userId = req.query.userId;
    if (req.query.status) where.status = req.query.status;
    if (req.query.from && req.query.to) where.dateKey = { gte: req.query.from, lte: req.query.to };
    const requests = await prisma.overtimeRequest.findMany({
      where,
      include: {
        user: { select: { id: true, fullName: true } },
        taskAssignment: { include: { task: true } },
        reviewedBy: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return ok(res, serializeBigInt({ requests }));
  })
);

router.get(
  "/summary",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const month = req.query.month;
    const where = { status: "APPROVED" };
    if (month) where.dateKey = { startsWith: month };
    const approved = await prisma.overtimeRequest.findMany({ where, include: { user: true } });
    const byEmployee = {};
    for (const row of approved) {
      byEmployee[row.userId] = byEmployee[row.userId] || {
        user: { id: row.user.id, fullName: row.user.fullName },
        totalMs: 0,
      };
      byEmployee[row.userId].totalMs += Number(row.durationMs);
    }
    const rows = Object.values(byEmployee).map((r) => ({
      ...r,
      hours: hoursFromMs(r.totalMs),
    }));
    return ok(res, { rows });
  })
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const schema = z.object({
      dateKey: z.string().min(8),
      startTime: z.string().datetime({ offset: true }),
      endTime: z.string().datetime({ offset: true }),
      reason: z.string().min(3),
      workDescription: z.string().min(3),
      taskAssignmentId: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Please complete overtime date, times, reason and work details.");
    const start = new Date(parsed.data.startTime);
    const end = new Date(parsed.data.endTime);
    if (end <= start) return fail(res, "Overtime end time must be after the start time.");
    const durationMs = end.getTime() - start.getTime();
    const request = await prisma.overtimeRequest.create({
      data: {
        userId: req.user.id,
        dateKey: parsed.data.dateKey,
        startTime: start,
        endTime: end,
        durationMs,
        reason: parsed.data.reason,
        workDescription: parsed.data.workDescription,
        taskAssignmentId: parsed.data.taskAssignmentId || null,
      },
    });
    await notifyAdmins({
      title: "Employee submitted overtime",
      body: `${req.user.fullName} submitted overtime for ${parsed.data.dateKey}.`,
      type: "OVERTIME_SUBMITTED",
      uniqueKey: `ot-submit:${request.id}`,
      entityType: "OvertimeRequest",
      entityId: request.id,
      priority: "MEDIUM",
    });
    await logActivity({
      userId: req.user.id,
      action: "OVERTIME_SUBMITTED",
      entityType: "OvertimeRequest",
      entityId: request.id,
    });
    return ok(res, serializeBigInt({ request }), 201);
  })
);

router.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const current = await prisma.overtimeRequest.findUnique({ where: { id: req.params.id } });
    if (!current) return fail(res, "Request not found.", 404);
    if (req.user.role !== "ADMIN" && current.userId !== req.user.id) return fail(res, "Access denied.", 403);
    if (req.user.role !== "ADMIN" && current.status !== "PENDING" && current.status !== "MORE_INFO") {
      return fail(res, "Only pending overtime can be edited.");
    }
    const schema = z.object({
      dateKey: z.string().min(8).optional(),
      startTime: z.string().datetime({ offset: true }).optional(),
      endTime: z.string().datetime({ offset: true }).optional(),
      reason: z.string().min(3).optional(),
      workDescription: z.string().min(3).optional(),
      taskAssignmentId: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Invalid overtime details.");
    const start = parsed.data.startTime ? new Date(parsed.data.startTime) : current.startTime;
    const end = parsed.data.endTime ? new Date(parsed.data.endTime) : current.endTime;
    if (end <= start) return fail(res, "Overtime end time must be after the start time.");
    const request = await prisma.overtimeRequest.update({
      where: { id: current.id },
      data: {
        ...(parsed.data.dateKey ? { dateKey: parsed.data.dateKey } : {}),
        ...(parsed.data.reason ? { reason: parsed.data.reason } : {}),
        ...(parsed.data.workDescription ? { workDescription: parsed.data.workDescription } : {}),
        ...(parsed.data.taskAssignmentId !== undefined ? { taskAssignmentId: parsed.data.taskAssignmentId } : {}),
        startTime: start,
        endTime: end,
        durationMs: end.getTime() - start.getTime(),
        status: req.user.role === "ADMIN" ? current.status : "PENDING",
      },
    });
    return ok(res, serializeBigInt({ request }));
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const current = await prisma.overtimeRequest.findUnique({ where: { id: req.params.id } });
    if (!current) return fail(res, "Request not found.", 404);
    if (req.user.role !== "ADMIN" && current.userId !== req.user.id) return fail(res, "Access denied.", 403);
    if (req.user.role !== "ADMIN" && current.status !== "PENDING") {
      return fail(res, "Only pending overtime can be deleted.");
    }
    await prisma.overtimeRequest.delete({ where: { id: current.id } });
    return ok(res, { message: "Overtime request deleted." });
  })
);

router.post(
  "/:id/review",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(["APPROVED", "REJECTED", "MORE_INFO"]),
      adminComments: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Choose approve, reject, or request more information.");
    const current = await prisma.overtimeRequest.findUnique({ where: { id: req.params.id } });
    if (!current) return fail(res, "Request not found.", 404);
    const request = await prisma.overtimeRequest.update({
      where: { id: req.params.id },
      data: {
        status: parsed.data.status,
        adminComments: parsed.data.adminComments || null,
        reviewedById: req.user.id,
        reviewedAt: new Date(),
      },
    });
    const labels = { APPROVED: "approved", REJECTED: "rejected", MORE_INFO: "needs more information" };
    await notify({
      userId: current.userId,
      title: `Overtime ${labels[parsed.data.status]}`,
      body: parsed.data.adminComments || `Your overtime request was ${labels[parsed.data.status]}.`,
      type: "OVERTIME_REVIEW",
      uniqueKey: `ot-review:${request.id}:${parsed.data.status}`,
      entityType: "OvertimeRequest",
      entityId: request.id,
      priority: parsed.data.status === "REJECTED" ? "URGENT" : "MEDIUM",
    });
    await logActivity({
      userId: req.user.id,
      action: "OVERTIME_REVIEW",
      entityType: "OvertimeRequest",
      entityId: request.id,
      metadata: { status: parsed.data.status },
    });
    return ok(res, serializeBigInt({ request }));
  })
);

export default router;
