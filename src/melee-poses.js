import { MathUtils } from 'three';
import { gestureWeight } from './actor-poses.js';
import { knockdownTime } from './melee.js';

export function poseMelee(actor, effect, now) {
  if (!effect) return;
  const elapsed = (now - effect.at) / 1000;
  const { pedestrian, pose } = actor;
  if (effect.kind === 'swing') {
    if (elapsed >= .4) return;
    if (effect.heading !== undefined) pedestrian.rotation.y = effect.heading;
    const weight = MathUtils.smoothstep(elapsed, 0, .11) * (1 - MathUtils.smoothstep(elapsed, .19, .4));
    pose.lean(.21 * weight);
    pose.bank(-.12 * weight);
    pose.reach('right', -.20, 1.24, .59, weight);
    pose.reach('left', .19, 1.21, .22, weight * .65);
  } else {
    const down = effect.kind === 'down';
    const duration = down ? knockdownTime / 1000 : .36;
    if (down) pedestrian.rotation.x = 0;
    if (elapsed >= duration) return;
    const weight = gestureWeight(elapsed, duration);
    if (down) {
      pedestrian.rotation.order = 'YXZ';
      pedestrian.rotation.x = -Math.PI / 2 * weight;
    }
    else pose.lean(-.39 * weight);
    pose.nod(-.12 * weight);
  }
}
