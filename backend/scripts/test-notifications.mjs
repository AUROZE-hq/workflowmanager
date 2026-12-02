import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const BASE = "http://localhost:4000/api";

function cookieFrom(res) {
  const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")];
  return (raw || []).filter(Boolean).map((c) => c.split(";")[0]).join("; ");
}

async function json(res) {
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || res.statusText);
  return body;
}

async function login(username, password) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const data = await json(res);
  return { cookie: cookieFrom(res), user: data.user };
}

async function api(cookie, path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      ...(opts.headers || {}),
    },
  });
  return json(res);
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
  console.log("OK", msg);
}

async function main() {
  const passwordHash = await bcrypt.hash("Employee@12345", 12);
  const emp1 = await prisma.user.upsert({
    where: { username: "notify_emp1" },
    update: { status: "ACTIVE", phone: "+94770000001" },
    create: {
      username: "notify_emp1",
      passwordHash,
      fullName: "Notify Emp One",
      role: "EMPLOYEE",
      phone: "+94770000001",
    },
  });
  const emp2 = await prisma.user.upsert({
    where: { username: "notify_emp2" },
    update: { status: "ACTIVE", phone: "+94770000002" },
    create: {
      username: "notify_emp2",
      passwordHash,
      fullName: "Notify Emp Two",
      role: "EMPLOYEE",
      phone: "+94770000002",
    },
  });

  const admin = await login("admin", "Admin@12345");
  const e1 = await login("notify_emp1", "Employee@12345");
  const e2 = await login("notify_emp2", "Employee@12345");
  const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });

  const cases = [
    { priority: "LOW", expect: "NORMAL", title: "Update Website Content" },
    { priority: "MEDIUM", expect: "MEDIUM", title: "Prepare Social Media Campaign" },
    { priority: "URGENT", expect: "URGENT", title: "Fix Critical Website Issue" },
  ];

  for (const c of cases) {
    const created = await api(admin.cookie, "/tasks/assignments", {
      method: "POST",
      body: JSON.stringify({
        newTask: { title: c.title, description: "Auto test task", priority: c.priority },
        employeeIds: [emp1.id],
        assignmentDate: date,
        priority: c.priority,
      }),
    });
    const assignment = created.assignments[0];
    const notes = await api(e1.cookie, "/notifications");
    const hit = notes.notifications.find((n) => n.entityId === assignment.id);
    assert(hit, `${c.priority} notification persisted for assigned employee`);
    assert(hit.priority === c.expect, `${c.priority} maps to ${c.expect} (got ${hit.priority})`);
    const other = await api(e2.cookie, "/notifications");
    assert(!other.notifications.some((n) => n.entityId === assignment.id), "other employee did not receive it");
  }

  const multi = await api(admin.cookie, "/tasks/assignments", {
    method: "POST",
    body: JSON.stringify({
      newTask: { title: "Shared campaign task", priority: "HIGH" },
      employeeIds: [emp1.id, emp2.id],
      assignmentDate: date,
      priority: "HIGH",
    }),
  });
  assert(multi.assignments.length === 2, "two assignments created");
  const n1 = await api(e1.cookie, "/notifications");
  const n2 = await api(e2.cookie, "/notifications");
  assert(n1.notifications.some((n) => n.entityId === multi.assignments[0].id), "emp1 received own assignment notice");
  assert(n2.notifications.some((n) => n.entityId === multi.assignments[1].id), "emp2 received own assignment notice");
  assert(!n1.notifications.some((n) => n.entityId === multi.assignments[1].id), "emp1 cannot see emp2 assignment notice");

  const unreadBefore = n1.unread;
  const firstUnread = n1.notifications.find((n) => !n.read);
  await api(e1.cookie, `/notifications/${firstUnread.id}/read`, { method: "POST" });
  const after = await api(e1.cookie, "/notifications");
  assert(after.unread === unreadBefore - 1, "unread count decreased after mark read");

  try {
    await api(e2.cookie, `/notifications/${firstUnread.id}/read`, { method: "POST" });
    throw new Error("emp2 should not mark emp1 notification");
  } catch (err) {
    assert(/not found/i.test(err.message), "employee cannot change another user's notification");
  }

  const selfAssign = await api(admin.cookie, "/tasks/assignments", {
    method: "POST",
    body: JSON.stringify({
      newTask: { title: "Admin self task", priority: "LOW" },
      employeeIds: [admin.user.id],
      assignmentDate: date,
      priority: "LOW",
    }),
  });
  const adminNotes = await api(admin.cookie, "/notifications");
  assert(
    !adminNotes.notifications.some((n) => n.entityId === selfAssign.assignments[0].id && n.type === "TASK_ASSIGNED"),
    "admin does not get assignment notification for self"
  );

  const dup = await prisma.notification.count({
    where: { uniqueKey: `task-assigned:${multi.assignments[0].id}` },
  });
  assert(dup === 1, "duplicate uniqueKey prevented");

  console.log("\nAll notification API tests passed.");
}

main()
  .catch((e) => {
    console.error("FAILED", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
