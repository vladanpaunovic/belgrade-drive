export function setupHornInput(controls, start) {
  const held = new Set();
  let stop;

  function press(source) {
    if (held.has(source)) return;
    stop ??= start();
    if (stop) held.add(source);
  }

  function clear() {
    held.clear();
    stop?.();
    stop = undefined;
  }

  function release(source) {
    if (held.delete(source) && !held.size) clear();
  }

  const activationKey = code => code === 'Space' || code === 'Enter' || code === 'NumpadEnter';
  window.addEventListener('keydown', event => {
    if (event.code === 'KeyH' && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey) press(event.code);
  });
  window.addEventListener('keyup', event => release(event.code));

  for (const control of controls) {
    control.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      control.setPointerCapture(event.pointerId);
      press(event.pointerId);
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      control.addEventListener(name, event => release(event.pointerId));
    }
    control.addEventListener('keydown', event => {
      if (!activationKey(event.code)) return;
      event.preventDefault();
      if (!event.repeat) press(event.code);
    });
    control.addEventListener('blur', () => {
      release('Space');
      release('Enter');
      release('NumpadEnter');
    });
  }
  return clear;
}
