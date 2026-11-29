import { blockedRecovery, blocksMelee, guardBreakRecovery, hitStagger, meleeActiveTime, meleeContact, meleeStyle, punchDuration, pushMelee, sampleMeleeStrike, slideOnFoot, stepMeleePush, takeMeleeHit } from './melee.js';
import { holdMeleePose, poseMelee } from './melee-poses.js';

const quickPressureWindow = 1150;
const braceTime = 1000;
const blockResetTime = 350;
const whiffStepTime = 240;

export function createNpcMelee({ sidewalk, cafes, blocked, ground, onHit, onSwing, reducedMotion }) {
  const fights = new Map();
  const playerDamage = {};

  function hit(actor, now, heading, force, impactAt = now, heavy = false, guardHeading) {
    let fight = fights.get(actor);
    if (fight && now < (fight.downUntil ?? 0)) return false;
    if (!fight) {
      fight = { nextPunch: impactAt + 580, left: false };
      fights.set(actor, fight);
      actor.fighting = true;
      actor.reaction = undefined;
      actor.stand?.();
    }
    const guarded = blocksMelee(guardHeading, heading);
    if (guarded && !heavy) {
      // A blocked quick gives the NPC a turn after a visible reset.
      fight.nextPunch = impactAt + blockResetTime;
      fight.guard.until = Math.min(fight.guard.until, fight.nextPunch);
      fight.effect = { kind: 'block', at: now };
      if (!reducedMotion?.matches) holdMeleePose(fight.effect, now, 'block');
      return { kind: 'block' };
    }
    const guardBroken = guarded && heavy;
    const down = takeMeleeHit(fight, impactAt, heavy, guardBroken);
    fight.effect = { kind: down ? 'down' : 'hit', at: now, hitAt: impactAt, heading, force, heavy, guardBroken };
    if (!reducedMotion?.matches) holdMeleePose(fight.effect, now, guardBroken ? 'break' : down ? 'down' : heavy ? 'heavy' : 'hit');
    fight.bracePending = !heavy && impactAt - (fight.lastQuick ?? -Infinity) <= quickPressureWindow;
    fight.lastQuick = heavy ? undefined : impactAt;
    fight.guard = undefined;
    fight.strike = undefined;
    fight.retreatUntil = undefined;
    pushMelee(fight, heading, force, down);
    fight.until = down ? fight.downUntil : impactAt + 5500;
    return { kind: fight.effect.kind, guardBroken };
  }

  function guard(actor, now) {
    const active = fights.get(actor)?.guard;
    if (active && now < active.until) return active;
  }

  function update(now, dt, player, canFight, playerDown, policeStoppedFight, guardHeading) {
    for (const [actor, fight] of fights) {
      const { pedestrian, animate } = actor;
      const point = pedestrian.position;
      if (fight.kickX || fight.kickZ) {
        fight.x = point.x;
        fight.z = point.z;
        stepMeleePush(fight, dt, blocked);
        point.set(fight.x, ground(fight.x, fight.z), fight.z);
      }
      const dx = player.position.x - point.x, dz = player.position.z - point.z;
      const gap = Math.hypot(dx, dz);
      const down = now < (fight.downUntil ?? 0);
      const heading = Math.atan2(dx, dz);
      if (blocksMelee(guardHeading, heading)) fight.guardSince ??= now;
      else fight.guardSince = undefined;
      if (!down && (policeStoppedFight || now >= fight.until || gap > 12)) {
        if (fight.effect.kind === 'down') animate('idle', 0);
        actor.fighting = false;
        actor.sit?.();
        fights.delete(actor);
        continue;
      }
      let speed = 0;
      if (fight.strike) {
        const { at, heavy } = fight.strike;
        const impact = canFight && !playerDown && sampleMeleeStrike(fight.strike, now, point, player.position, blocked, guardHeading);
        if (impact || !canFight || playerDown || now >= at + meleeActiveTime) fight.strike = undefined;
        if (!impact && canFight && !playerDown && now >= at + meleeActiveTime) {
          fight.retreatUntil = at + meleeActiveTime + whiffStepTime;
        }
        if (impact) {
          const guarded = blocksMelee(impact.guard, impact.heading);
          const stopped = guarded && !heavy;
          const guardBroken = guarded && heavy;
          if (stopped) {
            fight.effect.blocked = true;
            fight.nextPunch += blockedRecovery;
          }
          if (guardBroken) {
            fight.effect.guardBroken = true;
            fight.nextPunch += impact.at - at + guardBreakRecovery - meleeStyle('npc', heavy).recovery;
          }
          const knockedDown = !stopped && takeMeleeHit(playerDamage, impact.at, heavy, guardBroken);
          if (!reducedMotion?.matches) holdMeleePose(fight.effect, now,
            stopped ? 'block' : knockedDown ? 'down' : guardBroken ? 'break' : heavy ? 'heavy' : 'hit');
          onHit(knockedDown, now, impact.heading, stopped, actor, impact.at, meleeStyle('npc', heavy).force, heavy, guardBroken);
        }
      }
      const { kind, heavy, guardBroken } = fight.effect;
      const recovering = now - (fight.effect.hitAt ?? fight.effect.at) < (kind === 'swing'
        ? punchDuration(meleeStyle('npc', heavy), false, fight.effect)
        : kind === 'hit' ? hitStagger(heavy, guardBroken) + 40 : 0);
      const retreating = recovering && now < (fight.retreatUntil ?? 0);
      if (!down && (!recovering || retreating) && canFight && !playerDown && Math.abs(player.position.y - point.y) < 1.25) {
        if (!retreating && fight.bracePending) {
          fight.bracePending = false;
          if (meleeContact(point, player.position, fight.effect.heading + Math.PI, blocked, 1.75)) {
            fight.guard = { heading, until: now + braceTime };
            fight.lastQuick = undefined;
          }
        }
        const defending = guard(actor, now);
        if (!defending) pedestrian.rotation.y = heading;
        if (!retreating && !defending && gap < 1.44 && now >= fight.nextPunch && meleeContact(point, player.position, heading, blocked)) {
          fight.left = !fight.left;
          // Leave room for a quick check if a guard is new or just outside heavy reach.
          const heavy = gap <= 1.35 && now - (fight.guardSince ?? now) >= 220;
          const style = meleeStyle('npc', heavy);
          fight.effect = { kind: 'swing', at: now, heading, character: 'npc', left: fight.left, heavy };
          fight.strike = { at: now + style.windup, heading, heavy };
          fight.nextPunch = now + punchDuration(style, false) + (fight.left ? 270 : 460);
          onSwing?.(heavy, point);
        } else if (gap > .02 && gap < (retreating ? 2.35 : 9) && dt > 0 &&
            (!defending || blocksMelee(defending.heading, heading + Math.PI))) {
          const approach = retreating ? -1.45 * dt : Math.min(2.65 * dt, Math.max(0, gap - 1.28));
          const circle = !retreating && !defending && gap < 1.65 && now < fight.nextPunch ? (fight.left ? .95 : -.95) * dt : 0;
          const { x, z } = point;
          slideOnFoot(point, (dx * approach - dz * circle) / gap, (dz * approach + dx * circle) / gap,
            (x, z, radius) => Math.abs(point.y - ground(x, z)) >= 1.25 || blocked(x, z, radius));
          speed = Math.hypot(point.x - x, point.z - z) / dt;
          if (speed) point.y = ground(point.x, point.z);
        }
      }
      animate(speed ? 'walk' : 'idle', dt, retreating ? -speed : speed);
      poseMelee(actor, fight.effect, now, guard(actor, now)?.heading, ground, blocked, reducedMotion, speed);
    }
  }

  function* targets(now) {
    for (const group of [sidewalk.walkers, cafes.patrons]) {
      for (const actor of group) {
        if (actor.pedestrian.visible && now >= (fights.get(actor)?.downUntil ?? 0)) {
          yield { actor, position: actor.pedestrian.position };
        }
      }
    }
  }

  return { hit, guard, update, targets, cancelStrikes() {
    for (const fight of fights.values()) {
      fight.strike = undefined;
      fight.retreatUntil = undefined;
    }
  } };
}
