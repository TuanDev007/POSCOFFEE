CREATE TABLE "AiAdminHistory" (
  "organizationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "messages" JSONB NOT NULL DEFAULT '[]',
  "summary" TEXT NOT NULL DEFAULT '',

  CONSTRAINT "AiAdminHistory_pkey" PRIMARY KEY ("organizationId", "userId"),
  CONSTRAINT "AiAdminHistory_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiAdminHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "AiAdminHistory_userId_idx" ON "AiAdminHistory"("userId");
