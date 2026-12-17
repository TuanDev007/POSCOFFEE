const test = require('node:test');
const assert = require('node:assert/strict');
const { readMemory, appendMemory, clearMemory } = require('./adminMemory');

const admin = { id: 'admin', organizationId: 'cafe', role: 'ADMIN' };

function database() {
  const histories = new Map();
  const key = ({ organizationId_userId }) => JSON.stringify(organizationId_userId);
  const db = {
    $transaction: run => run(db),
    $queryRaw: async () => [],
    aiAdminHistory: {
      findUnique: async ({ where }) => histories.get(key(where)),
      upsert: async ({ where, create, update }) => histories.set(key(where),
        histories.has(key(where)) ? { ...histories.get(key(where)), ...update } : create),
      deleteMany: async ({ where }) => histories.delete(key({ organizationId_userId: where })),
    },
  };
  return db;
}

test('admin sees their own persisted messages and can clear them', async () => {
  const db = database();
  const other = { ...admin, id: 'other' };
  await appendMemory(db, admin, 'Còn mấy bàn?', 'Còn hai bàn.');
  await appendMemory(db, other, 'Hôm nay có bao nhiêu đơn?', 'Có 9 đơn.');
  assert.deepEqual(await readMemory(db, admin), {
    summary: '',
    messages: [{ role: 'user', content: 'Còn mấy bàn?' }, { role: 'assistant', content: 'Còn hai bàn.' }],
  });
  assert.deepEqual(await readMemory(db, { ...admin, organizationId: 'other-cafe' }), { summary: '', messages: [] });
  await clearMemory(db, admin);
  assert.deepEqual(await readMemory(db, admin), { summary: '', messages: [] });
  assert.equal((await readMemory(db, other)).messages.length, 2);
});

test('keeps older constraints in an extract and limits recent messages to forty', async () => {
  const db = database();
  await appendMemory(db, admin, 'Ngân sách tối đa 3 triệu, giảm giá không quá 15%.', 'Mình sẽ giữ hai điều kiện đó.');
  for (let turn = 1; turn <= 20; turn++) {
    await appendMemory(db, admin, 'Nhắc lại mục tiêu ' + turn, 'Đây là mục tiêu ' + turn);
  }
  const history = await readMemory(db, admin);
  assert.equal(history.messages.length, 40);
  assert.equal(history.messages[0].content, 'Nhắc lại mục tiêu 1');
  assert.match(history.summary, /3 triệu, giảm giá không quá 15%/);
});

test('excludes credential content and denies memory access for employees', async () => {
  const db = database();
  const employee = { ...admin, role: 'EMPLOYEE' };
  await appendMemory(db, admin, 'Hôm nay bán được bao nhiêu?', 'Đã bán 5 đơn.');
  await appendMemory(db, employee, 'Đây là tin nhắn thu ngân.', 'Dạ.');
  await appendMemory(db, admin, 'Tôi có mã sk-examplefakecredential.', 'Mình đã thấy.');
  await appendMemory(db, admin, 'Cho tôi xem hồ sơ.', 'Email là test@example.com.');
  await clearMemory(db, employee);
  assert.deepEqual(await readMemory(db, employee), { summary: '', messages: [] });
  assert.deepEqual(await readMemory(db, admin), { summary: '', messages: [
    { role: 'user', content: 'Hôm nay bán được bao nhiêu?' }, { role: 'assistant', content: 'Đã bán 5 đơn.' },
  ] });
  assert.deepEqual(await readMemory({}, admin), { summary: '', messages: [] });
});

test('bounds the recent transcript and older extract while keeping both messages of each retained turn', async () => {
  const db = database();
  for (let turn = 0; turn < 20; turn++) {
    await appendMemory(db, admin, String(turn) + ' nội dung'.repeat(2_000), ' phản hồi'.repeat(2_000));
  }
  const { messages, summary } = await readMemory(db, admin);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, 'user');
  assert.equal(messages[1].role, 'assistant');
  assert.ok(messages[0].content.startsWith('19'));
  assert.ok(summary.length <= 8_000);
  assert.match(summary, /Người dùng: 18 nội dung/);
});
