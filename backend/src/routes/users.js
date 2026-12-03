import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncHandler, fail, ok } from "../lib/response.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { logActivity } from "../services/activity.js";
import { normalizePhone, PhoneError } from "../lib/phone.js";

function parsePhone(value) {
  if (value == null || value === "") return null;
  return normalizePhone(value);
}

const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  username: z.string().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/),
  password: z.string().min(8),
  fullName: z.string().min(2),
  email: z.string().email().optional().or(z.literal("")),
  role: z.enum(["ADMIN", "EMPLOYEE"]).default("EMPLOYEE"),
  jobTitle: z.string().optional(),
  phone: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.role !== "ADMIN" && !String(data.phone || "").trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "WhatsApp number is required for employee accounts.",
      path: ["phone"],
    });
  }
});

router.get(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const users = await prisma.user.findMany({
      orderBy: { fullName: "asc" },
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
        role: true,
        status: true,
        jobTitle: true,
        phone: true,
        createdAt: true,
      },
    });
    return ok(res, { users });
  })
);

router.get(
  "/directory",
  asyncHandler(async (req, res) => {
    const users = await prisma.user.findMany({
      where: { status: "ACTIVE" },
      orderBy: { fullName: "asc" },
      select: req.user.role === "ADMIN"
        ? { id: true, fullName: true, role: true, jobTitle: true, phone: true }
        : { id: true, fullName: true, role: true, jobTitle: true },
    });
    return ok(res, { users });
  })
);

router.post(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      const labels = {
        username: "Username must be 3-40 characters using only letters, numbers, dots, underscores or hyphens (no spaces).",
        password: "Password must be at least 8 characters.",
        fullName: "Full name must be at least 2 characters.",
        email: "Enter a valid email address or leave it blank.",
        role: "Role must be ADMIN or EMPLOYEE.",
      };
      const issue = parsed.error.issues[0];
      const key = issue?.path[0];
      return fail(res, key === "phone" ? issue.message : labels[key] || "Please check the user details and try again.");
    }
    const exists = await prisma.user.findUnique({ where: { username: parsed.data.username } });
    if (exists) return fail(res, "That username is already taken.");
    let phone = null;
    try {
      phone = parsePhone(parsed.data.phone);
    } catch (err) {
      if (err instanceof PhoneError) return fail(res, err.message);
      throw err;
    }
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.user.create({
      data: {
        username: parsed.data.username,
        passwordHash,
        fullName: parsed.data.fullName,
        email: parsed.data.email || null,
        role: parsed.data.role,
        jobTitle: parsed.data.jobTitle || null,
        phone,
        createdById: req.user.id,
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
        role: true,
        status: true,
        jobTitle: true,
        phone: true,
      },
    });
    await logActivity({
      userId: req.user.id,
      action: "USER_CREATED",
      entityType: "User",
      entityId: user.id,
      metadata: { username: user.username },
    });
    return ok(res, { user }, 201);
  })
);

router.patch(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      fullName: z.string().min(2).optional(),
      email: z.string().email().optional().or(z.literal("")),
      role: z.enum(["ADMIN", "EMPLOYEE"]).optional(),
      jobTitle: z.string().optional(),
      phone: z.string().optional(),
      status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Invalid user details.");
    const data = { ...parsed.data };
    if (data.email === "") data.email = null;
    if (data.phone !== undefined) {
      try {
        data.phone = parsePhone(data.phone);
      } catch (err) {
        if (err instanceof PhoneError) return fail(res, err.message);
        throw err;
      }
    }
    const nextRole = data.role || (await prisma.user.findUnique({ where: { id: req.params.id }, select: { role: true } }))?.role;
    if (nextRole === "EMPLOYEE") {
      const phoneValue = data.phone !== undefined ? data.phone : (await prisma.user.findUnique({ where: { id: req.params.id }, select: { phone: true } }))?.phone;
      if (!phoneValue) return fail(res, "WhatsApp number is required for employee accounts.");
    }
    const user = await prisma.user.update({
      where: { id: req.params.id },
      data,
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
        role: true,
        status: true,
        jobTitle: true,
        phone: true,
      },
    });
    await logActivity({
      userId: req.user.id,
      action: "USER_UPDATED",
      entityType: "User",
      entityId: user.id,
      metadata: data,
    });
    return ok(res, { user });
  })
);

router.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (req.params.id === req.user.id) return fail(res, "You cannot delete your own account.");
    const target = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!target) return fail(res, "User not found.", 404);
    if (target.role === "ADMIN") {
      const admins = await prisma.user.count({ where: { role: "ADMIN", status: "ACTIVE" } });
      if (admins <= 1) return fail(res, "Cannot delete the last admin account.");
    }
    await prisma.user.update({
      where: { id: target.id },
      data: { status: "INACTIVE" },
    });
    await logActivity({
      userId: req.user.id,
      action: "USER_DELETED",
      entityType: "User",
      entityId: target.id,
    });
    return ok(res, { message: "User deactivated." });
  })
);

router.post(
  "/:id/reset-password",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const password = z.string().min(8).safeParse(req.body.password);
    if (!password.success) return fail(res, "New password must be at least 8 characters.");
    const passwordHash = await bcrypt.hash(password.data, 12);
    await prisma.user.update({ where: { id: req.params.id }, data: { passwordHash } });
    await logActivity({
      userId: req.user.id,
      action: "PASSWORD_RESET",
      entityType: "User",
      entityId: req.params.id,
    });
    return ok(res, { message: "Password reset." });
  })
);

export default router;
