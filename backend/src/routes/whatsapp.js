import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncHandler, fail, ok } from "../lib/response.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { formatPhoneDisplay, normalizePhone, PhoneError, whatsappUrl } from "../lib/phone.js";
import { buildTaskWhatsAppMessage } from "../lib/whatsappMessage.js";
import { isWhatsAppConfigured, sendWhatsAppText, whatsappProvider } from "../lib/whatsappSender.js";
import { logActivity } from "../services/activity.js";

const router = Router();
router.use(requireAuth, requireAdmin);

function assigneeSelect() {
  return { id: true, fullName: true, phone: true };
}

async function buildAssignmentMessage(assignment) {
  let digits;
  try {
    digits = normalizePhone(assignment.assignedTo.phone);
  } catch (err) {
    if (err instanceof PhoneError) {
      const error = new Error(err.message);
      error.status = 400;
      throw error;
    }
    throw err;
  }
  if (!digits) {
    const error = new Error("This employee has no WhatsApp number. Add it on the Users page when creating or editing the account.");
    error.status = 422;
    throw error;
  }
  const message = buildTaskWhatsAppMessage({
    employeeName: assignment.assignedTo.fullName,
    title: assignment.task.title,
    description: assignment.instructions || assignment.task.description,
    priority: assignment.priority,
    assignedDate: assignment.assignmentDate,
    deadline: assignment.deadline,
  });
  return { digits, message };
}

router.get(
  "/status",
  asyncHandler(async (_req, res) => {
    return ok(res, { configured: isWhatsAppConfigured(), provider: whatsappProvider() });
  })
);

router.post(
  "/prepare",
  asyncHandler(async (req, res) => {
    const parsed = z.object({ assignmentId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return fail(res, "Assignment is required.");
    const assignment = await prisma.taskAssignment.findUnique({
      where: { id: parsed.data.assignmentId },
      include: { task: true, assignedTo: { select: assigneeSelect() } },
    });
    if (!assignment) return fail(res, "Assignment not found.", 404);
    const { digits, message } = await buildAssignmentMessage(assignment);
    const record = await prisma.whatsAppNotification.create({
      data: {
        assignmentId: assignment.id,
        employeeId: assignment.assignedToId,
        initiatedById: req.user.id,
        phoneUsed: digits,
        messagePreview: message,
        method: "CLICK_TO_CHAT",
        status: "PREPARED",
      },
    });
    await logActivity({
      userId: req.user.id,
      action: "WHATSAPP_PREPARED",
      entityType: "TaskAssignment",
      entityId: assignment.id,
      metadata: { notificationId: record.id, employeeId: assignment.assignedToId },
    });
    return ok(res, {
      notification: record,
      employee: {
        id: assignment.assignedTo.id,
        fullName: assignment.assignedTo.fullName,
        phoneDisplay: formatPhoneDisplay(digits),
      },
      taskTitle: assignment.task.title,
      message,
      url: whatsappUrl(digits, message),
      apiConfigured: isWhatsAppConfigured(),
    });
  })
);

router.post(
  "/:id/opened",
  asyncHandler(async (req, res) => {
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const current = await prisma.whatsAppNotification.findUnique({ where: { id: req.params.id } });
    if (!current) return fail(res, "Notification record not found.", 404);
    const nextMessage = message || current.messagePreview;
    const record = await prisma.whatsAppNotification.update({
      where: { id: current.id },
      data: {
        messagePreview: nextMessage,
        status: current.status === "SENT" || current.status === "CONFIRMED" ? current.status : "OPENED",
      },
    });
    return ok(res, {
      notification: record,
      url: whatsappUrl(record.phoneUsed, nextMessage),
    });
  })
);

router.post(
  "/send",
  asyncHandler(async (req, res) => {
    const parsed = z.object({ assignmentId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return fail(res, "Assignment is required.");
    const assignment = await prisma.taskAssignment.findUnique({
      where: { id: parsed.data.assignmentId },
      include: { task: true, assignedTo: { select: assigneeSelect() } },
    });
    if (!assignment) return fail(res, "Assignment not found.", 404);

    const { digits, message } = await buildAssignmentMessage(assignment);
    const record = await prisma.whatsAppNotification.create({
      data: {
        assignmentId: assignment.id,
        employeeId: assignment.assignedToId,
        initiatedById: req.user.id,
        phoneUsed: digits,
        messagePreview: message,
        method: whatsappProvider() || "CLOUD_API",
        status: "PREPARED",
      },
    });

    try {
      const result = await sendWhatsAppText(digits, message);
      const updated = await prisma.whatsAppNotification.update({
        where: { id: record.id },
        data: { status: "SENT", method: result.provider },
      });
      await logActivity({
        userId: req.user.id,
        action: "WHATSAPP_SENT",
        entityType: "TaskAssignment",
        entityId: assignment.id,
        metadata: { notificationId: record.id, employeeId: assignment.assignedToId, provider: result.provider },
      });
      return ok(res, {
        notification: updated,
        employee: {
          id: assignment.assignedTo.id,
          fullName: assignment.assignedTo.fullName,
          phoneDisplay: formatPhoneDisplay(digits),
        },
        message: `WhatsApp message sent to ${assignment.assignedTo.fullName}.`,
      });
    } catch (err) {
      await prisma.whatsAppNotification.update({
        where: { id: record.id },
        data: { status: "FAILED" },
      });
      return fail(res, err.message || "Could not send WhatsApp message.", err.status || 502);
    }
  })
);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const where = {};
    if (req.query.assignmentId) where.assignmentId = req.query.assignmentId;
    const records = await prisma.whatsAppNotification.findMany({
      where,
      include: {
        employee: { select: { id: true, fullName: true } },
        initiatedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return ok(res, { records });
  })
);

export default router;
