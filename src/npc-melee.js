import { blockedRecovery, blocksMelee, meleeContact, meleeStagger, meleeStyle, punchDuration, pushMelee, stepMeleePush, takeMeleeHit } from './melee.js';
import { poseMelee } from './melee-poses.js';

export function createNpcMelee({ sidewalk, cafes, blocked, ground, onHit }) {
  const fights = new Map();
  const playerDamage = {};
  const style = meleeStyle('npc');

  function hit(actor, now, heading, force) {
    let fight = fights.get(actor);
    if (fight && now < (fight.downUntil ?? 0)) return false;
    if (!fight) {
      fight = { nextPunch: now + 670 };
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
      if (fight.strike && now >= fight.strike.at) {
        if (canFight && !playerDown && meleeContact(point, player.position, fight.strike.heading, blocked)) {
          const blocked = blocksMelee(guardHeading, heading);
          if (blocked) {
            fight.effect.blocked = true;
            fight.nextPunch += blockedRecovery;
          }
          onHit(!blocked && takeMeleeHit(playerDamage, now), now, heading, blocked, actor);
        }
        fight.strike = undefined;
      }
      const recovering = now - fight.effect.at < (fight.effect.kind === 'swing'
        ? punchDuration(style, false, fight.effect.blocked) : meleeStagger + 40);
      if (!down && !recovering && canFight && !playerDown && Math.abs(player.position.y - point.y) < 1.25) {
        pedestrian.rotation.y = heading;
        if (gap < 1.44 && now >= fight.nextPunch && meleeContact(point, player.position, heading, blocked)) {
          fight.effect = { kind: 'swing', at: now, heading, character: 'npc', left: !fight.effect.left };
          fight.strike = { at: now + style.windup, heading };
          fight.nextPunch = now + punchDuration(style, false);
        } else if (gap > 1.25 && gap < 9) {
          const step = Math.min(2.65 * dt, gap - 1.25);
          const x = point.x + dx * step / gap, z = point.z + dz * step / gap;
          const y = ground(x, z);
          if (Math.abs(point.y - y) < 1.25 && !blocked(x, z, .27)) {
            point.set(x, y, z);
            speed = 2.65;
          }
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
