-- CreateEnum
CREATE TYPE "WhatsAppNotifyStatus" AS ENUM ('PREPARED', 'OPENED', 'CONFIRMED');

-- CreateTable
CREATE TABLE "WhatsAppNotification" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "initiatedById" TEXT NOT NULL,
    "phoneUsed" TEXT NOT NULL,
    "messagePreview" TEXT NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'CLICK_TO_CHAT',
    "status" "WhatsAppNotifyStatus" NOT NULL DEFAULT 'PREPARED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppNotification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WhatsAppNotification_assignmentId_createdAt_idx" ON "WhatsAppNotification"("assignmentId", "createdAt");
CREATE INDEX "WhatsAppNotification_employeeId_idx" ON "WhatsAppNotification"("employeeId");

ALTER TABLE "WhatsAppNotification" ADD CONSTRAINT "WhatsAppNotification_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "TaskAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WhatsAppNotification" ADD CONSTRAINT "WhatsAppNotification_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WhatsAppNotification" ADD CONSTRAINT "WhatsAppNotification_initiatedById_fkey" FOREIGN KEY ("initiatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
