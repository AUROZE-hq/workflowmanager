import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";
import { fail } from "../lib/response.js";

export const ACCESS_COOKIE = process.env.COOKIE_NAME || "ros_workspace_token";
export const REFRESH_COOKIE = `${ACCESS_COOKIE}_refresh`;

export function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, username: user.username, tokenUse: "access" },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m" }
  );
}

export function signRefreshToken(user, sessionKey) {
  return jwt.sign(
    { sub: user.id, sessionKey, tokenUse: "refresh" },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d" }
  );
}

function cookieSecurityOptions() {
  const secure = process.env.COOKIE_SECURE === "true" || process.env.NODE_ENV === "production";
  const configuredSameSite = process.env.COOKIE_SAMESITE?.trim().toLowerCase().replace(/^samesite=/, "");
  const sameSite = configuredSameSite || (secure ? "none" : "lax");
  if (!["lax", "strict", "none"].includes(sameSite)) {
    throw new Error("COOKIE_SAMESITE must be one of: lax, strict, none.");
  }
  return { httpOnly: true, secure, sameSite };
}

function cookieOptions(token, path) {
  const payload = jwt.decode(token);
  const maxAge = payload && typeof payload === "object" && typeof payload.exp === "number"
    ? Math.max(0, payload.exp * 1000 - Date.now())
    : undefined;
  return {
    ...cookieSecurityOptions(),
    maxAge,
    path,
  };
}

export function setAuthCookies(res, accessToken, refreshToken) {
  res.cookie(ACCESS_COOKIE, accessToken, cookieOptions(accessToken, "/"));
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions(refreshToken, "/api/auth"));
}

export function setAccessCookie(res, token) {
  res.cookie(ACCESS_COOKIE, token, cookieOptions(token, "/"));
}

export function clearAuthCookies(res) {
  const options = cookieSecurityOptions();
  res.clearCookie(ACCESS_COOKIE, { ...options, path: "/" });
  res.clearCookie(REFRESH_COOKIE, { ...options, path: "/api/auth" });
}

export function verifyAccessToken(token) {
  const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
  if (typeof payload === "string" || payload.tokenUse !== "access") {
    throw new Error("Invalid access token.");
  }
  return payload;
}

export function verifyRefreshToken(token) {
  const payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
  if (typeof payload === "string" || payload.tokenUse !== "refresh") {
    throw new Error("Invalid refresh token.");
  }
  return payload;
}

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[ACCESS_COOKIE];
    if (!token) return fail(res, "Please sign in.", 401);
    const payload = verifyAccessToken(token);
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
