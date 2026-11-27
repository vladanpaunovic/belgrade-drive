import { clearMeleePath, takeMeleeHit } from './melee.js';
import { poseMelee } from './melee-poses.js';

export function createNpcMelee({ sidewalk, cafes, blocked, ground, onHit }) {
  const fights = new Map();
  const playerDamage = {};

  function hit(actor, now) {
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
    fight.effect = { kind: down ? 'down' : 'hit', at: now };
    fight.until = down ? fight.downUntil : now + 5500;
    return true;
  }

  function update(now, dt, player, canFight, playerDown) {
    for (const [actor, fight] of fights) {
      const { pedestrian, animate } = actor;
      const point = pedestrian.position;
      const dx = player.position.x - point.x, dz = player.position.z - point.z;
      const gap = Math.hypot(dx, dz);
      const down = now < (fight.downUntil ?? 0);
      const heading = Math.atan2(dx, dz);
      if (!down && (now >= fight.until || gap > 12)) {
        pedestrian.rotation.x = 0;
        actor.fighting = false;
        actor.sit?.();
        fights.delete(actor);
        continue;
      }
      let speed = 0;
      const recoiling = fight.effect.kind === 'hit' && now - fight.effect.at < 360;
      if (!down && !recoiling && canFight && !playerDown && Math.abs(player.position.y - point.y) < 1.25) {
        pedestrian.rotation.y = heading;
        if (gap < 1.65 && now >= fight.nextPunch && clearMeleePath(point, player.position, blocked)) {
          fight.effect = { kind: 'swing', at: now, heading };
          fight.nextPunch = now + 980;
          onHit(takeMeleeHit(playerDamage, now), now);
        } else if (gap > 1.45 && gap < 9) {
          const step = Math.min(2.65 * dt, gap - 1.45);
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
