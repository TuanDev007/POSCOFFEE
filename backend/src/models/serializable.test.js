const test = require('node:test');
const assert = require('node:assert/strict');
const serializable = require('./serializable');

test('a serialization failure retries the whole transaction with a fresh snapshot', async () => {
  const seen = [];
  const db = {
    $transaction: (fn, options) => {
      assert.equal(options.isolationLevel, 'Serializable');
      return fn({attempt:seen.length + 1});
    },
  };
  const result = await serializable(db, async tx => {
    seen.push(tx.attempt);
    if (tx.attempt === 1) throw {code:'P2034'};
    if (tx.attempt === 2) throw {code:'P2010',meta:{code:'40001'}};
    return 'committed';
  });
  assert.equal(result, 'committed');
  assert.deepEqual(seen,[1,2,3]);
});

test('persistent transaction conflict returns 409 after three attempts', async () => {
  let attempts = 0;
  const db = {$transaction:async () => {
    attempts++;
    throw {code:'P2010',meta:{code:'40P01'}};
  }};
  await assert.rejects(serializable(db,()=>{}),{status:409});
  assert.equal(attempts,3);
});

test('do not replay validation, unrelated SQL errors or unknown payment outcomes', async () => {
  for (const error of [{status:409},{code:'P2010',meta:{code:'23505'}},{code:'P1001'}]) {
    let attempts = 0;
    const db = {$transaction:async () => {attempts++; throw error;}};
    await assert.rejects(serializable(db,()=>{}),e=>e===error);
    assert.equal(attempts,1);
  }
});
