import { courierJobs } from './courier-jobs.js';
import { dinars, jobPay, parts } from './economy.js';

export function setupEconomyPanel({ ui, wallet, startJob, working, shopAvailable }) {
  const dialog = ui['wallet-board'];
  const list = ui['wallet-list'];
  const message = ui['wallet-message'];
  const tabs = { jobs: ui['wallet-jobs'], parts: ui['wallet-parts'], activity: ui['wallet-activity'] };
  let tab = 'jobs';
  let pending = false;

  function card(title, detail, caption, action, disabled, handler) {
    const item = document.createElement('li');
    const copy = document.createElement('div');
    const name = document.createElement('strong');
    const description = document.createElement('p');
    const price = document.createElement('span');
    name.textContent = title;
    description.textContent = detail;
    price.className = 'wallet-price';
    price.textContent = caption;
    copy.append(name, description);
    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = action;
      button.disabled = disabled;
      button.setAttribute('aria-label', `${action} · ${title}`);
      button.addEventListener('click', handler);
      item.append(copy, price, button);
    } else item.append(copy, price);
    list.append(item);
  }

  function render() {
    const cash = dinars(wallet.balance);
    ui['cash-balance'].textContent = cash;
    ui['cash-balance'].setAttribute('aria-label', `Open wallet · ${cash}`);
    ui['wallet-balance'].textContent = cash;
    if (!dialog.open) return;
    for (const [id, button] of Object.entries(tabs)) button.setAttribute('aria-pressed', String(id === tab));
    if (pending) return;
    list.replaceChildren();
    const shopReady = shopAvailable();
    ui['wallet-hint'].textContent = {
      jobs: working()
        ? 'Finish or leave your current delivery to take another.'
        : wallet.paid('story:photo') ? 'Earn cash each time you make one of these deliveries.'
          : `Earn cash on every delivery below. Get ${dinars(jobPay.photo)} the first time you bring Žika the photo.`,
      parts: shopReady ? 'Get better grip, shorter stops or fewer warning lights on your next drive.'
        : 'Stop the Yugo or stand near it to fit parts.',
      activity: wallet.receipts.length ? '' : 'Your earnings and purchases will appear here.',
    }[tab];
    if (tab === 'jobs') {
      for (const job of courierJobs) {
        card(job.title, job.detail, `Earn ${dinars(job.amount)}`, 'Take delivery', working(), () => void accept(job));
      }
    } else if (tab === 'parts') {
      for (const [id, part] of Object.entries(parts)) {
        const installed = wallet.owns(id);
        card(part.name, part.detail, dinars(part.price), installed ? 'Installed' : 'Buy & fit', installed || !shopReady,
          () => void buy(id));
      }
    } else {
      for (const { label, amount } of wallet.receipts) {
        card(label, '', `${amount > 0 ? '+' : '−'}${dinars(Math.abs(amount))}`);
      }
    }
  }

  function setPending(value) {
    pending = value;
    for (const button of dialog.querySelectorAll('button')) button.disabled = value;
  }

  async function accept(job) {
    if (working() || pending) return;
    setPending(true);
    message.textContent = `Getting your delivery to ${job.place.name} ready…`;
    try {
      await startJob(job);
      dialog.close();
      ui.world.focus({ preventScroll: true });
    } catch (error) {
      message.textContent = error.message;
    } finally {
      setPending(false);
      render();
    }
  }

  async function buy(id) {
    if (pending || !shopAvailable()) return;
    setPending(true);
    try {
      const result = await wallet.buy(id);
      message.textContent = result.error === 'insufficient' ? `You need ${dinars(parts[id].price - wallet.balance)} more.`
        : result.error ? 'You already have this upgrade.' : parts[id].detail;
    } catch {
      message.textContent = 'Couldn’t fit this part. Try again.';
    } finally {
      setPending(false);
      render();
      tabs.parts.focus({ preventScroll: true });
    }
  }

  function open(next) {
    tab = next;
    message.textContent = '';
    dialog.showModal();
    render();
  }
  wallet.watch(render);
  for (const [id, button] of Object.entries(tabs)) button.addEventListener('click', () => {
    tab = id;
    message.textContent = '';
    render();
    button.focus();
  });
  ui['open-wallet'].addEventListener('click', () => {
    ui.phone.close();
    open('jobs');
  });
  ui['cash-balance'].addEventListener('click', () => {
    if (!document.querySelector('dialog[open]')) open('activity');
  });
  ui['close-wallet'].addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
  render();
  return { get open() { return dialog.open; } };
}
