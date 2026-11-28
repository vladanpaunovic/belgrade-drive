import { blockedRecovery, blocksMelee, meleeActiveTime, meleeContact, meleeStagger, meleeStyle, punchDuration, pushMelee, slideOnFoot, stepMeleePush, takeMeleeHit } from './melee.js';
import { poseMelee } from './melee-poses.js';

export function createNpcMelee({ sidewalk, cafes, blocked, ground, onHit, onSwing }) {
  const fights = new Map();
  const playerDamage = {};
  const style = meleeStyle('npc');

  function hit(actor, now, heading, force) {
    let fight = fights.get(actor);
    if (fight && now < (fight.downUntil ?? 0)) return false;
    if (!fight) {
      fight = { nextPunch: now + 580, left: false };
      fights.set(actor, fight);
      actor.fighting = true;
      actor.reaction = undefined;
      actor.stand?.();
    }
    const down = takeMeleeHit(fight, now);
    fight.effect = { kind: down ? 'down' : 'hit', at: now, heading };
    fight.strike = undefined;
    pushMelee(fight, heading, force, down);
    fight.until = down ? fight.downUntil : now + 5500;
    return fight.effect.kind;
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
      if (!down && (policeStoppedFight || now >= fight.until || gap > 12)) {
        pedestrian.rotation.x = 0;
        actor.fighting = false;
        actor.sit?.();
        fights.delete(actor);
        continue;
      }
      let speed = 0;
      if (fight.strike) {
        const { at, heading: aim } = fight.strike;
        if (!canFight || playerDown || now >= at + meleeActiveTime) fight.strike = undefined;
        else if (now >= at && meleeContact(point, player.position, aim, blocked)) {
          fight.strike = undefined;
          const guarded = blocksMelee(guardHeading, heading);
          if (guarded) {
            fight.effect.blocked = true;
            fight.nextPunch += blockedRecovery;
          }
          onHit(!guarded && takeMeleeHit(playerDamage, now), now, heading, guarded, actor);
        }
      }
      const recovering = now - fight.effect.at < (fight.effect.kind === 'swing'
        ? punchDuration(style, false, fight.effect.blocked) : meleeStagger + 40);
      if (!down && !recovering && canFight && !playerDown && Math.abs(player.position.y - point.y) < 1.25) {
        pedestrian.rotation.y = heading;
        if (gap < 1.44 && now >= fight.nextPunch && meleeContact(point, player.position, heading, blocked)) {
          fight.left = !fight.left;
          fight.effect = { kind: 'swing', at: now, heading, character: 'npc', left: fight.left };
          fight.strike = { at: now + style.windup, heading };
          fight.nextPunch = now + punchDuration(style, false) + (fight.left ? 270 : 460);
          onSwing?.();
        } else if (gap > .02 && gap < 9 && dt > 0) {
          const approach = Math.min(2.65 * dt, Math.max(0, gap - 1.28));
          const circle = gap < 1.65 && now < fight.nextPunch ? (fight.left ? .95 : -.95) * dt : 0;
          const { x, z } = point;
          slideOnFoot(point, (dx * approach - dz * circle) / gap, (dz * approach + dx * circle) / gap,
            (x, z, radius) => Math.abs(point.y - ground(x, z)) >= 1.25 || blocked(x, z, radius));
          speed = Math.hypot(point.x - x, point.z - z) / dt;
          if (speed) point.y = ground(point.x, point.z);
        }
      }
      animate(speed ? 'walk' : 'idle', dt, speed);
      poseMelee(actor, fight.effect, now);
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

  return { hit, update, targets };
}
