const test = require('node:test');
const assert = require('node:assert/strict');
const { prepare } = require('./assistant');

const user = { role: 'WAITER', organizationId: 'org' };
const settings = { organizationId: 'org', enabled: true, secret: 'configured' };
const ticket = (number, claimedAt = null) => ({
  claimedAt, completedAt: new Date(),
  order: { orderNumber: number, table: { tableNumber: number }, lines: [
    { quantity: 2, product: { name: 'Latte', showOnKds: true }, note: 'ít đá' },
    { quantity: 1, product: { name: 'Hidden', showOnKds: false } },
  ] },
});
const db = { kdsTicket: { findMany: async ({where, select}) => {
  assert.deepEqual(where, { stage: 'COMPLETED', servedAt: null, order: {
    organizationId: 'org', status: { notIn: ['CANCELLED', 'PAID'] },
  } });
  assert.equal(select.order.select.customers, undefined);
  return [ticket('01', new Date()), ticket('02')];
} } };
function ask(message, row = settings, actor = user) {
  return prepare(db, row, {scope:'pos', serviceQueue:true, message}, actor);
}
test('queue prioritizes unclaimed tickets, separates counts and shows visible notes', async () => {
  const first = await ask('Bàn nào nên giao trước?');
  assert.match(first.local.text, /Bàn 02.*\n2 × Latte \(ít đá\)/);
  assert.doesNotMatch(first.local.text, /Hidden|Bàn 01/);
  assert.match((await ask('Có bao nhiêu đơn chờ giao?')).local.text, /1 phiếu chờ nhận, 1 phiếu đang mang ra/);
  assert.match((await ask('Món nào có ghi chú?')).local.text, /ít đá/);
});
test('service responses only provide text and respect feature and organization limits', async () => {
  const task = await ask('Bàn 02 cần mang gì?');
  assert.doesNotMatch(task.prompt, /Hidden/);
  assert.deepEqual(task.parse('Hai latte'), {text:'Hai latte'});
  await assert.rejects(ask('Hi', {...settings, features:{pos:false}}), {status:403});
  await assert.rejects(ask('Hi', settings, {...user,organizationId:'other'}), {status:403});
  const empty = await prepare({kdsTicket:{findMany:async()=>[]}}, settings,
    {scope:'pos',serviceQueue:true,message:'Bàn nào nên giao trước?'},user);
  assert.match(empty.local.text, /không có phiếu/);
});

test('previous-day tickets require verification and do not outrank fresh ones', async () => {
  const old = { ...ticket('03'), completedAt: new Date(0) };
  const result = await prepare({ kdsTicket: { findMany: async () => [old, ticket('04')] } },
    settings, {scope:'pos', serviceQueue:true, message:'Bàn nào nên giao trước?'}, user);
  assert.match(result.local.text, /Bàn 04/);
  assert.match(result.local.text, /kiểm tra lại/);
  assert.match(result.local.text, /Bàn 04[^]*Cần đối chiếu riêng: Bàn 03/);
});
