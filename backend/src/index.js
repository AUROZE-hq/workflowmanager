import "dotenv/config";
import path from "path";
import fs from "fs";
import http from "http";
import { fileURLToPath } from "url";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { Server } from "socket.io";
import { prisma } from "./lib/prisma.js";
import { fail } from "./lib/response.js";
import { runScheduledNotifications } from "./services/notifications.js";
import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/users.js";
import workRoutes from "./routes/work.js";
import attendanceRoutes from "./routes/attendance.js";
import taskRoutes from "./routes/tasks.js";
import overtimeRoutes from "./routes/overtime.js";
import socialRoutes from "./routes/social.js";
import notificationRoutes from "./routes/notifications.js";
import dashboardRoutes from "./routes/dashboard.js";
import reportRoutes from "./routes/reports.js";
import settingsRoutes from "./routes/settings.js";
import whatsappRoutes from "./routes/whatsapp.js";
import { attachRealtime } from "./realtime.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 4000;
const origin = process.env.FRONTEND_ORIGIN || "http://localhost:5173";

for (const secretName of ["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"]) {
  if (!process.env[secretName]) throw new Error(`${secretName} must be configured.`);
}
if (process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET) {
  throw new Error("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different.");
}

app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(
  cors({
    origin: origin.split(",").map((s) => s.trim()),
    credentials: true,
  })
);
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many login attempts. Please try again later." },
});
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 800,
  standardHeaders: true,
  legacyHeaders: false,
});

app.get("/health", (_req, res) => res.json({ ok: true, service: "ros-workspace-api" }));
app.use("/api", apiLimiter);
app.use("/api/auth/login", loginLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/work", workRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/overtime", overtimeRoutes);
app.use("/api/social", socialRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/whatsapp", whatsappRoutes);

const frontendDist = path.resolve(__dirname, "../../frontend/dist");
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/socket.io") || req.path === "/health") return next();
    res.sendFile(path.join(frontendDist, "index.html"));
  });
}

app.use((err, _req, res, _next) => {
  if (err.name === "PrismaClientInitializationError") {
    console.error(err);
    return fail(res, "Database is not connected. Check DATABASE_URL and that PostgreSQL is running.", 503);
  }
  const status = err.status || 500;
  const message = err.status ? err.message : "Something went wrong. Please try again.";
  if (!err.status) console.error(err);
  return fail(res, message, status);
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: origin.split(",").map((s) => s.trim()),
    credentials: true,
  },
});
attachRealtime(io);

server.listen(PORT, () => {
  console.log(`ROS WORKSPACE API listening on ${PORT}`);
  setInterval(() => {
    runScheduledNotifications().catch((e) => console.error("notification job", e));
  }, 60 * 1000);
  runScheduledNotifications().catch(() => {});
});

process.on("SIGINT", async () => {
  await prisma.$disconnect();
  process.exit(0);
});
