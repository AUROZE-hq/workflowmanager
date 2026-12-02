import { prisma } from "../lib/prisma.js";

export async function logActivity({ userId, action, entityType, entityId, metadata }) {
  await prisma.activityLog.create({
    data: { userId, action, entityType, entityId, metadata: metadata || undefined },
  });
}
