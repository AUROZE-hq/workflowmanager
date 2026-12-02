import jwt from "jsonwebtoken";
import { prisma } from "./lib/prisma.js";

const COOKIE = process.env.COOKIE_NAME || "ros_workspace_token";
let ioRef = null;

function tokenFromHandshake(handshake) {
  const raw = handshake.headers?.cookie || "";
  const hit = raw.split(";").map((s) => s.trim()).find((p) => p.startsWith(`${COOKIE}=`));
  if (!hit) return null;
  return decodeURIComponent(hit.slice(COOKIE.length + 1));
}

export function attachRealtime(io) {
  ioRef = io;
  io.use(async (socket, next) => {
    try {
      const token = tokenFromHandshake(socket.handshake);
      if (!token) return next(new Error("unauthorized"));
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, status: true },
      });
      if (!user || user.status !== "ACTIVE") return next(new Error("unauthorized"));
      socket.userId = user.id;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    socket.join(`user:${socket.userId}`);
  });
}

export function emitNotification(notification) {
  if (!ioRef || !notification?.userId) return;
  ioRef.to(`user:${notification.userId}`).emit("notification:new", notification);
}
