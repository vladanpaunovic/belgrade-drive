import { MathUtils } from 'three';
import { angleDelta } from './driving.js';
import { knockdownTime, meleeStyle, punchDuration, punchWindup } from './melee.js';

export function holdMeleePose(effect, now, kind) {
  const duration = kind === 'block' ? 40 : kind === 'down' || kind === 'break' || kind === 'heavy' ? 76 : 58;
  const contact = effect.kind === 'swing'
    ? punchWindup(meleeStyle(effect.character, effect.heavy), effect.counter)
    : effect.kind === 'down' ? 86 : 36;
  effect.hold = { until: now + duration, at: effect.at + contact };
}

export function poseMelee(actor, effect, now, guardHeading) {
  if (!effect && guardHeading === undefined) return;
  const poseTime = now < effect?.hold?.until ? effect.hold.at : now;
  const elapsed = effect ? (poseTime - effect.at) / 1000 : Infinity;
  const { pedestrian, pose } = actor;
  pedestrian.rotation.x = 0;
  const style = effect?.kind === 'swing' ? meleeStyle(effect.character, effect.heavy) : undefined;
  const end = style ? punchDuration(style, effect.counter, effect.blocked) / 1000 : 0;
  const swinging = style && elapsed >= 0 && elapsed < end;
  const blocking = effect?.kind === 'block' && elapsed >= 0 && elapsed < .24;
  if (!swinging && (guardHeading !== undefined || blocking)) {
    if (guardHeading !== undefined) pedestrian.rotation.y = guardHeading;
    const recoil = blocking ? Math.sin(Math.PI * Math.max(0, elapsed) / .24) : 0;
    pose.lean(.08 - .24 * recoil);
    pose.reach('left', .20, 1.43, .29, .98);
    pose.reach('right', -.20, 1.43, .29, .98);
    return;
  }
  if (!effect || effect.kind === 'block') return;
  if (elapsed < 0) return;
  if (style) {
    if (!swinging) return;
    const contact = punchWindup(style, effect.counter) / 1000;
    const smooth = MathUtils.smoothstep;
    const release = smooth(elapsed, contact - (effect.heavy ? .13 : .065), contact);
    const load = smooth(elapsed, 0, effect.heavy ? .21 : .100) * (1 - release);
    const extend = release * (1 - smooth(elapsed, contact + .025, contact + .135));
    const recovery = release * (1 - smooth(elapsed, contact + .075, end));
    const side = effect.left ? 1 : -1;
    const weight = load + recovery;
    pedestrian.rotation.y = effect.heading + side * (style.coil * load - .17 * recovery);
    pose.lean((effect.blocked ? -.15 : style.drive) * recovery - (effect.heavy ? .32 : .20) * load);
    pose.bank(side * (style.coil * .72 * load - .20 * recovery));
    pose.nod(.12 * load + .08 * recovery);
    pose.reach(effect.left ? 'left' : 'right', side * (.18 + style.arc * load - style.arc * .5 * extend),
      1.08 + (effect.heavy ? .54 : .27) * load + .27 * extend,
      .10 - (effect.heavy ? .30 * load : 0) + (effect.blocked ? .49 : .69) * extend, weight);
    pose.reach(effect.left ? 'right' : 'left', -side * .19, 1.18 + .24 * load, .27 + (effect.heavy ? .20 * load : 0), weight * .88);
    return;
  }
  const down = effect.kind === 'down';
  const duration = down ? knockdownTime / 1000 : .34;
  if (elapsed >= duration) return;
  const smooth = MathUtils.smoothstep;
  if (down) {
    const recover = smooth(elapsed, duration - .67, duration);
    const fall = smooth(elapsed, .025, .28) * (1 - recover);
    if (effect.heading !== undefined) {
      const turn = angleDelta(effect.heading + Math.PI, pedestrian.rotation.y);
      pedestrian.rotation.y += turn * fall;
    }
    pedestrian.rotation.order = 'YXZ';
    pedestrian.rotation.x = -Math.PI / 2 * fall;
    const brace = Math.sin(recover * Math.PI);
    pose.lean(.42 * brace);
    pose.reach('left', .25, .82, .31, brace);
    pose.reach('right', -.25, .82, .31, brace);
    return;
  }
  const recoil = smooth(elapsed, 0, .036) * (1 - smooth(elapsed, .085, duration));
  const angle = (effect.heading ?? pedestrian.rotation.y + Math.PI) - pedestrian.rotation.y;
  pose.lean(Math.cos(angle) * .43 * recoil);
  pose.bank(Math.sin(angle) * .30 * recoil);
  pose.nod(-.15 * recoil);
  pose.reach('left', .34, 1.17, -.12, .7 * recoil);
  pose.reach('right', -.34, 1.17, -.12, .7 * recoil);
}
