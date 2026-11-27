import assert from 'node:assert/strict';
import test from 'node:test';
import { createWallet, jobPay, parts } from '../src/economy.js';

function browserStorage() {
  let value;
  return { getItem() { return value; }, setItem(_, next) { value = next; } };
}

test('cash and a fitted part persist together after a reload', async () => {
  const storage = browserStorage();
  const wallet = createWallet({ storage });
  assert.equal((await wallet.buy('brakes')).error, 'insufficient');
  await wallet.earn('Local delivery', 750);
  await wallet.buy('brakes');
  const reopened = createWallet({ storage });
  assert.equal(reopened.balance, 400 + 750 - parts.brakes.price);
  assert.equal(reopened.owns('brakes'), true);
  assert.equal((await reopened.buy('brakes')).error, 'owned');
  assert.equal(reopened.receipts.length, 2);
});

test('completed story payouts apply once even if two tabs claim at the same time', async () => {
  const storage = browserStorage();
  let queue = Promise.resolve();
  const locks = { request(_, work) { queue = queue.then(work); return queue; } };
  const a = createWallet({ storage, locks });
  const b = createWallet({ storage, locks });
  const key = 'story:photo';
  const results = await Promise.all([a, b].map(wallet => wallet.earn('Photo', jobPay.photo, key)));
  assert.equal(results.filter(result => result.error === 'paid').length, 1);
  assert.equal(createWallet({ storage }).balance, 400 + jobPay.photo);
});

test('repeatable jobs stay playable when storage cannot be written', async () => {
  const storage = {
    getItem() { return '{"balance":400}'; },
    setItem() { throw new Error('Storage unavailable'); },
  };
  const wallet = createWallet({ storage });
  await wallet.earn('Cinema delivery', 1050);
  await wallet.earn('Cinema delivery', 1050);
  await wallet.buy('tires');
  wallet.refresh();
  assert.equal(wallet.balance, 400 + 2100 - parts.tires.price);
  assert.equal(wallet.owns('tires'), true);
});
