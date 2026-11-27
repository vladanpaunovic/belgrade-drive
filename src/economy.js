const walletKey = 'belgrade-drive.wallet.v1';
const digits = new Intl.NumberFormat('sr-Latn-RS');

export const dinars = value => `${digits.format(value)} RSD`;
export const jobPay = Object.freeze({ photo: 1800, satire: 1200, traffic: 1100, culture: 850 });
export const parts = Object.freeze({
  brakes: { name: 'Brake pads', price: 650, detail: 'Shorter stops when you brake with S or ↓.' },
  tires: { name: 'Rain tires', price: 1100, detail: 'More grip and shorter stops on wet roads.' },
  service: { name: 'Mali servis', price: 1500, detail: 'Your car’s warning lights flare up less often.' },
});

function restore(raw) {
  try {
    const saved = JSON.parse(raw);
    if (!saved || !Number.isSafeInteger(saved.balance) || saved.balance < 0) return;
    return {
      balance: saved.balance,
      owned: Array.isArray(saved.owned) ? saved.owned.filter(id => Object.hasOwn(parts, id)) : [],
      paid: Array.isArray(saved.paid) ? saved.paid.filter(id => typeof id === 'string') : [],
      receipts: Array.isArray(saved.receipts) ? saved.receipts.filter(line =>
        line && typeof line.label === 'string' && Number.isSafeInteger(line.amount)).slice(0, 12) : [],
    };
  } catch { /* An invalid save starts with fresh pocket cash. */ }
}

export function createWallet({ storage, locks } = {}) {
  let sessionOnly = false;
  let onChange;
  function read() {
    try { return restore(storage?.getItem(walletKey)); } catch { return undefined; }
  }
  let state = read() ?? { balance: 400, owned: [], paid: [], receipts: [] };

  async function change(operation) {
    function commit() {
      const current = sessionOnly ? state : read() ?? state;
      const result = operation(current);
      if (!result.error) {
        const { amount, label, key, part } = result;
        const balance = current.balance + amount;
        if (!Number.isSafeInteger(balance)) return { error: 'limit' };
        state = {
          balance,
          owned: part ? [...current.owned, part] : current.owned,
          paid: key ? [...current.paid, key] : current.paid,
          receipts: [{ label, amount }, ...current.receipts].slice(0, 12),
        };
        try { storage?.setItem(walletKey, JSON.stringify(state)); } catch { sessionOnly = true; }
      } else state = current;
      onChange?.();
      return result;
    }
    return locks ? locks.request(walletKey, commit) : commit();
  }

  return {
    get balance() { return state.balance; },
    get receipts() { return state.receipts; },
    owns: id => state.owned.includes(id),
    paid: key => state.paid.includes(key),
    watch(listener) { onChange = listener; },
    refresh() {
      if (sessionOnly) return;
      state = read() ?? state;
      onChange?.();
    },
    async earn(label, amount, key) {
      if (!Number.isSafeInteger(amount) || amount <= 0) return { error: 'invalid' };
      return change(current => key && current.paid.includes(key) ? { error: 'paid' } : { label, amount, key });
    },
    async buy(part) {
      if (!Object.hasOwn(parts, part)) return { error: 'invalid' };
      const { name, price } = parts[part];
      return change(current => {
        if (current.owned.includes(part)) return { error: 'owned' };
        if (current.balance < price) return { error: 'insufficient' };
        return { label: name, amount: -price, part };
      });
    },
  };
}

export function localWallet() {
  let storage;
  try { storage = window.localStorage; } catch { /* Keep playing with a session wallet. */ }
  const wallet = createWallet({ storage, locks: navigator.locks });
  window.addEventListener('storage', event => {
    if (event.key === walletKey || event.key === null) wallet.refresh();
  });
  return wallet;
}
