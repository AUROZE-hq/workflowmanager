import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { asyncHandler, ok } from "../lib/response.js";
import { requireAuth } from "../middleware/auth.js";
import { colomboDateKey, serializeBigInt } from "../lib/time.js";
import { recalcAttendance, todayPayload } from "../services/attendance.js";

const router = Router();
router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const today = colomboDateKey();
    if (req.user.role === "ADMIN") {
      const employees = await prisma.user.findMany({
        where: { role: "EMPLOYEE", status: "ACTIVE" },
        select: { id: true, fullName: true, jobTitle: true },
        orderBy: { fullName: "asc" },
      });
      const live = [];
      for (const emp of employees) {
        await recalcAttendance(emp.id, today);
        const payload = await todayPayload(emp.id, today);
        live.push({ employee: emp, status: payload.status, totals: payload.totals, startTime: payload.sessions[0]?.startTime || null });
      }
      const [taskCounts, overtimePending, socialCounts, recent, upcoming] = await Promise.all([
        prisma.taskAssignment.groupBy({ by: ["status"], _count: true }),
        prisma.overtimeRequest.count({ where: { status: "PENDING" } }),
        prisma.socialMediaTask.groupBy({ by: ["status"], _count: true }),
        prisma.activityLog.findMany({
          take: 20,
          orderBy: { createdAt: "desc" },
          include: { user: { select: { fullName: true } } },
        }),
        prisma.taskAssignment.findMany({
          where: { status: { in: ["ASSIGNED", "ONGOING", "REVISION_REQUIRED"] }, deadline: { not: null } },
          include: { task: true, assignedTo: { select: { fullName: true } } },
          orderBy: { deadline: "asc" },
          take: 8,
        }),
      ]);
      const statusMap = Object.fromEntries(live.map((r) => [r.status, (statusMapVal(live, r.status))]));
      function statusMapVal(rows, status) {
        return rows.filter((r) => r.status === status).length;
      }
      const totalWorkToday = live.reduce((sum, r) => sum + Number(r.totals.workMs || 0), 0);
      return ok(
        res,
        serializeBigInt({
          role: "ADMIN",
          dateKey: today,
          cards: {
            totalEmployees: employees.length,
            currentlyWorking: statusMapVal(live, "WORKING") + statusMapVal(live, "OVERTIME"),
            onBreak: statusMapVal(live, "ON_BREAK"),
            notStarted: statusMapVal(live, "NOT_STARTED"),
            finished: statusMapVal(live, "FINISHED"),
            totalTasks: taskCounts.reduce((s, t) => s + t._count, 0),
            ongoingTasks: taskCounts.find((t) => t.status === "ONGOING")?._count || 0,
            pendingReviews: taskCounts.find((t) => t.status === "PENDING_REVIEW")?._count || 0,
            totalWorkingHoursTodayMs: totalWorkToday,
            pendingOvertime: overtimePending,
          },
          live,
          taskCounts,
          socialCounts,
          recent,
          upcoming,
        })
      );
    }

    const payload = await todayPayload(req.user.id, today);
    const assignments = await prisma.taskAssignment.findMany({
      where: { assignedToId: req.user.id },
      include: { task: true },
      orderBy: { createdAt: "desc" },
    });
    const social = await prisma.socialMediaTask.findMany({
      where: { OR: [{ creatorId: req.user.id }, { publisherId: req.user.id }] },
      orderBy: { updatedAt: "desc" },
      take: 10,
    });
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user.id, read: false },
      orderBy: { createdAt: "desc" },
      take: 8,
    });
    return ok(
      res,
      serializeBigInt({
        role: "EMPLOYEE",
        dateKey: today,
        work: payload,
        assignments,
        social,
        notifications,
        upcoming: assignments
          .filter((a) => a.deadline && ["ASSIGNED", "ONGOING", "REVISION_REQUIRED"].includes(a.status))
          .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
          .slice(0, 6),
      })
    );
  })
);

export default router;
