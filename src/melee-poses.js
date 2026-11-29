import { MathUtils } from 'three';
import { hitStagger, knockdownTime, meleeStyle, punchDuration, punchWindup } from './melee.js';
import { poseMeleeFall } from './melee-fall.js';

const { smoothstep: smooth } = MathUtils;

export function holdMeleePose(effect, now, kind) {
  const duration = kind === 'block' ? 40 : kind === 'down' || kind === 'break' || kind === 'heavy' ? 76 : 58;
  const contact = effect.kind === 'swing'
    ? punchWindup(meleeStyle(effect.character, effect.heavy), effect.counter)
    : effect.kind === 'down' ? 86 : kind === 'break' ? 68 : 36;
  effect.hold = { until: now + duration, at: effect.at + contact };
}

export function poseMelee(actor, effect, now, guardHeading, ground, blocked, reducedMotion, speed = 0) {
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
    const weight = guardHeading !== undefined ? 1 : 1 - smooth(elapsed, .10, .24);
    const recoil = blocking ? smooth(elapsed, 0, .036) * (1 - smooth(elapsed, .06, .21)) : 0;
    pose.twist(-.13 * weight, -.25 * weight + .34 * recoil);
    pose.brace(-.025 * weight, -.10 * weight - .07 * recoil, -.09 * recoil, .18, .17, weight);
    pose.lean(.17 * weight - .34 * recoil);
    pose.nod(.22 * weight + .12 * recoil);
    pose.reach('left', .19 + .10 * recoil, 1.51, .30 - .12 * recoil, weight, .72);
    pose.reach('right', -.22 - .10 * recoil, 1.37 + .10 * recoil, .42 - .16 * recoil, weight, .72);
    return;
  }
  if (!effect || effect.kind === 'block') return;
  if (elapsed < 0) return;
  if (style) {
    const contact = punchWindup(style, effect.counter) / 1000;
    // On recovery the empty hands settle at chest height before the actor relaxes.
    const ready = smooth(elapsed, contact + .14, end) * (1 - smooth(elapsed, end + .48, end + 1.1));
    if (!swinging && !ready) return;
    const planted = ready * (1 - smooth(Math.abs(speed), .12, .85));
    const release = smooth(elapsed, contact - (effect.heavy ? .13 : .065), contact);
    const coil = .78 * smooth(elapsed, 0, effect.heavy ? .23 : .095) + .22 * smooth(elapsed, 0, contact);
    const load = coil * (1 - release);
    const extend = release * (1 - smooth(elapsed, contact + .025, contact + .135));
    const recovery = release * (1 - smooth(elapsed, contact + .075, end));
    const side = effect.left ? 1 : -1;
    const weight = Math.max(load + recovery, ready);
    const heavy = effect.heavy;
    if (swinging) pedestrian.rotation.y = effect.heading;
    pose.twist(side * (style.coil * .37 * load - .14 * extend + .08 * ready),
      side * (style.coil * load - .38 * extend + .13 * ready));
    pose.brace(side * ((heavy ? .14 : .07) * load - .045 * extend + .025 * planted),
      -(heavy ? .20 : .08) * load - (heavy ? .11 : .055) * recovery - .065 * planted,
      -(heavy ? .15 : .06) * load + (heavy ? .25 : .13) * extend,
      heavy ? .24 : .17, -side * (heavy ? .25 : .16), Math.max(load + recovery, planted));
    pose.lean((effect.blocked ? -.23 : style.drive) * extend + .09 * (recovery - extend) - (heavy ? .32 : .12) * load);
    pose.bank(side * (style.coil * .46 * load - .14 * extend));
    pose.nod(.15 * load + .13 * recovery + .07 * ready);
    pose.reach(effect.left ? 'left' : 'right', side * (.22 + style.arc * .48 * load - .15 * extend),
      1.22 + (heavy ? .26 : .06) * load + (heavy ? .17 : .19) * extend,
      .24 - (heavy ? .50 : .21) * load + (effect.blocked ? .31 : .56) * extend, weight);
    pose.reach(effect.left ? 'right' : 'left', -side * .20,
      1.42 + .06 * load - .12 * extend, .30 + .14 * load - .09 * extend, weight);
    return;
  }
  if (effect.kind === 'down') {
    const age = now - (effect.hitAt ?? effect.at);
    if (age >= knockdownTime) return;
    if (reducedMotion?.matches) {
      pose.brace(0, -.32, .08, .19, .16, 1);
      pose.lean(.25);
      return;
    }
    poseMeleeFall(actor, effect, Math.max(0, age / 1000), ground, blocked);
    return;
  }
  const duration = effect.heavy ? hitStagger(true, effect.guardBroken) / 1000 : .34;
  if (elapsed >= duration) return;
  const angle = (effect.heading ?? pedestrian.rotation.y + Math.PI) - pedestrian.rotation.y;
  const forward = Math.cos(angle), lateral = Math.sin(angle);
  if (effect.heavy) {
    const broken = effect.guardBroken;
    const recoil = smooth(elapsed, 0, broken ? .068 : .036) * (1 - smooth(elapsed, .11, duration));
    const settle = smooth(elapsed, .055, .24) * (1 - smooth(elapsed, .26, duration));
    const sway = lateral * .17 + (broken ? .09 : 0);
    pose.twist(lateral * .18 * recoil, (lateral * .42 + (broken ? .29 : .12)) * recoil);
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
  const recoil = smooth(elapsed, 0, .036) * (1 - smooth(elapsed, .065, .185));
  const reset = smooth(elapsed, .045, .145) * (1 - smooth(elapsed, .15, duration));
  const weight = Math.max(recoil, reset);
  pose.twist(lateral * .12 * recoil, lateral * .34 * recoil);
  pose.brace(lateral * .12 * recoil, -.09 * weight, forward * .14 * recoil,
    .19, forward * .19, weight);
  pose.lean(forward * .49 * recoil + .20 * reset);
  pose.bank(lateral * .38 * recoil);
  pose.nod(-.23 * recoil + .16 * reset);
  const left = lateral >= 0;
  pose.reach(left ? 'left' : 'right', (left ? 1 : -1) * (.25 + .09 * recoil), 1.32, .28 - .19 * recoil, weight);
  pose.reach(left ? 'right' : 'left', (left ? -1 : 1) * .21, 1.27, .31, weight);
}
