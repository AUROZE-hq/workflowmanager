import { prisma } from "../lib/prisma.js";
import { DateTime } from "luxon";
import { ZONE, colomboDateKey } from "../lib/time.js";
import { emitNotification } from "../realtime.js";
import { mapNotifyPriority } from "../lib/notifyPriority.js";

export async function notify({
  userId,
  title,
  body,
  type,
  uniqueKey,
  entityType,
  entityId,
  scheduledFor,
  priority,
  taskId,
}) {
  if (uniqueKey) {
    const existing = await prisma.notification.findUnique({ where: { uniqueKey } });
    if (existing) return existing;
  }
  const created = await prisma.notification.create({
    data: {
      userId,
      title,
      body,
      type,
      uniqueKey,
      entityType,
      entityId,
      scheduledFor,
      priority: priority || "NORMAL",
      taskId: taskId || null,
    },
  });
  emitNotification(created);
  return created;
}

export async function notifyAdmins(payload) {
  const admins = await prisma.user.findMany({
    where: { role: "ADMIN", status: "ACTIVE" },
    select: { id: true },
  });
  const results = [];
  for (const admin of admins) {
    if (payload.excludeUserId && admin.id === payload.excludeUserId) continue;
    results.push(
      await notify({
        ...payload,
        userId: admin.id,
        uniqueKey: payload.uniqueKey ? `${payload.uniqueKey}:admin:${admin.id}` : undefined,
      })
    );
  }
  return results;
}

export async function runScheduledNotifications() {
  const settings = await prisma.companySettings.findUnique({ where: { id: "default" } });
  const minutes = settings?.reminderMinutes || 30;
  const now = DateTime.now().setZone(ZONE);
  const windowEnd = now.plus({ minutes });

  const dueTasks = await prisma.taskAssignment.findMany({
    where: {
      status: { in: ["ASSIGNED", "ONGOING", "REVISION_REQUIRED"] },
      deadline: { gte: now.toUTC().toJSDate(), lte: windowEnd.toUTC().toJSDate() },
    },
    include: { task: true },
  });
  for (const item of dueTasks) {
    await notify({
      userId: item.assignedToId,
      title: "Deadline approaching",
      body: `${item.task.title} is due soon.`,
      type: "DEADLINE",
      uniqueKey: `deadline:${item.id}:${colomboDateKey()}`,
      entityType: "TaskAssignment",
      entityId: item.id,
      taskId: item.taskId,
      priority: mapNotifyPriority(item.priority),
    });
    await notifyAdmins({
      title: "Important deadline approaching",
      body: `${item.task.title} is due soon.`,
      type: "DEADLINE",
      uniqueKey: `deadline-admin:${item.id}:${colomboDateKey()}`,
      entityType: "TaskAssignment",
      entityId: item.id,
      taskId: item.taskId,
      priority: mapNotifyPriority(item.priority),
    });
  }

  const overdue = await prisma.taskAssignment.findMany({
    where: {
      status: { in: ["ASSIGNED", "ONGOING", "REVISION_REQUIRED"] },
      deadline: { lt: now.toUTC().toJSDate() },
    },
    include: { task: true, assignedTo: true },
  });
  for (const item of overdue) {
    await notifyAdmins({
      title: "Task overdue",
      body: `${item.assignedTo.fullName}: ${item.task.title} is overdue.`,
      type: "OVERDUE",
      uniqueKey: `overdue:${item.id}:${colomboDateKey()}`,
      entityType: "TaskAssignment",
      entityId: item.id,
      taskId: item.taskId,
      priority: "URGENT",
    });
  }

  const social = await prisma.socialMediaTask.findMany({
    where: {
      status: { in: ["READY_TO_PUBLISH", "CONTENT_CREATION"] },
      scheduledAt: { gte: now.toUTC().toJSDate(), lte: windowEnd.toUTC().toJSDate() },
    },
  });
  for (const post of social) {
    const targets = [post.publisherId, post.creatorId].filter(Boolean);
    for (const userId of targets) {
      await notify({
        userId,
        title: "Publishing reminder",
        body: `"${post.title}" is scheduled soon.`,
        type: "SOCIAL_REMINDER",
        uniqueKey: `social-remind:${post.id}:${userId}:${colomboDateKey()}`,
        entityType: "SocialMediaTask",
        entityId: post.id,
        priority: "MEDIUM",
      });
    }
  }

  const today = colomboDateKey();
  const incomplete = await prisma.dailyAttendance.findMany({
    where: { dateKey: today, status: "INCOMPLETE" },
    include: { user: true },
  });
  for (const row of incomplete) {
    await notifyAdmins({
      title: "Incomplete working-time record",
      body: `${row.user.fullName} has an incomplete attendance record.`,
      type: "INCOMPLETE_ATTENDANCE",
      uniqueKey: `incomplete:${row.id}:${today}`,
      entityType: "DailyAttendance",
      entityId: row.id,
      priority: "MEDIUM",
    });
  }
}
