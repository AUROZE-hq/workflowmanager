import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncHandler, fail, ok } from "../lib/response.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { notify, notifyAdmins } from "../services/notifications.js";
import { logActivity } from "../services/activity.js";
import { mapNotifyPriority, taskAssignedCopy } from "../lib/notifyPriority.js";

const router = Router();
router.use(requireAuth);

const taskSchema = z.object({
  title: z.string().min(2),
  description: z.string().optional(),
  category: z.string().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  estimatedMinutes: z.number().int().positive().optional(),
  attachments: z.any().optional(),
});

const assignmentInclude = {
  task: true,
  assignedTo: { select: { id: true, fullName: true, phone: true } },
  assignedBy: { select: { id: true, fullName: true } },
  history: { include: { user: { select: { fullName: true } } }, orderBy: { createdAt: "asc" } },
};

router.get(
  "/library",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const tasks = await prisma.task.findMany({
      where: { archived: false },
      orderBy: { createdAt: "desc" },
    });
    return ok(res, { tasks });
  })
);

router.post(
  "/library",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const parsed = taskSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Task title is required.");
    const task = await prisma.task.create({
      data: { ...parsed.data, createdById: req.user.id },
    });
    await logActivity({ userId: req.user.id, action: "TASK_CREATED", entityType: "Task", entityId: task.id });
    return ok(res, { task }, 201);
  })
);

router.patch(
  "/library/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const parsed = taskSchema.partial().safeParse(req.body);
    if (!parsed.success) return fail(res, "Invalid task details.");
    const task = await prisma.task.update({ where: { id: req.params.id }, data: parsed.data });
    return ok(res, { task });
  })
);

router.get(
  "/assignments",
  asyncHandler(async (req, res) => {
    const where = {};
    if (req.user.role !== "ADMIN") where.assignedToId = req.user.id;
    else if (req.query.userId) where.assignedToId = req.query.userId;
    if (req.query.status) where.status = req.query.status;
    if (req.query.date) where.assignmentDate = req.query.date;
    if (req.query.priority) where.priority = req.query.priority;
    if (req.query.q) {
      where.OR = [
        { task: { title: { contains: String(req.query.q), mode: "insensitive" } } },
        { task: { description: { contains: String(req.query.q), mode: "insensitive" } } },
        { instructions: { contains: String(req.query.q), mode: "insensitive" } },
      ];
    }
    if (req.query.overdue === "true") {
      where.deadline = { lt: new Date() };
      where.status = { notIn: ["APPROVED"] };
    }
    const assignments = await prisma.taskAssignment.findMany({
      where,
      include: {
        task: true,
        assignedTo: {
          select: req.user.role === "ADMIN"
            ? { id: true, fullName: true, phone: true }
            : { id: true, fullName: true },
        },
        assignedBy: { select: { id: true, fullName: true } },
        history: { include: { user: { select: { fullName: true } } }, orderBy: { createdAt: "asc" } },
      },
      orderBy: [{ deadline: "asc" }, { createdAt: "desc" }],
    });
    return ok(res, { assignments });
  })
);

router.get(
  "/assignments/:id",
  asyncHandler(async (req, res) => {
    const assignment = await prisma.taskAssignment.findUnique({
      where: { id: req.params.id },
      include: {
        task: true,
        assignedTo: { select: { id: true, fullName: true } },
        assignedBy: { select: { id: true, fullName: true } },
        history: { include: { user: { select: { fullName: true } } }, orderBy: { createdAt: "asc" } },
      },
    });
    if (!assignment) return fail(res, "This task is no longer available.", 404);
    if (req.user.role !== "ADMIN" && assignment.assignedToId !== req.user.id) {
      return fail(res, "You can only open tasks assigned to you.", 403);
    }
    return ok(res, { assignment });
  })
);

router.patch(
  "/assignments/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      title: z.string().min(2).optional(),
      description: z.string().optional(),
      instructions: z.string().optional(),
      assignmentDate: z.string().min(8).optional(),
      deadline: z.string().datetime({ offset: true }).nullable().optional(),
      priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
      assignedToId: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Invalid task details.");
    const current = await prisma.taskAssignment.findUnique({
      where: { id: req.params.id },
      include: { task: true },
    });
    if (!current) return fail(res, "Assignment not found.", 404);
    if (parsed.data.assignedToId) {
      const employee = await prisma.user.findUnique({
        where: { id: parsed.data.assignedToId },
        select: { id: true, fullName: true, status: true, role: true },
      });
      if (!employee || employee.status !== "ACTIVE") return fail(res, "Select an active employee.");
    }
    const assignment = await prisma.$transaction(async (tx) => {
      if (parsed.data.title || parsed.data.description !== undefined) {
        await tx.task.update({
          where: { id: current.taskId },
          data: {
            ...(parsed.data.title ? { title: parsed.data.title } : {}),
            ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
          },
        });
      }
      const updated = await tx.taskAssignment.update({
        where: { id: current.id },
        data: {
          ...(parsed.data.instructions !== undefined ? { instructions: parsed.data.instructions } : {}),
          ...(parsed.data.assignmentDate ? { assignmentDate: parsed.data.assignmentDate } : {}),
          ...(parsed.data.deadline !== undefined
            ? { deadline: parsed.data.deadline ? new Date(parsed.data.deadline) : null }
            : {}),
          ...(parsed.data.priority ? { priority: parsed.data.priority } : {}),
          ...(parsed.data.assignedToId ? { assignedToId: parsed.data.assignedToId } : {}),
        },
      });
      if (parsed.data.assignedToId && parsed.data.assignedToId !== current.assignedToId) {
        await tx.taskStatusHistory.create({
          data: {
            assignmentId: current.id,
            userId: req.user.id,
            fromStatus: current.status,
            toStatus: current.status,
            message: "Reassigned to another employee",
          },
        });
      }
      return tx.taskAssignment.findUnique({
        where: { id: updated.id },
        include: assignmentInclude,
      });
    });
    if (parsed.data.assignedToId && parsed.data.assignedToId !== current.assignedToId) {
      const copy = taskAssignedCopy({
        priority: assignment.priority,
        title: assignment.task.title,
        description: assignment.instructions || assignment.task.description,
      });
      await notify({
        userId: assignment.assignedToId,
        title: copy.title,
        body: copy.body,
        type: "TASK_ASSIGNED",
        uniqueKey: `task-reassigned:${assignment.id}:${assignment.assignedToId}`,
        entityType: "TaskAssignment",
        entityId: assignment.id,
        taskId: assignment.taskId,
        priority: copy.priority,
      });
    }
    await logActivity({
      userId: req.user.id,
      action: "TASK_UPDATED",
      entityType: "TaskAssignment",
      entityId: assignment.id,
    });
    return ok(res, { assignment });
  })
);

router.delete(
  "/assignments/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const current = await prisma.taskAssignment.findUnique({ where: { id: req.params.id } });
    if (!current) return fail(res, "Assignment not found.", 404);
    await prisma.$transaction(async (tx) => {
      await tx.overtimeRequest.updateMany({
        where: { taskAssignmentId: current.id },
        data: { taskAssignmentId: null },
      });
      await tx.taskAssignment.delete({ where: { id: current.id } });
    });
    await logActivity({
      userId: req.user.id,
      action: "TASK_DELETED",
      entityType: "TaskAssignment",
      entityId: current.id,
    });
    return ok(res, { message: "Task deleted." });
  })
);

router.post(
  "/assignments",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      taskId: z.string().optional(),
      newTask: taskSchema.optional(),
      employeeIds: z.array(z.string()).min(1),
      assignmentDate: z.string().min(8),
      deadline: z.string().datetime({ offset: true }).optional(),
      instructions: z.string().optional(),
      priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Select at least one employee and a task.");
    let taskId = parsed.data.taskId;
    if (!taskId && parsed.data.newTask) {
      const created = await prisma.task.create({
        data: { ...parsed.data.newTask, createdById: req.user.id },
      });
      taskId = created.id;
    }
    if (!taskId) return fail(res, "A task is required.");
    const created = [];
    for (const employeeId of parsed.data.employeeIds) {
      const assignment = await prisma.$transaction(async (tx) => {
        const item = await tx.taskAssignment.create({
          data: {
            taskId,
            assignedToId: employeeId,
            assignedById: req.user.id,
            assignmentDate: parsed.data.assignmentDate,
            deadline: parsed.data.deadline ? new Date(parsed.data.deadline) : null,
            instructions: parsed.data.instructions,
            priority: parsed.data.priority || "MEDIUM",
          },
          include: {
            task: true,
            assignedTo: { select: { id: true, fullName: true, phone: true } },
          },
        });
        await tx.taskStatusHistory.create({
          data: {
            assignmentId: item.id,
            userId: req.user.id,
            fromStatus: null,
            toStatus: "ASSIGNED",
            message: "Task assigned",
          },
        });
        return item;
      });
      created.push(assignment);
      if (employeeId !== req.user.id) {
        const copy = taskAssignedCopy({
          priority: assignment.priority,
          title: assignment.task.title,
          description: assignment.instructions || assignment.task.description,
        });
        await notify({
          userId: employeeId,
          title: copy.title,
          body: copy.body,
          type: "TASK_ASSIGNED",
          uniqueKey: `task-assigned:${assignment.id}`,
          entityType: "TaskAssignment",
          entityId: assignment.id,
          taskId: assignment.taskId,
          priority: copy.priority,
        });
      }
    }
    await logActivity({
      userId: req.user.id,
      action: "TASK_ASSIGNED",
      entityType: "Task",
      entityId: taskId,
      metadata: { count: created.length },
    });
    return ok(res, { assignments: created }, 201);
  })
);

const employeeTransitions = {
  ASSIGNED: ["ONGOING"],
  ONGOING: ["COMPLETED", "PENDING_REVIEW"],
  REVISION_REQUIRED: ["ONGOING", "COMPLETED", "PENDING_REVIEW"],
  COMPLETED: ["PENDING_REVIEW"],
};

const adminTransitions = {
  COMPLETED: ["PENDING_REVIEW", "APPROVED", "REVISION_REQUIRED"],
  PENDING_REVIEW: ["APPROVED", "REVISION_REQUIRED"],
  REVISION_REQUIRED: ["APPROVED", "ONGOING"],
  ONGOING: ["APPROVED", "REVISION_REQUIRED", "PENDING_REVIEW"],
  ASSIGNED: ["ONGOING"],
};

router.post(
  "/assignments/:id/status",
  asyncHandler(async (req, res) => {
    const toStatus = req.body.status;
    const message = req.body.message || null;
    const attachments = req.body.attachments;
    const assignment = await prisma.taskAssignment.findUnique({
      where: { id: req.params.id },
      include: { task: true, assignedTo: true },
    });
    if (!assignment) return fail(res, "Assignment not found.", 404);
    if (req.user.role !== "ADMIN" && assignment.assignedToId !== req.user.id) {
      return fail(res, "Access denied.", 403);
    }
    const allowed =
      req.user.role === "ADMIN"
        ? adminTransitions[assignment.status] || []
        : employeeTransitions[assignment.status] || [];
    const requested = toStatus === "COMPLETED" ? "PENDING_REVIEW" : toStatus;
    if (req.user.role !== "ADMIN" && requested === "APPROVED") {
      return fail(res, "Only admin can approve tasks.", 403);
    }
    const allowedHit = allowed.includes(toStatus) || allowed.includes(requested);
    if (!allowedHit) return fail(res, "That status change is not allowed.");
    const next = requested;
    if (next === "REVISION_REQUIRED" && !String(message || "").trim()) {
      return fail(res, "Please explain what needs to be revised.");
    }

    const stamp = {};
    if (next === "ONGOING" && !assignment.startedAt) stamp.startedAt = new Date();
    if (next === "PENDING_REVIEW") stamp.submittedAt = new Date();
    if (next === "APPROVED") stamp.approvedAt = new Date();

    const updated = await prisma.$transaction(async (tx) => {
      await tx.taskAssignment.update({
        where: { id: assignment.id },
        data: {
          status: next,
          completionNote: message || assignment.completionNote,
          attachments: attachments || assignment.attachments,
          ...stamp,
        },
      });
      await tx.taskStatusHistory.create({
        data: {
          assignmentId: assignment.id,
          userId: req.user.id,
          fromStatus: assignment.status,
          toStatus: next,
          message,
        },
      });
      return tx.taskAssignment.findUnique({
        where: { id: assignment.id },
        include: assignmentInclude,
      });
    });

    const nPriority = mapNotifyPriority(assignment.priority);
    if (next === "PENDING_REVIEW") {
      await notifyAdmins({
        title: "Employee completed a task",
        body: `${assignment.assignedTo.fullName} completed ${assignment.task.title}. Please review it.`,
        type: "TASK_SUBMITTED",
        uniqueKey: `task-submit:${assignment.id}:${Date.now()}`,
        entityType: "TaskAssignment",
        entityId: assignment.id,
        taskId: assignment.taskId,
        priority: nPriority,
        excludeUserId: req.user.id,
      });
    }
    if (next === "REVISION_REQUIRED") {
      await notify({
        userId: assignment.assignedToId,
        title: "Revision requested",
        body: `${assignment.task.title}: ${message || "Please revise this task."}`,
        type: "TASK_REVISION",
        uniqueKey: `task-revision:${assignment.id}:${Date.now()}`,
        entityType: "TaskAssignment",
        entityId: assignment.id,
        taskId: assignment.taskId,
        priority: "URGENT",
      });
    }
    if (next === "APPROVED") {
      await notify({
        userId: assignment.assignedToId,
        title: "Task approved",
        body: `${assignment.task.title} was approved.`,
        type: "TASK_APPROVED",
        uniqueKey: `task-approved:${assignment.id}`,
        entityType: "TaskAssignment",
        entityId: assignment.id,
        taskId: assignment.taskId,
        priority: "NORMAL",
      });
    }
    return ok(res, { assignment: updated });
  })
);

router.post(
  "/assignments/:id/comment",
  asyncHandler(async (req, res) => {
    const message = String(req.body.message || "").trim();
    if (!message) return fail(res, "Please enter a comment.");
    const assignment = await prisma.taskAssignment.findUnique({ where: { id: req.params.id } });
    if (!assignment) return fail(res, "Assignment not found.", 404);
    if (req.user.role !== "ADMIN" && assignment.assignedToId !== req.user.id) {
      return fail(res, "Access denied.", 403);
    }
    await prisma.taskStatusHistory.create({
      data: {
        assignmentId: assignment.id,
        userId: req.user.id,
        fromStatus: assignment.status,
        toStatus: assignment.status,
        message,
      },
    });
    const updated = await prisma.taskAssignment.findUnique({
      where: { id: assignment.id },
      include: assignmentInclude,
    });
    return ok(res, { assignment: updated });
  })
);

export default router;
