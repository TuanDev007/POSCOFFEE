import test from 'node:test';
import assert from 'node:assert/strict';
import { orderChatKey, readChat, writeChat, chatContext } from './orderChat.js';

test('chat storage is separate for each organization, cashier and table', () => {
  const user = { organizationId: 'a', id: 'cashier' };
  const keys = [orderChatKey(user), orderChatKey(user, 1), orderChatKey(user, 2),
    orderChatKey({ ...user, id: 'other' }), orderChatKey({ ...user, organizationId: 'b' })];
  assert.equal(new Set(keys).size, 5);
  assert.equal(orderChatKey({}), null);
});

test('only completed exchanges since last cart update in this shift are reused', () => {
  const ask = { role: 'user', content: '2 ly', complete: true, shift: 5 };
  const answer = { role: 'assistant', content: 'Đã soạn', complete: true, shift: 5 };
  assert.deepEqual(chatContext([ask, answer], 6), []);
  assert.deepEqual(chatContext([ask, answer, {role:'receipt', shift:5}], 5), []);
  assert.deepEqual(chatContext([ask, answer, {...ask, complete:false}], 5),
    [{role:'user',content:'2 ly'}, {role:'assistant',content:'Đã soạn'}]);
  assert.equal(chatContext(Array(12).fill(ask), 5).length, 8);
});

test('history survives reopening, respects retention and handles blocked or corrupt storage', () => {
  const store = new Map();
  globalThis.window = { localStorage: {
    setItem: (k,v) => store.set(k,v), getItem: k => store.get(k), removeItem: k => store.delete(k),
  }};
  try {
    const messages = Array.from({length:205}, (_, i) => ({role:'user',content:String(i)}));
    assert.equal(writeChat('a', messages), true);
    assert.deepEqual(readChat('a'), messages.slice(-200));
    assert.deepEqual(readChat('b'), []);
    writeChat('a', []);
    assert.equal(store.has('a'), false);
    store.set('b', '{');
    assert.deepEqual(readChat('b'), []);
    window.localStorage = null;
    assert.equal(writeChat('a', messages), false);
    assert.deepEqual(readChat('a'), []);
  } finally {
    delete globalThis.window;
  }
});
