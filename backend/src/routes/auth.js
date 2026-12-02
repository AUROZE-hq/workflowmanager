import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncHandler, fail, ok } from "../lib/response.js";
import { clearAuthCookie, requireAuth, setAuthCookie, signToken } from "../middleware/auth.js";
import { logActivity } from "../services/activity.js";

const router = Router();

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Username and password are required.");
    const username = parsed.data.username.trim();
    const user = await prisma.user.findUnique({ where: { username } });
    if (!user) return fail(res, "Invalid username or password.", 401);
    if (user.status !== "ACTIVE") return fail(res, "This account has been deactivated.", 403);
    const match = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!match) return fail(res, "Invalid username or password.", 401);
    const token = signToken(user);
    setAuthCookie(res, token);
    const sessionKey = `${user.id}-${Date.now()}`;
    await prisma.$transaction(async (tx) => {
      await tx.employeeLoginHistory.updateMany({
        where: { userId: user.id, logoutAt: null },
        data: { logoutAt: new Date() },
      });
      await tx.employeeLoginHistory.create({
        data: { userId: user.id, sessionKey },
      });
    });
    await logActivity({ userId: user.id, action: "LOGIN", entityType: "User", entityId: user.id });
    return ok(res, {
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        jobTitle: user.jobTitle,
      },
    });
  })
);

router.post(
  "/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    const open = await prisma.employeeLoginHistory.findFirst({
      where: { userId: req.user.id, logoutAt: null },
      orderBy: { loginAt: "desc" },
    });
    if (open) {
      await prisma.employeeLoginHistory.update({ where: { id: open.id }, data: { logoutAt: new Date() } });
    }
    await logActivity({ userId: req.user.id, action: "LOGOUT", entityType: "User", entityId: req.user.id });
    clearAuthCookie(res);
    return ok(res, { message: "Signed out." });
  })
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const settings = await prisma.companySettings.findUnique({ where: { id: "default" } });
    return ok(res, { user: req.user, settings });
  })
);

router.post(
  "/change-password",
  requireAuth,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Current password and a new password of at least 8 characters are required.");
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    const match = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
    if (!match) return fail(res, "Current password is incorrect.");
    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    await logActivity({ userId: user.id, action: "PASSWORD_CHANGED", entityType: "User", entityId: user.id });
    return ok(res, { message: "Password updated." });
  })
);

export default router;
