export async function startWorkSession(tx, { taskId, userId, kind }) {
  const now = new Date();
  const open = await tx.socialWorkSession.findMany({
    where: { taskId, userId, kind, isActive: true },
  });
  for (const row of open) {
    const end = now;
    await tx.socialWorkSession.update({
      where: { id: row.id },
      data: { isActive: false, endTime: end, durationMs: BigInt(end.getTime() - row.startTime.getTime()) },
    });
  }
  return tx.socialWorkSession.create({
    data: { taskId, userId, kind, startTime: now, isActive: true },
  });
}

export async function stopWorkSession(tx, { taskId, userId, kind }) {
  const now = new Date();
  const open = await tx.socialWorkSession.findMany({
    where: { taskId, userId, kind, isActive: true },
  });
  for (const row of open) {
    await tx.socialWorkSession.update({
      where: { id: row.id },
      data: { isActive: false, endTime: now, durationMs: BigInt(now.getTime() - row.startTime.getTime()) },
    });
  }
}

export function sessionDurationMs(sessions = []) {
  const now = Date.now();
  return sessions.reduce((sum, s) => {
    const closed = Number(s.durationMs || 0);
    const live = s.isActive ? now - new Date(s.startTime).getTime() : 0;
    return sum + closed + live;
  }, 0);
}

export function buildActivity(task, loginMap = {}) {
  const sessions = task.workSessions || [];
  const creation = sessions.filter((s) => s.kind === "CREATION");
  const publishing = sessions.filter((s) => s.kind === "PUBLISHING");
  const creationMs = sessionDurationMs(creation);
  const publishingMs = sessionDurationMs(publishing);
  const creatorLogin = loginMap[task.creatorId] || null;
  const publisherLogin = loginMap[task.publisherId] || null;
  return {
    creatorLoginAt: creatorLogin?.loginAt || null,
    creatorOnline: Boolean(creatorLogin && !creatorLogin.logoutAt),
    publisherLoginAt: publisherLogin?.loginAt || null,
    publisherOnline: Boolean(publisherLogin && !publisherLogin.logoutAt),
    creationStartedAt: task.creatorStartedAt,
    creationSubmittedAt: task.creatorSubmittedAt,
    publishingStartedAt: task.publisherStartedAt,
    publishedAt: task.publishedAt,
    verifiedAt: task.verifiedAt,
    creationMs,
    publishingMs,
    totalMs: creationMs + publishingMs,
  };
}

export async function latestLogins(prisma, userIds) {
  const ids = [...new Set(userIds.filter(Boolean))];
  const map = {};
  if (!ids.length) return map;
  const rows = await prisma.employeeLoginHistory.findMany({
    where: { userId: { in: ids } },
    orderBy: { loginAt: "desc" },
  });
  for (const row of rows) {
    if (!map[row.userId]) map[row.userId] = row;
  }
  return map;
}
