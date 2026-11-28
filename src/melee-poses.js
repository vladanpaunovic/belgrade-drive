import { MathUtils } from 'three';
import { angleDelta } from './driving.js';
import { hitStagger, knockdownTime, meleeStyle, punchDuration, punchWindup } from './melee.js';

export function holdMeleePose(effect, now, kind) {
  const duration = kind === 'block' ? 40 : kind === 'down' || kind === 'break' || kind === 'heavy' ? 76 : 58;
  const contact = effect.kind === 'swing'
    ? punchWindup(meleeStyle(effect.character, effect.heavy), effect.counter)
    : effect.kind === 'down' ? 86 : kind === 'break' ? 68 : 36;
  effect.hold = { until: now + duration, at: effect.at + contact };
}

export function poseMelee(actor, effect, now, guardHeading) {
  if (!effect && guardHeading === undefined) return;
  const poseTime = now < effect?.hold?.until ? effect.hold.at : now;
  const elapsed = effect ? (poseTime - effect.at) / 1000 : Infinity;
  const { pedestrian, pose } = actor;
  pedestrian.rotation.x = 0;
  const style = effect?.kind === 'swing' ? meleeStyle(effect.character, effect.heavy) : undefined;
  const end = style ? punchDuration(style, effect.counter, effect) / 1000 : 0;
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
    if (effect.heavy) {
      const transfer = release * (1 - smooth(elapsed, contact + .04, end));
      pose.brace(side * (.13 * load - .06 * transfer), -.14 * load - .11 * transfer,
        -.09 * load + .23 * transfer, .24, -side * .23, weight);
    }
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
  const duration = down ? knockdownTime / 1000 : effect.heavy ? hitStagger(true, effect.guardBroken) / 1000 : .34;
  if (elapsed >= duration) return;
  const smooth = MathUtils.smoothstep;
  if (down) {
    const recover = smooth(elapsed, duration - .67, duration);
    const fall = smooth(elapsed, .04, .31) * (1 - recover);
    const heading = effect.fallHeading ?? effect.heading;
    if (heading !== undefined && !effect.crumple) {
      pedestrian.rotation.y += angleDelta(heading + Math.PI, pedestrian.rotation.y) * fall;
    }
    pedestrian.rotation.order = 'YXZ';
    pedestrian.rotation.x = effect.crumple ? 0 : -Math.PI / 2 * fall;
    const buckle = smooth(elapsed, 0, .095) * (1 - smooth(elapsed, .095, .29));
    const rise = Math.sin(recover * Math.PI);
    const brace = Math.max(buckle, rise, effect.crumple ? fall : .44 * fall);
    pose.brace(.05 * brace, -(effect.crumple ? .49 : .24) * brace, .09 * brace, .19, .17, brace);
    pose.lean((effect.crumple ? .50 * fall : -.21 * buckle) + .43 * rise);
    pose.nod(.27 * rise + .20 * fall);
    pose.reach('left', .31, .84, .21, brace);
    pose.reach('right', -.19, 1.04 - .29 * rise, .15 + .29 * rise, brace);
    return;
  }
  const angle = (effect.heading ?? pedestrian.rotation.y + Math.PI) - pedestrian.rotation.y;
  const forward = Math.cos(angle), lateral = Math.sin(angle);
  if (effect.heavy) {
    const broken = effect.guardBroken;
    const recoil = smooth(elapsed, 0, broken ? .068 : .036) * (1 - smooth(elapsed, .11, duration));
    const settle = smooth(elapsed, .055, .24) * (1 - smooth(elapsed, .26, duration));
    const sway = lateral * .17 + (broken ? .09 : 0);
    pose.brace(sway * recoil, -.12 * recoil - .13 * settle, forward * .22 * recoil,
      broken ? .27 : .22, forward * .22, Math.max(recoil, settle));
    pose.lean(forward * .53 * recoil + .31 * settle);
    pose.bank((lateral * .44 + (broken ? .20 : 0)) * recoil);
    pose.nod(-.26 * recoil + .18 * settle);
    const left = lateral >= 0;
    pose.reach(left ? 'left' : 'right', (left ? 1 : -1) * (broken ? .44 : .33),
      (broken ? 1.48 : 1.31) - .35 * settle, .22, Math.max(recoil, settle * .65));
    pose.reach(left ? 'right' : 'left', (left ? -1 : 1) * .22,
      1.12 - .22 * settle, .36 - .14 * recoil, Math.max(recoil, settle * .80));
    return;
  }
  const recoil = smooth(elapsed, 0, .036) * (1 - smooth(elapsed, .085, duration));
  pose.brace(lateral * .09 * recoil, -.07 * recoil, forward * .09 * recoil,
    .17 + .045 * recoil, forward * .12, recoil);
  pose.lean(forward * .43 * recoil);
  pose.bank(lateral * .30 * recoil);
  pose.nod(-.15 * recoil);
  const left = lateral >= 0;
  pose.reach(left ? 'left' : 'right', (left ? 1 : -1) * .28, 1.20, .07, .8 * recoil);
  pose.reach(left ? 'right' : 'left', (left ? -1 : 1) * .19, .98, .20, .7 * recoil);
}
