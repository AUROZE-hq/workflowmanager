import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";
import { fail } from "../lib/response.js";

const COOKIE = process.env.COOKIE_NAME || "ros_workspace_token";

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, username: user.username },
    process.env.JWT_SECRET,
    { expiresIn: "12h" }
  );
}

export function setAuthCookie(res, token) {
  const secure = process.env.COOKIE_SECURE === "true" || process.env.NODE_ENV === "production";
  const sameSite = process.env.COOKIE_SAMESITE || (secure ? "none" : "lax");
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite,
    maxAge: 12 * 60 * 60 * 1000,
    path: "/",
  });
}

export function clearAuthCookie(res) {
  const secure = process.env.COOKIE_SECURE === "true" || process.env.NODE_ENV === "production";
  const sameSite = process.env.COOKIE_SAMESITE || (secure ? "none" : "lax");
  res.clearCookie(COOKIE, { httpOnly: true, secure, sameSite, path: "/" });
}

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[COOKIE];
    if (!token) return fail(res, "Please sign in.", 401);
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
        role: true,
        status: true,
        jobTitle: true,
      },
    });
    if (!user || user.status !== "ACTIVE") return fail(res, "Account is not active.", 401);
    req.user = user;
    next();
  } catch {
    return fail(res, "Session expired. Please sign in again.", 401);
  }
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== "ADMIN") return fail(res, "Admin access required.", 403);
  next();
}

export function assertSelfOrAdmin(req, userId) {
  if (req.user.role === "ADMIN") return true;
  if (req.user.id === userId) return true;
  return false;
}
