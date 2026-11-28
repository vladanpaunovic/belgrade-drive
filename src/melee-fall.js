import { MathUtils, Vector2 } from 'three';
import { knockdownTime } from './melee.js';

const contacts = [[.68, .14], [1, .18], [1.30, .22], [1.69, .17]];
const step = 1 / 120;
const settle = .9;
const rise = 1.14;
const maxTilt = 1.72;

export function sampleMeleeFall(effect, now, origin, heading, ground, blocked) {
  const elapsed = Math.max(0, (now - effect.at) / 1000);
  if (!effect.fall) {
    const impact = effect.heading ?? heading + Math.PI;
    const impulse = MathUtils.clamp(1.6 + (effect.force ?? 3) * .38, 2.6, 4);
    effect.fall = {
      tilt: new Vector2(),
      velocity: new Vector2(Math.sin(impact), Math.cos(impact)).multiplyScalar(impulse),
      time: 0,
    };
  }
  const fall = effect.fall;
  const { tilt, velocity } = fall;
  let wall, wallX, wallZ, penetration;
  function inspect(direction) {
    const angle = direction.length();
    const span = angle ? Math.sin(angle) / angle : 1;
    const height = Math.cos(angle);
    const lift = .24 * Math.sin(angle);
    wall = undefined;
    penetration = 0;
    for (const [distance, radius] of contacts) {
      const x = origin.x + direction.x * distance * span;
      const z = origin.z + direction.y * distance * span;
      if (!wall) {
        wall = blocked(x, z, radius);
        wallX = x;
        wallZ = z;
      }
      penetration = Math.max(penetration, ground(x, z) + radius - origin.y - distance * height - lift);
    }
    return lift;
  }

  function fitWall(direction) {
    let lift = inspect(direction);
    while (wall && direction.lengthSq() > .001) {
      direction.multiplyScalar(.8);
      lift = inspect(direction);
    }
    if (wall) {
      direction.set(0, 0);
      return 0;
    }
    return lift + penetration;
  }

  const next = new Vector2();
  // Recheck against the current rendered foot position as room recoil moves it.
  fitWall(tilt);
  const end = Math.min(elapsed, settle);
  while (fall.time + step <= end) {
    fall.time += step;
    const angle = tilt.length();
    velocity.addScaledVector(tilt, angle ? 8.9 * Math.sin(angle) / angle * step : 0).multiplyScalar(.985);
    next.copy(tilt).addScaledVector(velocity, step).clampLength(0, maxTilt);
    inspect(next);
    if (wall) {
      fall.wall ??= fall.time;
      if (wall.distance) {
        const nx = wall.distance(wallX + .01, wallZ) - wall.distance(wallX - .01, wallZ);
        const nz = wall.distance(wallX, wallZ + .01) - wall.distance(wallX, wallZ - .01);
        const normalSq = nx * nx + nz * nz;
        const inward = velocity.x * nx + velocity.y * nz;
        if (normalSq > 1e-8 && inward < 0) {
          velocity.x -= nx * inward / normalSq;
          velocity.y -= nz * inward / normalSq;
          next.copy(tilt).addScaledVector(velocity, step).clampLength(0, maxTilt);
          inspect(next);
        }
      }
      if (wall) {
        velocity.set(0, 0);
        fall.time = end;
        break;
      }
    }
    if (penetration) {
      // Settle at the last clear angle, including against an uphill curb.
      const span = next.sub(tilt);
      let low = 0, high = 1;
      for (let i = 0; i < 5; i++) {
        const fraction = (low + high) / 2;
        inspect(velocity.copy(tilt).addScaledVector(span, fraction));
        if (wall || penetration) high = fraction;
        else low = fraction;
      }
      tilt.addScaledVector(span, low);
      velocity.set(0, 0);
      fall.time = end;
      break;
    }
    tilt.copy(next);
  }

  const recovery = MathUtils.smoothstep(elapsed, rise, knockdownTime / 1000);
  next.copy(tilt).multiplyScalar(1 - recovery);
  const lift = fitWall(next);
  const tuck = fall.wall ? MathUtils.smoothstep(elapsed, fall.wall, fall.wall + .26) *
    (1 - MathUtils.smoothstep(tilt.length(), .4, 1.3)) * (1 - recovery) : 0;
  return { x: next.x, z: next.y, lift, tuck, recovery };
}
