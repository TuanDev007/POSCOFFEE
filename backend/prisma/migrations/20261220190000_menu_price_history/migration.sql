CREATE TABLE "MenuPriceChange" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "actorId" TEXT NOT NULL,
  "date" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "items" JSONB NOT NULL
);
CREATE INDEX "MenuPriceChange_organizationId_date_idx" ON "MenuPriceChange"("organizationId","date");
