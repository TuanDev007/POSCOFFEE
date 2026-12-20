-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "actor" TEXT,
ADD COLUMN     "cost" DECIMAL(18,4),
ADD COLUMN     "eventId" TEXT,
ADD COLUMN     "kind" TEXT,
ADD COLUMN     "lotCode" TEXT,
ADD COLUMN     "lotId" TEXT,
ADD COLUMN     "materialId" TEXT,
ADD COLUMN     "orderId" TEXT,
ADD COLUMN     "qty" DECIMAL(18,6),
ADD COLUMN     "reason" TEXT,
ADD COLUMN     "reviewId" TEXT,
ADD COLUMN     "sessionId" TEXT,
ADD COLUMN     "supplierId" TEXT,
ALTER COLUMN "data" DROP NOT NULL;

-- AlterTable
ALTER TABLE "StockOrder" ADD COLUMN     "paidAt" TIMESTAMPTZ(3),
ADD COLUMN     "state" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "data" DROP NOT NULL;

-- CreateTable
CREATE TABLE "StockOrderItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variant" TEXT NOT NULL DEFAULT '',
    "recipeId" TEXT NOT NULL,
    "qty" DECIMAL(18,6) NOT NULL,
    "gross" BIGINT NOT NULL DEFAULT 0,
    "revenue" BIGINT,
    "cost" DECIMAL(18,4),

    CONSTRAINT "StockOrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockOrderRecipeLine" (
    "id" TEXT NOT NULL,
    "stockOrderItemId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "qty" DECIMAL(18,6) NOT NULL,

    CONSTRAINT "StockOrderRecipeLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockOrderPick" (
    "id" TEXT NOT NULL,
    "stockOrderItemId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "qty" DECIMAL(18,6) NOT NULL,
    "cost" DECIMAL(18,4),

    CONSTRAINT "StockOrderPick_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Material" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "buyUnit" TEXT NOT NULL,
    "factor" DECIMAL(18,6) NOT NULL DEFAULT 1,
    "min" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "cost" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "category" TEXT NOT NULL DEFAULT '',
    "location" TEXT NOT NULL DEFAULT '',
    "allergens" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL DEFAULT '',
    "supplierId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Material_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialLot" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "supplierId" TEXT,
    "code" TEXT NOT NULL,
    "qty" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "reserved" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "cost" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "expiry" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MaterialLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Recipe" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "productId" TEXT,
    "materialId" TEXT,
    "variant" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "batchYield" DECIMAL(18,6) NOT NULL DEFAULT 1,
    "lossPercent" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "targetPercent" DECIMAL(7,4),
    "actor" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Recipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeLine" (
    "id" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "qty" DECIMAL(18,6) NOT NULL,

    CONSTRAINT "RecipeLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeDraft" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecipeDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeDraftLine" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "qty" DECIMAL(18,6) NOT NULL,

    CONSTRAINT "RecipeDraftLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockCountReview" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "lotId" TEXT,
    "lotCode" TEXT,
    "materialName" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "expected" DECIMAL(18,6) NOT NULL,
    "actual" DECIMAL(18,6) NOT NULL,
    "delta" DECIMAL(18,6) NOT NULL,
    "lossValue" BIGINT NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL DEFAULT '',
    "actor" TEXT NOT NULL DEFAULT '',
    "userId" TEXT NOT NULL,
    "sessionId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "note" TEXT,
    "reviewer" TEXT,
    "reviewerId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ(3),

    CONSTRAINT "StockCountReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierInvoice" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "issuedOn" TEXT NOT NULL,
    "dueOn" TEXT NOT NULL,
    "extra" BIGINT NOT NULL DEFAULT 0,
    "total" BIGINT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "extractedText" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "fileName" TEXT,
    "fileId" TEXT,
    "actor" TEXT NOT NULL DEFAULT '',
    "reconciledBy" TEXT,
    "reconciledNote" TEXT,
    "reconciledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierInvoiceLine" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "receiptDate" TIMESTAMPTZ(3) NOT NULL,
    "materialId" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "qty" DECIMAL(18,6) NOT NULL,
    "unitCost" DECIMAL(18,4) NOT NULL,
    "amount" BIGINT NOT NULL,
    "receivedQty" DECIMAL(18,6) NOT NULL,
    "receivedUnitCost" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "SupplierInvoiceLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierInvoicePayment" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "by" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "paidAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierInvoicePayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockOrderItem_orderId_idx" ON "StockOrderItem"("orderId");

-- CreateIndex
CREATE INDEX "StockOrderRecipeLine_stockOrderItemId_idx" ON "StockOrderRecipeLine"("stockOrderItemId");

-- CreateIndex
CREATE INDEX "StockOrderPick_stockOrderItemId_idx" ON "StockOrderPick"("stockOrderItemId");

-- CreateIndex
CREATE INDEX "StockOrderPick_lotId_idx" ON "StockOrderPick"("lotId");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_organizationId_name_key" ON "Supplier"("organizationId", "name");

-- CreateIndex
CREATE INDEX "Material_organizationId_name_idx" ON "Material"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Material_organizationId_code_key" ON "Material"("organizationId", "code");

-- CreateIndex
CREATE INDEX "MaterialLot_organizationId_materialId_expiry_idx" ON "MaterialLot"("organizationId", "materialId", "expiry");

-- CreateIndex
CREATE INDEX "Recipe_organizationId_active_idx" ON "Recipe"("organizationId", "active");

-- CreateIndex
CREATE INDEX "Recipe_organizationId_productId_variant_idx" ON "Recipe"("organizationId", "productId", "variant");

-- CreateIndex
CREATE INDEX "Recipe_organizationId_materialId_idx" ON "Recipe"("organizationId", "materialId");

-- CreateIndex
CREATE UNIQUE INDEX "RecipeLine_recipeId_materialId_key" ON "RecipeLine"("recipeId", "materialId");

-- CreateIndex
CREATE UNIQUE INDEX "RecipeDraft_organizationId_productId_key" ON "RecipeDraft"("organizationId", "productId");

-- CreateIndex
CREATE INDEX "RecipeDraftLine_draftId_idx" ON "RecipeDraftLine"("draftId");

-- CreateIndex
CREATE INDEX "StockCountReview_organizationId_status_createdAt_idx" ON "StockCountReview"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "StockCountReview_organizationId_materialId_status_idx" ON "StockCountReview"("organizationId", "materialId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierInvoice_fileId_key" ON "SupplierInvoice"("fileId");

-- CreateIndex
CREATE INDEX "SupplierInvoice_organizationId_status_dueOn_idx" ON "SupplierInvoice"("organizationId", "status", "dueOn");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierInvoice_organizationId_supplierId_number_key" ON "SupplierInvoice"("organizationId", "supplierId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierInvoiceLine_receiptId_key" ON "SupplierInvoiceLine"("receiptId");

-- CreateIndex
CREATE INDEX "SupplierInvoiceLine_invoiceId_idx" ON "SupplierInvoiceLine"("invoiceId");

-- CreateIndex
CREATE INDEX "SupplierInvoicePayment_invoiceId_idx" ON "SupplierInvoicePayment"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_eventId_key" ON "StockMovement"("eventId");

-- CreateIndex
CREATE INDEX "StockMovement_organizationId_materialId_date_idx" ON "StockMovement"("organizationId", "materialId", "date");

-- CreateIndex
CREATE INDEX "StockMovement_organizationId_kind_date_idx" ON "StockMovement"("organizationId", "kind", "date");

-- CreateIndex
CREATE INDEX "StockMovement_organizationId_orderId_idx" ON "StockMovement"("organizationId", "orderId");

-- CreateIndex
CREATE INDEX "StockOrder_organizationId_state_paidAt_idx" ON "StockOrder"("organizationId", "state", "paidAt");

-- AddForeignKey
ALTER TABLE "StockOrderItem" ADD CONSTRAINT "StockOrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "StockOrder"("orderId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockOrderRecipeLine" ADD CONSTRAINT "StockOrderRecipeLine_stockOrderItemId_fkey" FOREIGN KEY ("stockOrderItemId") REFERENCES "StockOrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockOrderPick" ADD CONSTRAINT "StockOrderPick_stockOrderItemId_fkey" FOREIGN KEY ("stockOrderItemId") REFERENCES "StockOrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Material" ADD CONSTRAINT "Material_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Material" ADD CONSTRAINT "Material_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialLot" ADD CONSTRAINT "MaterialLot_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialLot" ADD CONSTRAINT "MaterialLot_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialLot" ADD CONSTRAINT "MaterialLot_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeLine" ADD CONSTRAINT "RecipeLine_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeLine" ADD CONSTRAINT "RecipeLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeDraft" ADD CONSTRAINT "RecipeDraft_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeDraft" ADD CONSTRAINT "RecipeDraft_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeDraftLine" ADD CONSTRAINT "RecipeDraftLine_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "RecipeDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockCountReview" ADD CONSTRAINT "StockCountReview_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockCountReview" ADD CONSTRAINT "StockCountReview_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockCountReview" ADD CONSTRAINT "StockCountReview_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "MaterialLot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockCountReview" ADD CONSTRAINT "StockCountReview_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "PosSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "BomInvoiceFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "SupplierInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoicePayment" ADD CONSTRAINT "SupplierInvoicePayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "SupplierInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Partial and case-insensitive unique indexes for BOM integrity
CREATE UNIQUE INDEX IF NOT EXISTS "Recipe_active_product_variant_key"
  ON "Recipe" ("organizationId", "productId", "variant")
  WHERE "active" = true AND "productId" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Recipe_active_material_key"
  ON "Recipe" ("organizationId", "materialId")
  WHERE "active" = true AND "materialId" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Supplier_org_lower_name_key"
  ON "Supplier" ("organizationId", lower("name"));

CREATE UNIQUE INDEX IF NOT EXISTS "Material_org_lower_name_key"
  ON "Material" ("organizationId", lower("name"));

