import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncHandler, fail, ok } from "../lib/response.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { logActivity } from "../services/activity.js";

const router = Router();
router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const settings = await prisma.companySettings.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" },
    });
    return ok(res, { settings });
  })
);

router.patch(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      companyName: z.string().min(2).optional(),
      standardDailyHours: z.number().positive().max(24).optional(),
      reminderMinutes: z.number().int().min(5).max(240).optional(),
      overtimeRequiresApproval: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Invalid settings.");
    const settings = await prisma.companySettings.update({
      where: { id: "default" },
      data: parsed.data,
    });
    await logActivity({
      userId: req.user.id,
      action: "SETTINGS_UPDATED",
      entityType: "CompanySettings",
      entityId: "default",
      metadata: parsed.data,
    });
    return ok(res, { settings });
  })
);

export default router;
