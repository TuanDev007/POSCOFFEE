const { PrismaClient } = require('@prisma/client');

const round = n => Math.round(Number(n || 0) * 1e6) / 1e6;
const toDate = value => (value ? new Date(value) : null);

function check(ok, msg) {
  if (!ok) throw new Error(`INVARIANT FAILED: ${msg}`);
}

async function migrateOrg(tx, orgId, data, dryRun) {
  const suppliers = data.suppliers || [];
  const materials = data.materials || [];
  const recipes = data.recipes || [];
  const drafts = data.drafts || [];
  const reviews = data.reviews || [];
  const invoices = data.invoices || [];

  const counts = {
    suppliers: 0,
    materials: 0,
    lots: 0,
    recipes: 0,
    recipeLines: 0,
    drafts: 0,
    draftLines: 0,
    reviews: 0,
    invoices: 0,
    invoiceLines: 0,
    invoicePayments: 0,
    stockOrders: 0,
    stockOrderItems: 0,
    movements: 0,
  };

  // 1. Suppliers
  for (const s of suppliers) {
    await tx.supplier.upsert({
      where: { id: s.id },
      update: {
        name: s.name,
        phone: s.phone || '',
        address: s.address || '',
      },
      create: {
        id: s.id,
        organizationId: orgId,
        name: s.name,
        phone: s.phone || '',
        address: s.address || '',
      },
    });
    counts.suppliers++;
  }

  // 2. Materials & Lots
  const supplierIds = new Set(suppliers.map(s => s.id));
  for (const m of materials) {
    const supplierId = m.supplierId && supplierIds.has(m.supplierId) ? m.supplierId : null;
    await tx.material.upsert({
      where: { id: m.id },
      update: {
        code: m.code || `NVL-${m.id.slice(0, 6).toUpperCase()}`,
        name: m.name,
        unit: m.unit,
        buyUnit: m.buyUnit || m.unit,
        factor: round(m.factor ?? 1),
        min: round(m.min ?? 0),
        cost: round(m.cost ?? 0),
        category: m.category || '',
        location: m.location || '',
        allergens: m.allergens || '',
        image: m.image || '',
        supplierId,
      },
      create: {
        id: m.id,
        organizationId: orgId,
        code: m.code || `NVL-${m.id.slice(0, 6).toUpperCase()}`,
        name: m.name,
        unit: m.unit,
        buyUnit: m.buyUnit || m.unit,
        factor: round(m.factor ?? 1),
        min: round(m.min ?? 0),
        cost: round(m.cost ?? 0),
        category: m.category || '',
        location: m.location || '',
        allergens: m.allergens || '',
        image: m.image || '',
        supplierId,
      },
    });
    counts.materials++;

    for (const l of m.lots || []) {
      const lotSupplierId = l.supplierId && supplierIds.has(l.supplierId) ? l.supplierId : null;
      await tx.materialLot.upsert({
        where: { id: l.id },
        update: {
          supplierId: lotSupplierId,
          code: l.code || l.id.slice(0, 8),
          qty: round(l.qty ?? 0),
          reserved: round(l.reserved ?? 0),
          cost: round(l.cost ?? m.cost ?? 0),
          expiry: l.expiry || '',
        },
        create: {
          id: l.id,
          organizationId: orgId,
          materialId: m.id,
          supplierId: lotSupplierId,
          code: l.code || l.id.slice(0, 8),
          qty: round(l.qty ?? 0),
          reserved: round(l.reserved ?? 0),
          cost: round(l.cost ?? m.cost ?? 0),
          expiry: l.expiry || '',
        },
      });
      counts.lots++;
    }
  }

  // 3. Recipes & Lines
  for (const r of recipes) {
    await tx.recipe.upsert({
      where: { id: r.id },
      update: {
        productId: r.productId || null,
        materialId: r.materialId || null,
        variant: r.variant || '',
        version: r.version || 1,
        active: Boolean(r.active),
        batchYield: round(r.batchYield ?? 1),
        lossPercent: round(r.lossPercent ?? 0),
        targetPercent: r.targetPercent != null ? round(r.targetPercent) : null,
        actor: r.actor || '',
        createdAt: toDate(r.date) || new Date(),
      },
      create: {
        id: r.id,
        organizationId: orgId,
        productId: r.productId || null,
        materialId: r.materialId || null,
        variant: r.variant || '',
        version: r.version || 1,
        active: Boolean(r.active),
        batchYield: round(r.batchYield ?? 1),
        lossPercent: round(r.lossPercent ?? 0),
        targetPercent: r.targetPercent != null ? round(r.targetPercent) : null,
        actor: r.actor || '',
        createdAt: toDate(r.date) || new Date(),
      },
    });
    counts.recipes++;

    for (const line of r.lines || []) {
      await tx.recipeLine.upsert({
        where: { recipeId_materialId: { recipeId: r.id, materialId: line.materialId } },
        update: { qty: round(line.qty) },
        create: { recipeId: r.id, materialId: line.materialId, qty: round(line.qty) },
      });
      counts.recipeLines++;
    }
  }

  // 4. Drafts & Lines
  for (const d of drafts) {
    const saved = await tx.recipeDraft.upsert({
      where: { organizationId_productId: { organizationId: orgId, productId: d.productId } },
      update: { revision: d.revision || 1 },
      create: { organizationId: orgId, productId: d.productId, revision: d.revision || 1 },
    });
    await tx.recipeDraftLine.deleteMany({ where: { draftId: saved.id } });
    for (const line of d.lines || []) {
      await tx.recipeDraftLine.create({
        data: { draftId: saved.id, name: line.name, unit: line.unit, qty: round(line.qty) },
      });
      counts.draftLines++;
    }
    counts.drafts++;
  }

  // 5. StockCountReviews
  for (const rv of reviews) {
    await tx.stockCountReview.upsert({
      where: { id: rv.id },
      update: {
        status: rv.status,
        note: rv.note ?? null,
        reviewer: rv.reviewer ?? null,
        reviewerId: rv.reviewerId ?? null,
        reviewedAt: toDate(rv.reviewedAt),
        lossValue: BigInt(Math.round(rv.lossValue || 0)),
      },
      create: {
        id: rv.id,
        organizationId: orgId,
        materialId: rv.materialId,
        lotId: rv.lotId || null,
        lotCode: rv.lot || null,
        materialName: rv.name,
        unit: rv.unit,
        expected: round(rv.expected),
        actual: round(rv.actual),
        delta: round(rv.delta),
        lossValue: BigInt(Math.round(rv.lossValue || 0)),
        reason: rv.reason || '',
        actor: rv.actor || '',
        userId: rv.userId,
        sessionId: rv.sessionId || null,
        status: rv.status || 'pending',
        note: rv.note ?? null,
        reviewer: rv.reviewer ?? null,
        reviewerId: rv.reviewerId ?? null,
        createdAt: toDate(rv.date) || new Date(),
        reviewedAt: toDate(rv.reviewedAt),
      },
    });
    counts.reviews++;
  }

  // 6. SupplierInvoices, Lines & Payments
  for (const inv of invoices) {
    const fileRow = inv.fileName
      ? await tx.bomInvoiceFile.findFirst({ where: { id: inv.id, organizationId: orgId }, select: { id: true } })
      : null;
    await tx.supplierInvoice.upsert({
      where: { id: inv.id },
      update: {
        status: inv.status,
        reconciledBy: inv.reconciled?.by ?? null,
        reconciledNote: inv.reconciled?.note ?? null,
        reconciledAt: toDate(inv.reconciled?.at),
        fileName: inv.fileName ?? null,
        fileId: fileRow?.id ?? null,
      },
      create: {
        id: inv.id,
        organizationId: orgId,
        supplierId: inv.supplierId,
        number: inv.number,
        issuedOn: inv.issuedOn,
        dueOn: inv.dueOn,
        extra: BigInt(Math.round(inv.extra || 0)),
        total: BigInt(Math.round(inv.total)),
        note: inv.note || '',
        extractedText: inv.extractedText || '',
        status: inv.status || 'PENDING',
        fileName: inv.fileName ?? null,
        fileId: fileRow?.id ?? null,
        actor: inv.actor || '',
        reconciledBy: inv.reconciled?.by ?? null,
        reconciledNote: inv.reconciled?.note ?? null,
        reconciledAt: toDate(inv.reconciled?.at),
      },
    });
    counts.invoices++;

    for (const line of inv.lines || []) {
      await tx.supplierInvoiceLine.upsert({
        where: { receiptId: line.receiptId },
        update: {},
        create: {
          invoiceId: inv.id,
          receiptId: line.receiptId,
          receiptDate: toDate(line.receiptDate) || new Date(),
          materialId: line.materialId,
          unit: line.unit,
          qty: round(line.qty),
          unitCost: round(line.unitCost),
          amount: BigInt(Math.round(line.amount)),
          receivedQty: round(line.receivedQty),
          receivedUnitCost: round(line.receivedUnitCost),
        },
      });
      counts.invoiceLines++;
    }

    for (const pay of inv.payments || []) {
      await tx.supplierInvoicePayment.upsert({
        where: { id: pay.id },
        update: {},
        create: {
          id: pay.id,
          invoiceId: inv.id,
          amount: BigInt(Math.round(pay.amount)),
          by: pay.by || '',
          note: pay.note || '',
          paidAt: toDate(pay.at) || new Date(),
        },
      });
      counts.invoicePayments++;
    }
  }

  // 7. StockOrders (backfill relational columns + child items)
  const stockOrders = await tx.$queryRaw`
    SELECT "orderId", data FROM "StockOrder" WHERE "organizationId" = ${orgId}
  `;
  for (const row of stockOrders) {
    const payload = row.data || {};
    await tx.stockOrder.update({
      where: { orderId: row.orderId },
      data: {
        state: payload.state || null,
        paidAt: toDate(payload.paidAt),
      },
    });
    await tx.stockOrderItem.deleteMany({ where: { orderId: row.orderId } });
    for (const item of payload.items || []) {
      const savedItem = await tx.stockOrderItem.create({
        data: {
          orderId: row.orderId,
          productId: item.productId,
          variant: item.variant || '',
          recipeId: item.recipeId,
          qty: round(item.qty),
          gross: BigInt(Math.round(item.gross || 0)),
          revenue: item.revenue != null ? BigInt(Math.round(item.revenue)) : null,
          cost: item.cost != null ? round(item.cost) : null,
          recipeLines: {
            create: (item.lines || []).map(l => ({
              materialId: l.materialId,
              qty: round(l.qty),
            })),
          },
          picks: {
            create: (item.picks || []).map(p => ({
              materialId: p.materialId,
              lotId: p.lotId,
              qty: round(p.qty),
              cost: p.cost != null ? round(p.cost) : null,
            })),
          },
        },
      });
      if (savedItem) counts.stockOrderItems++;
    }
    counts.stockOrders++;
  }

  // 8. StockMovements (backfill relational columns from data JSON)
  const movementResult = await tx.$executeRaw`
    UPDATE "StockMovement"
    SET
      "eventId"    = COALESCE("eventId", NULLIF(data->>'id', '')),
      "materialId" = COALESCE("materialId", NULLIF(data->>'materialId', '')),
      "lotId"      = COALESCE("lotId", NULLIF(data->>'lotId', '')),
      "lotCode"    = COALESCE("lotCode", data->>'lot'),
      "supplierId" = COALESCE("supplierId", NULLIF(data->>'supplierId', '')),
      "orderId"    = COALESCE("orderId", NULLIF(data->>'orderId', '')),
      "reviewId"   = COALESCE("reviewId", NULLIF(data->>'reviewId', '')),
      "sessionId"  = COALESCE("sessionId", NULLIF(data->>'sessionId', '')),
      "kind"       = COALESCE("kind", NULLIF(data->>'kind', '')),
      "qty"        = COALESCE("qty", NULLIF(data->>'qty', '')::numeric(18,6)),
      "cost"       = COALESCE("cost", NULLIF(data->>'cost', '')::numeric(18,4)),
      "reason"     = COALESCE("reason", data->>'reason'),
      "actor"      = COALESCE("actor", data->>'actor')
    WHERE "organizationId" = ${orgId} AND data IS NOT NULL
  `;
  counts.movements = Number(movementResult);

  // 9. Invariant verification against source JSON
  const [dbMat, dbRec, dbActiveRec, dbLotAgg, dbMovCount] = await Promise.all([
    tx.material.count({ where: { organizationId: orgId } }),
    tx.recipe.count({ where: { organizationId: orgId } }),
    tx.recipe.count({ where: { organizationId: orgId, active: true } }),
    tx.materialLot.aggregate({
      where: { organizationId: orgId },
      _sum: { qty: true, reserved: true },
      _count: { id: true },
    }),
    tx.stockMovement.count({ where: { organizationId: orgId, kind: { not: null } } }),
  ]);

  const srcLots = materials.flatMap(m => m.lots || []);
  const srcQty = round(srcLots.reduce((s, l) => s + Number(l.qty || 0), 0));
  const srcReserved = round(srcLots.reduce((s, l) => s + Number(l.reserved || 0), 0));
  const srcActiveRec = recipes.filter(r => r.active).length;

  const totalMovRows = await tx.stockMovement.count({ where: { organizationId: orgId } });

  check(dbMat === materials.length, `materials ${dbMat} !== ${materials.length}`);
  check(dbRec === recipes.length, `recipes ${dbRec} !== ${recipes.length}`);
  check(dbActiveRec === srcActiveRec, `activeRecipes ${dbActiveRec} !== ${srcActiveRec}`);
  check(dbLotAgg._count.id === srcLots.length, `lots ${dbLotAgg._count.id} !== ${srcLots.length}`);
  check(round(dbLotAgg._sum.qty || 0) === srcQty, `lot qty sum ${dbLotAgg._sum.qty} !== ${srcQty}`);
  check(round(dbLotAgg._sum.reserved || 0) === srcReserved, `lot reserved sum ${dbLotAgg._sum.reserved} !== ${srcReserved}`);
  check(dbMovCount === totalMovRows, `backfilled movements ${dbMovCount} !== ${totalMovRows}`);

  if (dryRun) {
    throw Object.assign(new Error('DRY_RUN_ROLLBACK'), { counts });
  }
  return counts;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const prisma = new PrismaClient();
  try {
    const books = await prisma.$queryRaw`SELECT "organizationId", data FROM "StockBook"`;
    console.log(`Found ${books.length} StockBook organization(s). dryRun=${dryRun}`);
    for (const book of books) {
      try {
        const counts = await prisma.$transaction(
          tx => migrateOrg(tx, book.organizationId, book.data || {}, dryRun),
          { timeout: 120000 }
        );
        console.log(`OK org=${book.organizationId}`, counts);
      } catch (err) {
        if (err.message === 'DRY_RUN_ROLLBACK') {
          console.log(`DRY-RUN OK (rolled back) org=${book.organizationId}`, err.counts);
        } else {
          throw err;
        }
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { migrateOrg };
