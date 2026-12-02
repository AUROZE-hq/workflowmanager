import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { asyncHandler, fail, ok } from "../lib/response.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

function filterWhere(req) {
  const where = { userId: req.user.id };
  const filter = String(req.query.filter || "all").toLowerCase();
  if (filter === "unread") where.read = false;
  if (filter === "read") where.read = true;
  if (filter === "urgent") where.priority = "URGENT";
  if (filter === "medium") where.priority = "MEDIUM";
  if (filter === "normal") where.priority = "NORMAL";
  return where;
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const where = filterWhere(req);
    const [notifications, total, unread, urgentUnread] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId: req.user.id, read: false } }),
      prisma.notification.count({ where: { userId: req.user.id, read: false, priority: "URGENT" } }),
    ]);
    return ok(res, {
      notifications,
      unread,
      urgentUnread,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit) || 1,
    });
  })
);

router.post(
  "/read",
  asyncHandler(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.filter((id) => typeof id === "string") : [];
    await prisma.notification.updateMany({
      where: {
        userId: req.user.id,
        ...(ids.length ? { id: { in: ids } } : {}),
      },
      data: { read: true, readAt: new Date() },
    });
    const unread = await prisma.notification.count({ where: { userId: req.user.id, read: false } });
    return ok(res, { message: "Updated.", unread });
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const existing = await prisma.notification.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) return fail(res, "Notification not found.", 404);
    await prisma.notification.delete({ where: { id: existing.id } });
    return ok(res, { message: "Notification deleted." });
  })
);

router.post(
  "/:id/read",
  asyncHandler(async (req, res) => {
    const existing = await prisma.notification.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) return fail(res, "Notification not found.", 404);
    const notification = await prisma.notification.update({
      where: { id: existing.id },
      data: { read: true, readAt: existing.readAt || new Date() },
    });
    return ok(res, { notification });
  })
);

export default router;
