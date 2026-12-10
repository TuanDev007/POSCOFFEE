-- The legacy database stores INR amounts. Use the same fixed demo conversion as the VND catalog.
BEGIN;

ALTER TABLE "Product"
  ALTER COLUMN "price" TYPE DECIMAL(13,2) USING ("price" * 300);

ALTER TABLE "Coupon"
  ALTER COLUMN "discountValue" TYPE DECIMAL(13,2)
    USING (CASE WHEN "discountType" = 'FIXED' THEN "discountValue" * 300 ELSE "discountValue" END);

ALTER TABLE "Promotion"
  ALTER COLUMN "minOrderAmount" TYPE DECIMAL(13,2) USING ("minOrderAmount" * 300),
  ALTER COLUMN "discountValue" TYPE DECIMAL(13,2)
    USING (CASE WHEN "discountType" = 'FIXED' THEN "discountValue" * 300 ELSE "discountValue" END);

ALTER TABLE "PosSession"
  ALTER COLUMN "lastSaleAmount" TYPE DECIMAL(13,2) USING ("lastSaleAmount" * 300),
  ALTER COLUMN "totalRevenue" TYPE DECIMAL(13,2) USING ("totalRevenue" * 300);

ALTER TABLE "Order"
  ALTER COLUMN "subtotal" TYPE DECIMAL(13,2) USING ("subtotal" * 300),
  ALTER COLUMN "taxAmount" TYPE DECIMAL(13,2) USING ("taxAmount" * 300),
  ALTER COLUMN "discountAmount" TYPE DECIMAL(13,2) USING ("discountAmount" * 300),
  ALTER COLUMN "total" TYPE DECIMAL(13,2) USING ("total" * 300);

ALTER TABLE "Payment"
  ALTER COLUMN "amount" TYPE DECIMAL(13,2) USING ("amount" * 300);

ALTER TABLE "OrderLine"
  ALTER COLUMN "unitPrice" TYPE DECIMAL(13,2) USING ("unitPrice" * 300),
  ALTER COLUMN "lineTotal" TYPE DECIMAL(13,2) USING ("lineTotal" * 300),
  ALTER COLUMN "discount" TYPE DECIMAL(13,2) USING ("discount" * 300);

UPDATE "PaymentMethod" SET "isEnabled" = false WHERE "name" = 'UPI';

COMMIT;
