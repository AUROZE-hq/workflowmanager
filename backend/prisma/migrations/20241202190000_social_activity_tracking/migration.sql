ALTER TABLE "SocialMediaTask" ADD COLUMN IF NOT EXISTS "creatorStartedAt" TIMESTAMP(3);
ALTER TABLE "SocialMediaTask" ADD COLUMN IF NOT EXISTS "creatorSubmittedAt" TIMESTAMP(3);
ALTER TABLE "SocialMediaTask" ADD COLUMN IF NOT EXISTS "publisherStartedAt" TIMESTAMP(3);
ALTER TABLE "SocialMediaTask" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);
ALTER TABLE "SocialMediaTask" ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3);
ALTER TABLE "SocialMediaTask" ADD COLUMN IF NOT EXISTS "verifiedById" TEXT;
ALTER TABLE "SocialMediaTask" ADD COLUMN IF NOT EXISTS "revisionFor" TEXT;

ALTER TABLE "SocialMediaTask" ADD COLUMN IF NOT EXISTS "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM';

CREATE TABLE IF NOT EXISTS "SocialWorkSession" (
  "id" TEXT NOT NULL,
  "taskId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "startTime" TIMESTAMP(3) NOT NULL,
  "endTime" TIMESTAMP(3),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "durationMs" BIGINT NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SocialWorkSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EmployeeLoginHistory" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "loginAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "logoutAt" TIMESTAMP(3),
  "sessionKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmployeeLoginHistory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "SocialWorkSession_taskId_kind_idx" ON "SocialWorkSession"("taskId", "kind");
CREATE INDEX IF NOT EXISTS "SocialWorkSession_userId_isActive_idx" ON "SocialWorkSession"("userId", "isActive");
CREATE INDEX IF NOT EXISTS "EmployeeLoginHistory_userId_loginAt_idx" ON "EmployeeLoginHistory"("userId", "loginAt");

DO $$ BEGIN
  ALTER TABLE "SocialMediaTask" ADD CONSTRAINT "SocialMediaTask_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "SocialWorkSession" ADD CONSTRAINT "SocialWorkSession_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "SocialMediaTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "SocialWorkSession" ADD CONSTRAINT "SocialWorkSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "EmployeeLoginHistory" ADD CONSTRAINT "EmployeeLoginHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
