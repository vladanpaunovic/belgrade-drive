export function setupFullscreen({ game, button, label, feedback, openTab, onChange }) {
  const doc = game.ownerDocument;
  const current = () => doc.fullscreenElement ?? doc.webkitFullscreenElement;
  const embedded = window.self !== window.top;
  let pending = false;

  openTab.href = window.location.href;

  function sync() {
    const active = current() === game;
    const text = active ? 'Exit fullscreen' : 'Fullscreen';
    label.textContent = text;
    button.title = `${active ? text : 'Enter fullscreen'} (V)`;
    button.setAttribute('aria-label', active ? text : 'Enter fullscreen');
    button.toggleAttribute('data-active', active);
  }

  function unavailable() {
    feedback.firstElementChild.textContent = 'Fullscreen is unavailable in this view.';
    openTab.hidden = !embedded;
    feedback.hidden = false;
  }

  async function toggle() {
    if (pending || game.inert || doc.querySelector('dialog[open]')) return;
    feedback.hidden = true;
    pending = true;
    try {
      if (current() === game) {
        const exit = doc.exitFullscreen ?? doc.webkitExitFullscreen;
        if (exit) await exit.call(doc);
        else unavailable();
      } else if (game.requestFullscreen && doc.fullscreenEnabled !== false) {
        await game.requestFullscreen({ navigationUI: 'hide' });
      } else if (game.webkitRequestFullscreen && doc.webkitFullscreenEnabled !== false) {
        await game.webkitRequestFullscreen();
      } else unavailable();
    } catch {
      unavailable();
    } finally {
      pending = false;
      sync();
    }
  }

  function changed() {
    feedback.hidden = true;
    sync();
    onChange();
  }

  button.addEventListener('click', () => void toggle());
  game.addEventListener('pointerdown', event => {
    if (!feedback.hidden && !feedback.contains(event.target) && !button.contains(event.target)) feedback.hidden = true;
  });
  for (const name of ['fullscreenchange', 'webkitfullscreenchange']) doc.addEventListener(name, changed);
  game.addEventListener('webkitfullscreenerror', unavailable);
  sync();
  return toggle;
}
