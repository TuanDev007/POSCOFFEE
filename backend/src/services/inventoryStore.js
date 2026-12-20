const round = n => Math.round(Number(n || 0) * 1e6) / 1e6;
const toNum = (v, fallback = 0) => (v == null ? fallback : Number(v));
const toDate = v => (v ? new Date(v) : null);

function mapLot(l) {
  return {
    id: l.id,
    code: l.code,
    qty: toNum(l.qty),
    reserved: toNum(l.reserved),
    cost: toNum(l.cost),
    expiry: l.expiry || '',
    supplierId: l.supplierId || null,
  };
}

function mapMaterial(m) {
  const lots = (m.lots || []).map(mapLot)
    .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));
  return {
    id: m.id,
    code: m.code,
    name: m.name,
    unit: m.unit,
    buyUnit: m.buyUnit,
    factor: toNum(m.factor, 1),
    min: toNum(m.min),
    cost: toNum(m.cost),
    category: m.category || '',
    location: m.location || '',
    allergens: m.allergens || '',
    image: m.image || '',
    supplierId: m.supplierId || null,
    lots,
  };
}

function mapRecipe(r) {
  return {
    id: r.id,
    productId: r.productId || null,
    materialId: r.materialId || null,
    variant: r.variant || '',
    version: r.version,
    active: r.active,
    batchYield: toNum(r.batchYield, 1),
    lossPercent: toNum(r.lossPercent, 0),
    targetPercent: r.targetPercent == null ? undefined : toNum(r.targetPercent),
    actor: r.actor || '',
    date: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt,
    lines: (r.lines || []).map(l => ({ materialId: l.materialId, qty: toNum(l.qty) })),
  };
}

function mapReview(rv) {
  return {
    id: rv.id,
    materialId: rv.materialId,
    name: rv.materialName,
    unit: rv.unit,
    lotId: rv.lotId || undefined,
    lot: rv.lotCode || undefined,
    expected: toNum(rv.expected),
    actual: toNum(rv.actual),
    delta: toNum(rv.delta),
    lossValue: Number(rv.lossValue || 0),
    reason: rv.reason || '',
    actor: rv.actor || '',
    userId: rv.userId,
    date: rv.createdAt instanceof Date ? rv.createdAt.toISOString() : rv.createdAt,
    sessionId: rv.sessionId || null,
    status: rv.status,
    note: rv.note ?? undefined,
    reviewer: rv.reviewer ?? undefined,
    reviewerId: rv.reviewerId ?? undefined,
    reviewedAt: rv.reviewedAt instanceof Date ? rv.reviewedAt.toISOString() : rv.reviewedAt ?? undefined,
  };
}

function mapInvoice(inv) {
  return {
    id: inv.id,
    supplierId: inv.supplierId,
    number: inv.number,
    issuedOn: inv.issuedOn,
    dueOn: inv.dueOn,
    extra: Number(inv.extra || 0),
    total: Number(inv.total || 0),
    note: inv.note || '',
    extractedText: inv.extractedText || '',
    status: inv.status,
    fileName: inv.fileName ?? undefined,
    actor: inv.actor || '',
    reconciled: inv.reconciledAt ? {
      by: inv.reconciledBy || '',
      note: inv.reconciledNote || '',
      at: inv.reconciledAt.toISOString(),
    } : undefined,
    lines: (inv.lines || []).map(l => ({
      receiptId: l.receiptId,
      receiptDate: l.receiptDate instanceof Date ? l.receiptDate.toISOString() : l.receiptDate,
      materialId: l.materialId,
      unit: l.unit,
      qty: toNum(l.qty),
      unitCost: toNum(l.unitCost),
      amount: Number(l.amount || 0),
      receivedQty: toNum(l.receivedQty),
      receivedUnitCost: toNum(l.receivedUnitCost),
    })),
    payments: (inv.payments || []).map(p => ({
      id: p.id,
      amount: Number(p.amount || 0),
      by: p.by || '',
      note: p.note || '',
      at: p.paidAt instanceof Date ? p.paidAt.toISOString() : p.paidAt,
    })),
  };
}

function mapMovement(row) {
  return {
    id: row.eventId || String(row.id),
    materialId: row.materialId || row.data?.materialId,
    lot: row.lotCode ?? row.data?.lot ?? '',
    lotId: row.lotId || row.data?.lotId || null,
    supplierId: row.supplierId || row.data?.supplierId || null,
    kind: row.kind || row.data?.kind,
    qty: row.qty != null ? toNum(row.qty) : toNum(row.data?.qty),
    cost: row.cost != null ? toNum(row.cost) : toNum(row.data?.cost),
    reason: row.reason ?? row.data?.reason ?? '',
    actor: row.actor ?? row.data?.actor ?? '',
    orderId: row.orderId || row.data?.orderId || undefined,
    reviewId: row.reviewId || row.data?.reviewId || undefined,
    sessionId: row.sessionId || row.data?.sessionId || undefined,
    date: row.date instanceof Date ? row.date.toISOString() : row.date,
  };
}

function mapStockOrder(row) {
  if (!row) return null;
  if (!row.items?.length && row.data) return row.data;
  return {
    state: row.state,
    paidAt: row.paidAt instanceof Date ? row.paidAt.toISOString() : row.paidAt ?? undefined,
    items: (row.items || []).map(it => ({
      productId: it.productId,
      variant: it.variant || '',
      recipeId: it.recipeId,
      qty: toNum(it.qty),
      gross: Number(it.gross || 0),
      revenue: it.revenue != null ? Number(it.revenue) : undefined,
      cost: it.cost != null ? toNum(it.cost) : undefined,
      lines: (it.recipeLines || []).map(l => ({ materialId: l.materialId, qty: toNum(l.qty) })),
      picks: (it.picks || []).map(p => ({
        materialId: p.materialId,
        lotId: p.lotId,
        qty: toNum(p.qty),
        cost: p.cost != null ? toNum(p.cost) : undefined,
      })),
    })),
  };
}

async function lockMaterials(tx, org, materialIds) {
  const unique = [...new Set(materialIds.filter(Boolean))].sort();
  if (!unique.length) return;
  await tx.$queryRaw`
    SELECT id FROM "Material"
    WHERE "organizationId" = ${org} AND id = ANY(${unique}::text[])
    ORDER BY id FOR UPDATE
  `;
  await tx.$queryRaw`
    SELECT id FROM "MaterialLot"
    WHERE "organizationId" = ${org} AND "materialId" = ANY(${unique}::text[])
    ORDER BY id FOR UPDATE
  `;
}

async function readBook(db, org, options = {}) {
  const { includeExtras = true } = options;
  const [suppliers, materials, recipes, drafts, reviews, invoices] = await Promise.all([
    db.supplier.findMany({ where: { organizationId: org }, orderBy: { name: 'asc' } }),
    db.material.findMany({
      where: { organizationId: org },
      include: { lots: true },
      orderBy: { name: 'asc' },
    }),
    db.recipe.findMany({
      where: { organizationId: org },
      include: { lines: true },
      orderBy: [{ createdAt: 'desc' }, { version: 'desc' }],
    }),
    includeExtras
      ? db.recipeDraft.findMany({ where: { organizationId: org }, include: { lines: true } })
      : Promise.resolve([]),
    includeExtras
      ? db.stockCountReview.findMany({ where: { organizationId: org }, orderBy: { createdAt: 'desc' } })
      : Promise.resolve([]),
    includeExtras
      ? db.supplierInvoice.findMany({
          where: { organizationId: org },
          include: { lines: true, payments: { orderBy: { paidAt: 'asc' } } },
          orderBy: { createdAt: 'desc' },
        })
      : Promise.resolve([]),
  ]);

  const mapped = {
    suppliers: suppliers.map(s => ({ id: s.id, name: s.name, phone: s.phone || '', address: s.address || '' })),
    materials: materials.map(mapMaterial),
    recipes: recipes.map(mapRecipe),
    drafts: drafts.map(d => ({
      productId: d.productId,
      revision: d.revision,
      lines: d.lines.map(l => ({ name: l.name, unit: l.unit, qty: toNum(l.qty) })),
    })),
    reviews: reviews.map(mapReview),
    invoices: invoices.map(mapInvoice),
  };

  // Keep a lightweight baseline snapshot so saveBook only writes changed rows.
  const baseline = {
    materials: new Map(mapped.materials.map(m => [m.id, JSON.stringify(m)])),
    suppliers: new Map(mapped.suppliers.map(s => [s.id, JSON.stringify(s)])),
    recipes: new Map(mapped.recipes.map(r => [r.id, JSON.stringify(r)])),
    drafts: new Map(mapped.drafts.map(d => [d.productId, JSON.stringify(d)])),
    reviews: new Map(mapped.reviews.map(rv => [rv.id, JSON.stringify(rv)])),
    invoices: new Map(mapped.invoices.map(i => [i.id, JSON.stringify(i)])),
    includeExtras,
  };

  return { ...mapped, _baseline: baseline };
}

async function insertMovements(tx, org, log) {
  if (!log.length) return;
  await tx.stockMovement.createMany({
    data: log.map(entry => ({
      eventId: entry.id,
      organizationId: org,
      materialId: entry.materialId || null,
      lotId: entry.lotId || null,
      lotCode: entry.lot || '',
      supplierId: entry.supplierId || null,
      orderId: entry.orderId || null,
      reviewId: entry.reviewId || null,
      sessionId: entry.sessionId || null,
      kind: entry.kind,
      qty: round(entry.qty),
      cost: round(entry.cost),
      reason: entry.reason || '',
      actor: entry.actor || '',
      data: entry,
    })),
  });
}

async function saveBook(tx, b) {
  const org = b.org;
  const base = b._baseline;

  // 1. Suppliers (changed or new)
  for (const s of b.suppliers) {
    const snap = JSON.stringify(s);
    if (base?.suppliers.get(s.id) === snap) continue;
    await tx.supplier.upsert({
      where: { id: s.id },
      update: { name: s.name, phone: s.phone || '', address: s.address || '' },
      create: { id: s.id, organizationId: org, name: s.name, phone: s.phone || '', address: s.address || '' },
    });
  }

  // 2. Materials & Lots (changed or new only)
  for (const m of b.materials) {
    const snap = JSON.stringify(m);
    if (base?.materials.get(m.id) === snap) continue;
    const prev = base?.materials.has(m.id) ? JSON.parse(base.materials.get(m.id)) : null;
    await tx.material.upsert({
      where: { id: m.id },
      update: {
        code: m.code,
        name: m.name,
        unit: m.unit,
        buyUnit: m.buyUnit,
        factor: round(m.factor),
        min: round(m.min),
        cost: round(m.cost),
        category: m.category || '',
        location: m.location || '',
        allergens: m.allergens || '',
        image: m.image || '',
        supplierId: m.supplierId || null,
      },
      create: {
        id: m.id,
        organizationId: org,
        code: m.code,
        name: m.name,
        unit: m.unit,
        buyUnit: m.buyUnit,
        factor: round(m.factor),
        min: round(m.min),
        cost: round(m.cost),
        category: m.category || '',
        location: m.location || '',
        allergens: m.allergens || '',
        image: m.image || '',
        supplierId: m.supplierId || null,
      },
    });
    const prevLots = new Map((prev?.lots || []).map(l => [l.id, JSON.stringify(l)]));
    for (const l of m.lots || []) {
      if (prevLots.get(l.id) === JSON.stringify(l)) continue;
      await tx.materialLot.upsert({
        where: { id: l.id },
        update: {
          supplierId: l.supplierId || null,
          code: l.code,
          qty: round(l.qty),
          reserved: round(l.reserved),
          cost: round(l.cost),
          expiry: l.expiry || '',
        },
        create: {
          id: l.id,
          organizationId: org,
          materialId: m.id,
          supplierId: l.supplierId || null,
          code: l.code,
          qty: round(l.qty),
          reserved: round(l.reserved),
          cost: round(l.cost),
          expiry: l.expiry || '',
        },
      });
    }
  }

  // 3. Recipes — deactivate modified old recipes BEFORE inserting new active ones (respects partial unique index).
  const changedRecipes = b.recipes.filter(r => base?.recipes.get(r.id) !== JSON.stringify(r));
  for (const r of changedRecipes.filter(x => !x.active)) {
    await tx.recipe.update({
      where: { id: r.id },
      data: {
        active: false,
        targetPercent: r.targetPercent != null ? round(r.targetPercent) : null,
      },
    });
  }
  for (const r of changedRecipes.filter(x => x.active)) {
    const exists = base?.recipes.has(r.id);
    if (exists) {
      await tx.recipe.update({
        where: { id: r.id },
        data: { targetPercent: r.targetPercent != null ? round(r.targetPercent) : null },
      });
    } else {
      await tx.recipe.create({
        data: {
          id: r.id,
          organizationId: org,
          productId: r.productId || null,
          materialId: r.materialId || null,
          variant: r.variant || '',
          version: r.version,
          active: true,
          batchYield: round(r.batchYield ?? 1),
          lossPercent: round(r.lossPercent ?? 0),
          targetPercent: r.targetPercent != null ? round(r.targetPercent) : null,
          actor: r.actor || '',
          createdAt: toDate(r.date) || new Date(),
          lines: {
            create: (r.lines || []).map(l => ({ materialId: l.materialId, qty: round(l.qty) })),
          },
        },
      });
    }
  }

  if (base?.includeExtras !== false) {
    // 4. Drafts
    const currentDraftIds = new Set(b.drafts.map(d => d.productId));
    for (const productId of base?.drafts.keys() || []) {
      if (!currentDraftIds.has(productId)) {
        await tx.recipeDraft.deleteMany({ where: { organizationId: org, productId } });
      }
    }
    for (const d of b.drafts) {
      if (base?.drafts.get(d.productId) === JSON.stringify(d)) continue;
      const saved = await tx.recipeDraft.upsert({
        where: { organizationId_productId: { organizationId: org, productId: d.productId } },
        update: { revision: d.revision },
        create: { organizationId: org, productId: d.productId, revision: d.revision },
      });
      await tx.recipeDraftLine.deleteMany({ where: { draftId: saved.id } });
      await tx.recipeDraftLine.createMany({
        data: d.lines.map(l => ({ draftId: saved.id, name: l.name, unit: l.unit, qty: round(l.qty) })),
      });
    }

    // 5. StockCountReviews
    for (const rv of b.reviews) {
      if (base?.reviews.get(rv.id) === JSON.stringify(rv)) continue;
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
          organizationId: org,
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
    }

    // 6. SupplierInvoices
    const currentInvIds = new Set(b.invoices.map(i => i.id));
    for (const id of base?.invoices.keys() || []) {
      if (!currentInvIds.has(id)) {
        await tx.supplierInvoice.deleteMany({ where: { id, organizationId: org } });
      }
    }
    for (const inv of b.invoices) {
      if (base?.invoices.get(inv.id) === JSON.stringify(inv)) continue;
      const exists = base?.invoices.has(inv.id);
      if (!exists) {
        await tx.supplierInvoice.create({
          data: {
            id: inv.id,
            organizationId: org,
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
            fileId: inv.fileName ? inv.id : null,
            actor: inv.actor || '',
            reconciledBy: inv.reconciled?.by ?? null,
            reconciledNote: inv.reconciled?.note ?? null,
            reconciledAt: toDate(inv.reconciled?.at),
            lines: {
              create: (inv.lines || []).map(l => ({
                receiptId: l.receiptId,
                receiptDate: toDate(l.receiptDate) || new Date(),
                materialId: l.materialId,
                unit: l.unit,
                qty: round(l.qty),
                unitCost: round(l.unitCost),
                amount: BigInt(Math.round(l.amount)),
                receivedQty: round(l.receivedQty),
                receivedUnitCost: round(l.receivedUnitCost),
              })),
            },
          },
        });
      } else {
        await tx.supplierInvoice.update({
          where: { id: inv.id },
          data: {
            status: inv.status,
            reconciledBy: inv.reconciled?.by ?? null,
            reconciledNote: inv.reconciled?.note ?? null,
            reconciledAt: toDate(inv.reconciled?.at),
          },
        });
      }
      for (const p of inv.payments || []) {
        await tx.supplierInvoicePayment.upsert({
          where: { id: p.id },
          update: {},
          create: {
            id: p.id,
            invoiceId: inv.id,
            amount: BigInt(Math.round(p.amount)),
            by: p.by || '',
            note: p.note || '',
            paidAt: toDate(p.at) || new Date(),
          },
        });
      }
    }
  }

  // 7. Append StockMovements
  await insertMovements(tx, org, b.log);
}

async function readStockOrder(db, org, orderId) {
  if (!orderId) return null;
  const row = await db.stockOrder.findFirst({
    where: { organizationId: org, orderId },
    include: { items: { include: { recipeLines: true, picks: true } } },
  });
  return mapStockOrder(row);
}

async function saveStockOrder(tx, org, orderId, next) {
  await tx.stockOrder.upsert({
    where: { orderId },
    update: {
      state: next.state,
      paidAt: toDate(next.paidAt),
      data: next,
    },
    create: {
      orderId,
      organizationId: org,
      state: next.state,
      paidAt: toDate(next.paidAt),
      data: next,
    },
  });
  await tx.stockOrderItem.deleteMany({ where: { orderId } });
  for (const item of next.items || []) {
    await tx.stockOrderItem.create({
      data: {
        orderId,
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
  }
}

module.exports = {
  readBook,
  saveBook,
  lockMaterials,
  readStockOrder,
  saveStockOrder,
  mapMovement,
  mapStockOrder,
};
