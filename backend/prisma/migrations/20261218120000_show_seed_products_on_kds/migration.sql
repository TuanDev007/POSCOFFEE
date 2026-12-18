-- These seeded products were hidden from both kitchen and service screens.
-- Keep their existing catalog rows and make them visible to staff workflows.
UPDATE "Product"
SET "showOnKds" = TRUE
WHERE lower("name") IN (
  'lassi xoài',
  'mango lassi',
  'nước ép cam tươi',
  'nước ép cam',
  'orange juice',
  'bánh sữa gulab jamun',
  'gulab jamun'
);
