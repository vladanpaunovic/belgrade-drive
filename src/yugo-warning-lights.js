const ignition = { lamp: 'ignition', strength: 1 };
const faults = [
  { lamp: 'charge', levels: [.55, 1, .7, 1, .7, .55, .7, 1, .55, .4], finishesAtRevs: 2100 },
  { lamp: 'oil', levels: [.8, .22, 1, 0, .7, .28] },
  { lamp: 'brake', levels: [.55, 1, 0, .76, .22, .65, 0, .4] },
];

export function createYugoWarningLights(random = Math.random) {
  let ignitionLeft;
  let cooldown;
  let previous;
  let active;
  let elapsed;
  let display;

  function reset() {
    ignitionLeft = .85;
    cooldown = 16 + 12 * random();
    previous = undefined;
    active = undefined;
    display = undefined;
  }

  reset();
  return {
    reset,
    update(dt, { driving, paused, revs, handbrake, serviced }, onFault) {
      if (!driving) {
        ignitionLeft = 0;
        active = undefined;
        display = undefined;
        return;
      }
      if (paused) return display;
      if (ignitionLeft > 0) {
        ignitionLeft -= dt;
        display = ignition;
        return display;
      }
      if (!active && (cooldown -= serviced ? dt * .36 : dt) <= 0) {
        const available = faults.filter(fault => fault !== previous &&
          (fault.lamp !== 'charge' || revs < 1650) && (fault.lamp !== 'brake' || !handbrake));
        if (available.length) {
          active = available[Math.floor(random() * available.length)];
          previous = active;
          elapsed = 0;
          cooldown = 28 + 24 * random();
          onFault(active.lamp);
        }
      }
      display = undefined;
      if (active) {
        const strength = active.levels[Math.floor(elapsed / .52)];
        if (strength === undefined || revs >= (active.finishesAtRevs ?? Infinity)) active = undefined;
        else {
          display = { lamp: active.lamp, strength };
          elapsed += dt;
        }
      }
      return display;
    },
  };
}
