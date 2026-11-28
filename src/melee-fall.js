import { MathUtils, Vector3 } from 'three';
import { knockdownTime } from './melee.js';

const { smoothstep: ease, lerp } = MathUtils;
const sides = ['left', 'right'];
const end = knockdownTime / 1000;
const point = new Vector3();
const shoulder = new Vector3();

// Knocks are authored as pelvis, trunk and support phases. The contact queries
// fit those targets to the street without moving the room-owned actor root.
export function poseMeleeFall({ pedestrian, pose }, effect, elapsed, ground, blocked) {
  const origin = pedestrian.position;
  const heading = pedestrian.rotation.y;
  const angle = (effect.heading ?? heading + Math.PI) - heading;
  const force = MathUtils.clamp(((effect.force ?? 3) - 2.6) * .045, 0, .12);
  const fall = effect.fall ??= {};
  if (fall.rig !== pose) {
    fall.rig = pose;
    fall.feet = sides.map(side => pose.fallFootAnchor(side));
  }
  const release = 1 - ease(elapsed, 1.52, end);
  const drop = ease(elapsed, .10, .57 - force);
  const turn = ease(elapsed, .075, .54 - force);
  const getUp = ease(elapsed, .96, 1.49);
  const liftHips = ease(elapsed, 1.12, 1.66);
  const compress = ease(elapsed, 0, .14) * (1 - ease(elapsed, .18, .34));
  const floorAbsorb = fall.floor === undefined ? 0 :
    ease(elapsed, fall.floor, fall.floor + .095) * (1 - ease(elapsed, fall.floor + .10, fall.floor + .30));
  const wallAbsorb = fall.wall === undefined ? 0 :
    ease(elapsed, fall.wall, fall.wall + .13) * (1 - ease(elapsed, fall.wall + .18, Math.max(.91, fall.wall + .30)));
  const swing = turn * (1 - getUp);
  const pitch = 1.54 * swing;
  const curl = Math.cos(angle) * (.36 * compress - .17 * swing + .20 * floorAbsorb) +
    .48 * getUp * (1 - liftHips);
  const chin = .23 * turn * release + .16 * floorAbsorb;
  const sink = (.19 * compress + .779 * drop + .065 * wallAbsorb - .020 * floorAbsorb) * (1 - liftHips);
  const travel = (.06 * compress + .63 * drop) * (1 - getUp);
  const handTravel = travel + .63 * drop * Math.max(0, getUp - ease(elapsed, 1.13, 1.49));
  let dx = Math.sin(angle), dz = Math.cos(angle);
  let wall, wallX, wallZ;
  let normalX, normalZ;
  const cos = Math.cos(heading), sin = Math.sin(heading);

  function floorGap(x, y, z, radius, depth) {
    const edge = radius * .71;
    const shoulder = depth * .71;
    return Math.max(
      ground(x, z) + depth - y,
      ground(x + edge, z) + shoulder - y,
      ground(x - edge, z) + shoulder - y,
      ground(x, z + edge) + shoulder - y,
      ground(x, z - edge) + shoulder - y,
    );
  }

  function inspect(p, radius) {
    if (wall) return;
    wall = blocked(p.x, p.z, radius);
    if (!wall) {
      // Keep the torso on the near side of thin posts or fences after a frame gap.
      const distance = Math.hypot(p.x - origin.x, p.z - origin.z);
      const checks = Math.ceil(distance / (.12 + radius));
      for (let i = 1; i < checks; i++) {
        const x = lerp(origin.x, p.x, i / checks), z = lerp(origin.z, p.z, i / checks);
        wall = blocked(x, z, radius);
        if (wall) {
          wallX = x;
          wallZ = z;
          return;
        }
      }
    }
    wallX = p.x;
    wallZ = p.z;
  }

  function body(x, z, scale = 1) {
    wall = undefined;
    pose.fallBody(x * pitch, z * pitch, z * travel, x * travel, sink * scale, curl * scale, chin * scale);
    pose.fallProbes(inspect);
  }

  body(dx, dz);
  if (wall) {
    fall.wall ??= elapsed;
    if (wall.distance) {
      const nx = wall.distance(wallX + .01, wallZ) - wall.distance(wallX - .01, wallZ);
      const nz = wall.distance(wallX, wallZ + .01) - wall.distance(wallX, wallZ - .01);
      const length = Math.hypot(nx, nz);
      if (length > 1e-4) {
        normalX = (nx * cos - nz * sin) / length;
        normalZ = (nx * sin + nz * cos) / length;
      }
    }
    const inward = Math.min(0, dx * (normalX ?? 0) + dz * (normalZ ?? 0));
    let safeX = inward ? dx - normalX * inward : 0;
    let safeZ = inward ? dz - normalZ * inward : 0;
    body(safeX, safeZ);
    if (wall) {
      safeX = safeZ = 0;
      body(0, 0);
    }
    if (!wall) {
      // Retain the wall-parallel motion, then recover as much inward travel as fits.
      let low = 0, high = 1;
      const wantX = dx, wantZ = dz;
      for (let i = 0; i < 8; i++) {
        const fraction = (low + high) * .5;
        body(lerp(safeX, wantX, fraction), lerp(safeZ, wantZ, fraction));
        if (wall) high = fraction;
        else low = fraction;
      }
      dx = lerp(safeX, wantX, low);
      dz = lerp(safeZ, wantZ, low);
      body(dx, dz);
    } else {
      // The room may place a standing shoulder beside a prop before the hit.
      dx = dz = 0;
      body(0, 0, 0);
    }
    if (inward && Math.hypot(safeX, safeZ) > .001) fall.glance = true;
  }
  let raise = 0;
  pose.fallProbes((p, radius, depth) => {
    raise = Math.max(raise, floorGap(p.x, p.y, p.z, radius, depth));
  });
  if (raise > .001) fall.floor ??= elapsed;
  pose.fallLift(raise);

  const free = (p, radius, depth) =>
    !blocked(p.x, p.z, radius) && floorGap(p.x, p.y, p.z, radius, depth) <= .002;
  const toWorld = (x, z) => point.set(origin.x + x * cos + z * sin, 0, origin.z - x * sin + z * cos);
  function groundAt(x, z) {
    const p = toWorld(x, z);
    return ground(p.x, p.z) - origin.y;
  }
  const plant = ease(elapsed, 0, .065) * (1 - ease(elapsed, 1.66, end));
  function plantFoot(side, index) {
    const anchor = fall.feet[index];
    const { ankle, toe } = anchor;
    const ankleY = Math.max(groundAt(ankle.x, ankle.z), groundAt(ankle.x + toe.x, ankle.z + toe.z)) -
      toe.y + .012;
    pose.fallFoot(side, anchor, ankleY, plant);
    if (!pose.fallLimbClear(side, false, p => !blocked(p.x, p.z, .115))) {
      pose.fallFoot(side, anchor, ankleY, plant, -.52);
    }
  }
  sides.forEach(plantFoot);
  let kneeLift = 0;
  function measureLeg(p, radius, depth) {
    kneeLift = Math.max(kneeLift, floorGap(p.x, p.y, p.z, radius, depth));
    return true;
  }
  for (const side of sides) pose.fallLimbClear(side, false, measureLeg);
  if (kneeLift > .002) {
    pose.fallLift(kneeLift * 2);
    sides.forEach(plantFoot);
  }

  for (const [index, side] of sides.entries()) {
    const sign = index === 0 ? 1 : -1;
    const lag = (Math.sin(angle) * sign >= 0 ? 0 : .071);
    const reach = ease(elapsed, .082 + lag, .33 + lag) * (1 - ease(elapsed, 1.27 + lag, 1.57 + lag));
    const support = ease(elapsed, .31 + lag, .58 + lag) * (1 - ease(elapsed, 1.16 + lag, 1.43 + lag));
    const x = sign * (.30 + .16 * reach - .10 * support) + dx * handTravel;
    const z = dz * (.20 * reach + (.23 + handTravel * .81) * support) + .13 * (1 - support);
    const y = lerp(1.36 - sink * .52 + .18 * wallAbsorb, groundAt(x, z) + .084, support * (1 - wallAbsorb));
    pose.fallHand(side, x, y, z, reach, support);
    if (pose.fallLimbClear(side, true, free)) continue;
    // Find a clear reach back into the torso's swept corridor before extending into the brace.
    pose.fallShoulder(side, shoulder);
    const tuckX = shoulder.x * .30;
    const tuckZ = shoulder.z * .30;
    const tuckY = shoulder.y + .80;
    let low = 0, high = 1;
    for (let i = 0; i < 6; i++) {
      const fraction = (low + high) * .5;
      pose.fallHand(side, lerp(tuckX, x, fraction), lerp(tuckY, y, fraction), lerp(tuckZ, z, fraction), 1, support);
      if (pose.fallLimbClear(side, true, free)) low = fraction;
      else high = fraction;
    }
    pose.fallHand(side, lerp(tuckX, x, low), lerp(tuckY, y, low), lerp(tuckZ, z, low), 1, support);
  }
}
