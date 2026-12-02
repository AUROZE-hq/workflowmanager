import { Router } from "express";
import ExcelJS from "exceljs";
import { prisma } from "../lib/prisma.js";
import { asyncHandler, ok } from "../lib/response.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { hoursFromMs, periodRange, serializeBigInt } from "../lib/time.js";
import { getSettings } from "../services/attendance.js";

const router = Router();
router.use(requireAuth, requireAdmin);

async function performanceRows(from, to) {
  const employees = await prisma.user.findMany({
    where: { role: "EMPLOYEE" },
    select: { id: true, fullName: true, jobTitle: true },
    orderBy: { fullName: "asc" },
  });
  const settings = await getSettings();
  const standardMs = Number(settings.standardDailyHours) * 3600000;
  const rows = [];
  for (const emp of employees) {
    const attendance = await prisma.dailyAttendance.findMany({
      where: { userId: emp.id, dateKey: { gte: from, lte: to } },
    });
    const workMs = attendance.reduce((s, r) => s + Number(r.totalWorkMs), 0);
    const breakMs = attendance.reduce((s, r) => s + Number(r.totalBreakMs), 0);
    const ot = await prisma.overtimeRequest.aggregate({
      where: { userId: emp.id, status: "APPROVED", dateKey: { gte: from, lte: to } },
      _sum: { durationMs: true },
    });
    const assignments = await prisma.taskAssignment.findMany({
      where: { assignedToId: emp.id, assignmentDate: { gte: from, lte: to } },
    });
    const completed = assignments.filter((a) => ["APPROVED", "COMPLETED", "PENDING_REVIEW"].includes(a.status)).length;
    const social = await prisma.socialMediaTask.findMany({
      where: {
        OR: [{ creatorId: emp.id }, { publisherId: emp.id }],
        createdAt: { gte: new Date(`${from}T00:00:00.000Z`) },
      },
    });
    rows.push({
      employee: emp,
      workHours: hoursFromMs(workMs),
      breakHours: hoursFromMs(breakMs),
      approvedOvertimeHours: hoursFromMs(Number(ot._sum.durationMs || 0)),
      potentialOvertimeHours: hoursFromMs(attendance.reduce((s, r) => s + Math.max(0, Number(r.totalWorkMs) - standardMs), 0)),
      completedTasks: completed,
      pendingTasks: assignments.filter((a) => ["ASSIGNED", "ONGOING", "REVISION_REQUIRED"].includes(a.status)).length,
      totalTasks: assignments.length,
      completionPct: assignments.length ? Math.round((completed / assignments.length) * 100) : 0,
      postsCreated: social.filter((s) => s.creatorId === emp.id).length,
      postsPublished: social.filter((s) => s.publisherId === emp.id && ["PUBLISHED", "ADMIN_VERIFIED"].includes(s.status)).length,
    });
  }
  return rows;
}

router.get(
  "/performance",
  asyncHandler(async (req, res) => {
    const { from, to } = periodRange(req.query.period || "month", req.query.from, req.query.to);
    const rows = await performanceRows(from, to);
    return ok(res, { from, to, rows });
  })
);

router.get(
  "/social",
  asyncHandler(async (req, res) => {
    const tasks = await prisma.socialMediaTask.findMany();
    const counts = tasks.reduce((acc, t) => {
      acc[t.status] = (acc[t.status] || 0) + 1;
      return acc;
    }, {});
    return ok(res, { counts, total: tasks.length });
  })
);

router.get(
  "/daily-hours/export",
  asyncHandler(async (req, res) => {
    const { from, to } = periodRange(req.query.period || "today", req.query.from, req.query.to);
    const settings = await getSettings();
    const standardMs = Number(settings.standardDailyHours) * 3600000;
    const where = { dateKey: { gte: from, lte: to } };
    if (req.query.userId) where.userId = req.query.userId;
    const records = await prisma.dailyAttendance.findMany({
      where,
      include: { user: true },
      orderBy: [{ dateKey: "asc" }, { user: { fullName: "asc" } }],
    });
    const format = req.query.format || "xlsx";
    const rows = records.map((r) => ({
      Employee: r.user.fullName,
      Date: r.dateKey,
      "First Start": r.firstStartTime ? r.firstStartTime.toISOString() : "",
      "Last End": r.lastEndTime ? r.lastEndTime.toISOString() : "",
      Sessions: r.workSessionCount,
      Breaks: r.breakCount,
      "Working Hours": hoursFromMs(r.totalWorkMs),
      "Break Hours": hoursFromMs(r.totalBreakMs),
      "Overtime Hours": hoursFromMs(Math.max(0, Number(r.totalWorkMs) - standardMs)),
      Status: r.status,
      Verified: r.adminVerified ? "Yes" : "No",
    }));

    if (format === "csv") {
      const headers = Object.keys(rows[0] || { Employee: "", Date: "" });
      const csv = [headers.join(","), ...rows.map((row) => headers.map((h) => `"${String(row[h] ?? "").replace(/"/g, '""')}"`).join(","))].join("\n");
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="daily-working-hours.csv"`);
      return res.send(csv);
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Daily Working Hours");
    if (!rows.length) {
      sheet.addRow(["No records"]);
    } else {
      sheet.columns = Object.keys(rows[0]).map((key) => ({ header: key, key, width: 22 }));
      rows.forEach((row) => sheet.addRow(row));
    }
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="daily-working-hours.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  })
);

router.get(
  "/activity",
  asyncHandler(async (req, res) => {
    const logs = await prisma.activityLog.findMany({
      take: 80,
      orderBy: { createdAt: "desc" },
      include: { user: { select: { fullName: true } } },
    });
    return ok(res, serializeBigInt({ logs }));
  })
);

export default router;
