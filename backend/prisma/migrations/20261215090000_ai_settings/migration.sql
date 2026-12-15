CREATE TABLE "AiSettings" (
  "organizationId" TEXT PRIMARY KEY REFERENCES "Organization"("id") ON DELETE CASCADE,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "provider" TEXT NOT NULL DEFAULT 'openai',
  "secret" TEXT,
  "features" JSONB NOT NULL DEFAULT '{}',
  "budget" INTEGER NOT NULL DEFAULT 200000,
  "month" TEXT NOT NULL DEFAULT '',
  "spent" INTEGER NOT NULL DEFAULT 0,
  "audit" JSONB NOT NULL DEFAULT '[]',
  "busyUntil" TIMESTAMP(3),
  "requestId" TEXT
);
