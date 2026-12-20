CREATE TABLE "BomInvoiceFile" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "content" BYTEA NOT NULL
);

CREATE INDEX "BomInvoiceFile_organizationId_idx" ON "BomInvoiceFile" ("organizationId");
