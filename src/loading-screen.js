const stages = Object.entries({ map: 13, materials: 29, models: 35, city: 17, frame: 6 });

export function countCompletedLoads(total, onProgress) {
  let loaded = 0;
  return result => {
    onProgress?.(++loaded / total);
    return result;
  };
}

export function createLoadingScreen() {
  const game = document.getElementById('game');
  const screen = document.getElementById('loading');
  const message = document.getElementById('loading-stage');
  const readout = document.getElementById('loading-percent');
  const meter = document.getElementById('loading-progress');
  const retry = document.getElementById('loading-retry');
  const progress = new Map(stages.map(([name]) => [name, 0]));
  let stopped = false;

  retry.addEventListener('click', () => window.location.reload());

  function report(stage, fraction = 1) {
    if (stopped) return;
    progress.set(stage, fraction);
    const value = Math.round(stages.reduce((sum, [name, weight]) => sum + weight * progress.get(name), 0));
    meter.value = value;
    readout.textContent = `${value}%`;
  }

  return {
    report,
    complete() {
      report('frame');
      message.textContent = 'City assets ready';
      stopped = true;
      game.inert = false;
      screen.inert = true;
      const hide = () => { screen.hidden = true; };
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) hide();
      else screen.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-out', fill: 'forwards' })
        .finished.then(hide, hide);
    },
    fail(reason) {
      stopped = true;
      message.textContent = reason;
      meter.hidden = true;
      readout.hidden = true;
      screen.querySelector('.loading-tip').hidden = true;
      retry.hidden = false;
      retry.focus({ preventScroll: true });
    },
  };
}
