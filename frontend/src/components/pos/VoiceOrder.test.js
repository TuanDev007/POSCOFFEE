import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuantity, changeCartQuantity, parseVoiceOrder, planVoiceOrder, serializeCartLines, menuChoices } from './cartAssistant.js';

const coffee = { id: 1, name: 'Cà phê sữa', price: '25000', tax: '8' };
const tea = { id: 2, name: 'Trà đào', price: '35000', tax: '8' };
const products = [coffee, tea];

test('menu choices preserve quantities, notes and the rest of the request', () => {
  const menu = ['Cà phê sữa đá','Cà phê sữa lạnh','Cà phê muối','Trà đào cam sả'].map((name,id)=>({id,name}));
  const choices = menuChoices('Cho 2 cf sua ít đá, một trà đào',menu);
  assert.deepEqual(choices.map(c=>c.product.id),[0,1]);
  assert.equal(choices[0].message,'Cho 2 Cà phê sữa đá ít đá, một trà đào');
  assert.equal(menuChoices(choices[0].message,menu)[0].message,'Cho 2 Cà phê sữa đá ít đá, một Trà đào cam sả');
  assert.equal(menuChoices('trà đào cam sả',menu).length,0);
  assert.equal(menuChoices('',[...menu,{id:5,name:'Hết hàng',isActive:false}]).length,4);
});

test('offline parser resolves quantities and additions or removals in one sentence', () => {
  assert.deepEqual(parseVoiceOrder('Thêm hai cà phê sữa, bỏ 1 ly trà đào.', products), [
    { id: 1, action: 'add', quantity: 2 },
    { id: 2, action: 'remove', quantity: 1 },
  ]);
});

test('offline parser rejects unsupported notes, questions, unknown products and ambiguous names', () => {
  for (const message of ['Thêm 2 Trà đào ít đá', 'Cà phê sữa?', 'Thêm 1 cà phê sữa và 2 món lạ', 'Bỏ 0 trà đào']) {
    assert.deepEqual(parseVoiceOrder(message, products), []);
  }
  assert.deepEqual(parseVoiceOrder('Thêm Cà phê sữa', [...products, { ...coffee, id: 3 }]), []);
});

test('proposal previews the same cart representation as manual additions without mutating the existing cart', () => {
  const original = changeCartQuantity([], tea, 2);
  const plan = planVoiceOrder(original, products, [
    { id: '1', quantity: 2, action: 'add', price: 1, note: 'Ít đá' },
    { id: 2, quantity: 1, action: 'remove' },
  ]);
  assert.equal(original[0].quantity, 2);
  assert.deepEqual(plan.cart.map(item => [item.productId, item.quantity, item.price]), [[2, 1, 35000], [1, 2, 25000]]);
  assert.deepEqual(plan.changes[0], { name: coffee.name, delta: 2, before: 0, after: 2, note: 'Ít đá' });
});

test('proposal rejects malformed actions, unsuitable quantities and cart removals beyond available quantity', () => {
  const original = changeCartQuantity([], tea, 2);
  for (const invalid of [
    { id: 2, quantity: 3, action: 'remove' },
    { id: 3, quantity: 1, action: 'add' },
    { id: 2, quantity: 0.5, action: 'add' },
    { id: 2, quantity: 1, action: 'checkout' },
  ]) {
    assert.equal(planVoiceOrder(original, products, [{ id: 1, quantity: 1, action: 'add' }, invalid]), null);
    assert.equal(original.length, 1);
  }
});

test('different notes stay on separate lines while matching notes merge and persist in requests', () => {
  const original = changeCartQuantity([], coffee, 1);
  const { cart } = planVoiceOrder(original, products, [
    { id: 1, quantity: 2, action: 'add', note: 'Ít đá' },
    { id: 1, quantity: 1, action: 'add', note: 'Không đá' },
    { id: 1, quantity: 1, action: 'add', note: ' Ít đá ' },
  ]);
  assert.deepEqual(serializeCartLines(cart), [
    { productId: 1, quantity: 1 },
    { productId: 1, quantity: 3, note: 'Ít đá' },
    { productId: 1, quantity: 1, note: 'Không đá' },
  ]);
  assert.equal(planVoiceOrder(cart, products, [{ id: 1, quantity: 1, action: 'remove' }]), null);
  const removed = planVoiceOrder(cart, products, [{ id: 1, quantity: 1, action: 'remove', note: 'Không đá' }]);
  assert.deepEqual(removed.cart, cart.slice(0, 2));
  assert.equal(changeCartQuantity(cart, coffee, 1)[0].quantity, 2);
});

test('manual quantities clamp integers and reject invalid input', () => {
  assert.deepEqual(['0','1','24','99','100','1000'].map(parseQuantity), [1,1,24,99,99,99]);
  for (const value of ['', '-2', '1.5', '2e1', 'abc']) assert.equal(parseQuantity(value), null);
});

test('menu and voice cannot increase a line above 99', () => {
  const full = changeCartQuantity([], tea, 99);
  assert.equal(changeCartQuantity(full, tea, 1), full);
  assert.equal(planVoiceOrder(full, products, [{ id: tea.id, action: 'add', quantity: 1 }]), null);
});
