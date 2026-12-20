const test = require('node:test');
const assert = require('node:assert/strict');
const { write, report } = require('./bomInvoices');

function setup(receipts = [{ date: new Date('2026-01-10'), eventId: 'line-1', kind: 'IN', supplierId: 's', materialId: 'milk', qty: 200, cost: 10 }]) {
  let id = 0;
  const b = { org: 'shop', actor: 'admin', date: '2026-01-20',
    suppliers: [{ id: 's' }, { id: 'other' }], materials: [{ id: 'milk', unit: 'ml', lots: [{ qty: 200 }] }] };
  const db = {
    stockMovement: {
      findMany: async ({ where }) => {
        assert.equal(where.organizationId, 'shop');
        return receipts;
      },
    },
    $executeRaw: async () => { throw new Error('unexpected write'); },
  };
  const h = { num: (v, min = 0) => { const n = Number(v); assert.ok(Number.isFinite(n) && n >= min); return n; },
    str: value => String(value ?? '').trim(), uuid: () => 'inv-' + ++id, round: n => Math.round(n * 1e6) / 1e6,
    requireValue: (ok, message) => { if (!ok) throw Error(message); },
    find: (rows, id) => { const row = rows.find(value => value.id === id); assert.ok(row); return row; } };
  const input = { supplierId: 's', number: 'HĐ1', issuedOn: '2026-01-10', dueOn: '2026-01-15',
    lines: [{ receiptId: 'line-1', qty: 200, unitCost: 10 }], extra: 200 };
  return { db, b, input, action: (action, body) => write(db, b, action, body, h) };
}

test('reconciliation and repeatable partial payments never mutate stock', async () => {
  const { db, b, input, action } = setup();
  await action('invoiceCreate', input);
  const { id } = b.invoices[0];
  await assert.rejects(action('invoicePay', { id, amount: 100, paymentId: 'p0' }), /Cần đối soát/);
  await assert.rejects(action('invoiceCreate', { ...input, number: 'HĐ2' }), /đã được liên kết/);
  await action('invoiceReconcile', { id });
  const p = { id, amount: 1000, paymentId: 'p1' };
  await action('invoicePay', p);
  await action('invoicePay', p);
  await assert.rejects(action('invoicePay', { id, amount: 1201, paymentId: 'p2' }), /vượt công nợ/);
  const data = await report(db, b);
  assert.deepEqual(data.balances, [{ supplierId: 's', balance: 1200, overdue: 1200 }]);
  assert.equal(data.receipts.length, 0);
  await action('invoicePay', { id, amount: 1200, paymentId: 'p2' });
  assert.equal((await report(db, b)).balances.length, 0);
  assert.equal(b.materials[0].lots[0].qty, 200);
});

test('validates dates, supplier, file signatures and mismatched receipt amounts', async () => {
  const { db, b, input, action } = setup();
  await assert.rejects(action('invoiceCreate', { ...input, dueOn: '2026-02-31' }), /không hợp lệ/);
  await assert.rejects(action('invoiceCreate', { ...input, supplierId: 'other' }), /không thuộc nhà cung cấp/);
  await assert.rejects(action('invoiceCreate', { ...input, file: { name: 'a.pdf', mime: 'application/pdf', base64: 'aaaa' } }), /Chỉ hỗ trợ/);
  let inserted = false;
  db.$executeRaw = async (strings, id, org, name, mime, content) => {
    assert.match(strings.join(''), /INSERT INTO "BomInvoiceFile"/);
    assert.equal(id, 'inv-2');
    assert.equal(org, 'shop');
    assert.equal(name, 'bill.pdf');
    assert.equal(mime, 'application/pdf');
    assert.equal(content.toString(), '%PDF-1.7');
    inserted = true;
  };
  await action('invoiceCreate', { ...input, lines: [{ ...input.lines[0], qty: 199 }],
    file: { name: 'bill.pdf', mime: 'application/pdf', base64: Buffer.from('%PDF-1.7').toString('base64') } });
  assert.equal(inserted, true);
  assert.equal(b.invoices[0].fileName, 'bill.pdf');
  const { id } = b.invoices[0];
  await assert.rejects(action('invoiceReconcile', { id }), /lý do xác nhận chênh lệch/);
  await action('invoiceReconcile', { id, note: 'Thiếu một đơn vị' });
  assert.equal(b.invoices[0].reconciled.note, 'Thiếu một đơn vị');
});
