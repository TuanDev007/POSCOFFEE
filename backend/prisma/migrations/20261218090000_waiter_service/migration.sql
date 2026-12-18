ALTER TYPE "Role" ADD VALUE 'WAITER';

ALTER TABLE "KdsTicket"
  ADD COLUMN "completedAt" TIMESTAMP(3),
  ADD COLUMN "claimedAt" TIMESTAMP(3),
  ADD COLUMN "servedAt" TIMESTAMP(3);

UPDATE "KdsTicket"
SET "completedAt" = "updatedAt"
WHERE "stage" = 'COMPLETED';
