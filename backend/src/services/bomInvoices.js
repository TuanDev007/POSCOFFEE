const MAX_FILE_BYTES = 2 * 1024 * 1024;
const fileTypes = {
  'image/jpeg': Buffer.from([0xff, 0xd8, 0xff]),
  'image/png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'application/pdf': Buffer.from('%PDF-'),
};

function remaining(invoice) {
  return invoice.total - invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
}

function dateValue(value, requireValue) {
  requireValue(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value),
  'Ngày hóa đơn hoặc hạn thanh toán không hợp lệ.');
  return value;
}

function money(value, num, requireValue, min = 0) {
  const result = num(value, min);
  requireValue(Number.isInteger(result), 'Số tiền phải là số nguyên theo đơn vị đồng.');
  return result;
}

function attachment(input, str, requireValue) {
  if (!input) return undefined;
  const { name, mime, base64 } = input;
  requireValue(typeof base64 === 'string' && base64.length <= 4 * Math.ceil(MAX_FILE_BYTES / 3)
    && /^[A-Za-z0-9+/]+={0,2}$/.test(base64), 'Tệp đính kèm vượt 2 MB hoặc không hợp lệ.');
  const content = Buffer.from(base64, 'base64');
  const prefix = Object.hasOwn(fileTypes, mime) && fileTypes[mime];
  requireValue(prefix && content.length <= MAX_FILE_BYTES && content.subarray(0, prefix.length).equals(prefix),
    'Chỉ hỗ trợ ảnh PNG, JPEG và PDF tối đa 2 MB.');
  const safeName = str(name, 180).replace(/[\\/:\x00-\x1f]/g, '_');
  requireValue(safeName, 'Tệp đính kèm cần có tên.');
  return { name: safeName, mime, content };
}

const { mapMovement } = require('./inventoryStore');

async function getReceipts(db, org, ids) {
  const rows = await db.stockMovement.findMany({
    where: { organizationId: org, kind: 'IN', eventId: { in: ids } },
  });
  return rows.map(mapMovement);
}

async function write(db, b, action, r, { num, str, requireValue, find, round, uuid }) {
  const invoices = b.invoices ??= [];
  if (action === 'invoiceCreate') {
    const supplier = find(b.suppliers, r.supplierId);
    const number = str(r.number, 80);
    requireValue(number && !invoices.some(i => i.supplierId === supplier.id && i.number.toLowerCase() === number.toLowerCase()),
      'Số hóa đơn bị trùng hoặc chưa nhập.', 409);
    const issuedOn = dateValue(r.issuedOn, requireValue);
    const dueOn = dateValue(r.dueOn, requireValue);
    requireValue(dueOn >= issuedOn && issuedOn <= b.date, 'Ngày lập hóa đơn hoặc hạn thanh toán không hợp lệ.');
    requireValue(Array.isArray(r.lines) && r.lines.length > 0 && r.lines.length <= 100, 'Cần từ 1 đến 100 dòng phiếu nhập.');
    const ids = r.lines.map(line => str(line?.receiptId));
    const occupied = new Set(invoices.flatMap(invoice => invoice.lines.map(line => line.receiptId)));
    requireValue(new Set(ids).size === ids.length && !ids.some(id => occupied.has(id)),
      'Có dòng phiếu nhập đã được liên kết với hóa đơn.', 409);
    const receipts = new Map((await getReceipts(db, b.org, ids)).map(row => [row.id, row]));
    const lines = r.lines.map(line => {
      const received = receipts.get(line.receiptId);
      requireValue(received && received.supplierId === supplier.id, 'Phiếu nhập không thuộc nhà cung cấp này.', 409);
      const material = find(b.materials, received.materialId);
      const qty = num(line.qty, 0.000001);
      const unitCost = num(line.unitCost);
      const amount = Math.round(qty * unitCost);
      requireValue(Number.isSafeInteger(amount), 'Giá trị một dòng quá lớn.');
      return { receiptId: received.id, receiptDate: received.date, materialId: material.id,
        qty, unitCost, amount, unit: material.unit, receivedQty: received.qty, receivedUnitCost: received.cost };
    });
    const extra = money(r.extra ?? 0, num, requireValue);
    const total = lines.reduce((sum, line) => sum + line.amount, extra);
    requireValue(Number.isSafeInteger(total) && total > 0, 'Tổng tiền hóa đơn không hợp lệ.');
    const invoice = { id: uuid(), supplierId: supplier.id, number, issuedOn, dueOn, total, extra, lines,
      note: str(r.note, 1000), extractedText: str(r.extractedText, 5000), status: 'PENDING', payments: [], actor: b.actor };
    const file = attachment(r.file, str, requireValue);
    if (file) {
      await db.$executeRaw`INSERT INTO "BomInvoiceFile" ("id","organizationId","name","mime","content")
        VALUES (${invoice.id},${b.org},${file.name},${file.mime},${file.content})`;
      invoice.fileName = file.name;
    }
    invoices.unshift(invoice);
    return;
  }
  const invoice = find(invoices, r.id);
  if (action === 'invoiceReconcile') {
    requireValue(invoice.status === 'PENDING', 'Hóa đơn đã được đối soát.', 409);
    const variance = invoice.lines.some(line => round(line.qty - line.receivedQty) !== 0
      || round(line.unitCost - line.receivedUnitCost) !== 0);
    const note = str(r.note, 1000);
    requireValue(!variance || note, 'Ghi lý do xác nhận chênh lệch số lượng hoặc đơn giá.');
    invoice.status = 'RECONCILED';
    invoice.reconciled = { note, by: b.actor, at: new Date().toISOString() };
  } else if (action === 'invoicePay') {
    requireValue(invoice.status === 'RECONCILED', 'Cần đối soát hóa đơn trước khi ghi thanh toán.', 409);
    const amount = money(r.amount, num, requireValue, 1);
    const id = str(r.paymentId, 100);
    requireValue(id, 'Thiếu mã giao dịch thanh toán.');
    const existing = invoice.payments.find(payment => payment.id === id);
    if (existing) {
      requireValue(existing.amount === amount, 'Lần gửi trước đã ghi nhận số tiền khác. Hãy tải lại hóa đơn.', 409);
      return;
    }
    requireValue(amount <= remaining(invoice), 'Số tiền vượt công nợ còn lại.', 409);
    invoice.payments.push({ id, amount, at: new Date().toISOString(), by: b.actor, note: str(r.note, 300) });
  } else if (action === 'invoiceRemove') {
    requireValue(invoice.status === 'PENDING', 'Chỉ có thể xóa hóa đơn đang chờ đối soát.', 409);
    if (invoice.fileName) await db.$executeRaw`DELETE FROM "BomInvoiceFile" WHERE id=${invoice.id} AND "organizationId"=${b.org}`;
    b.invoices = invoices.filter(row => row.id !== invoice.id);
  } else requireValue(false, 'Thao tác hóa đơn không hợp lệ.');
}

async function report(db, b) {
  const receiptRows = await db.stockMovement.findMany({
    where: { organizationId: b.org, kind: 'IN', supplierId: { not: null } },
    orderBy: [{ date: 'desc' }, { id: 'desc' }],
  });
  const receipts = receiptRows.map(mapMovement);
  const linked = new Set();
  const balances = new Map();
  const invoices = (b.invoices || []).map(invoice => {
    for (const line of invoice.lines) linked.add(line.receiptId);
    const balance = remaining(invoice);
    const overdue = invoice.status === 'RECONCILED' && balance > 0 && invoice.dueOn < b.date;
    if (invoice.status === 'RECONCILED' && balance > 0) {
      const supplier = balances.get(invoice.supplierId) || { supplierId: invoice.supplierId, balance: 0, overdue: 0 };
      supplier.balance += balance;
      if (overdue) supplier.overdue += balance;
      balances.set(invoice.supplierId, supplier);
    }
    return { ...invoice, balance, overdue };
  });
  return {
    invoices, balances: [...balances.values()],
    receipts: receipts.filter(row => !linked.has(row.id)),
  };
}

async function file(req, res, next) {
  const db = require('../models/db');
  try {
    const [row] = await db.$queryRaw`SELECT name,mime,content FROM "BomInvoiceFile"
      WHERE id=${req.params.id} AND "organizationId"=${req.user.organizationId}`;
    if (!row) return res.sendStatus(404);
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    res.attachment(row.name).type(row.mime).send(Buffer.from(row.content));
  } catch (error) {
    next(error);
  }
}

module.exports = { write, report, file };
