const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function makeFootRoute(path, index) {
  const points = [path.points[0]];
  for (const point of path.points.slice(1)) {
    const [x, z] = points.at(-1);
    if (Math.hypot(point[0] - x, point[1] - z) > .05) points.push(point);
  }
  const legs = points.slice(1).map(([bx, bz], i) => {
    const [x, z] = points[i];
    const length = Math.hypot(bx - x, bz - z);
    return { x, z, dx: (bx - x) / length, dz: (bz - z) / length, length };
  });
  if (!legs.length) return;
  return {
    ...path, points, legs,
    crossing: path.crossingLeg === undefined ? undefined : legs[path.crossingLeg],
    speed: .93 + index % 7 * .075,
    pause: path.pause ?? 1.15 + index % 5 * .61,
    offset: (index * .61803398875 + .23) % 1,
  };
}

function project(leg, x, z) {
  return clamp((x - leg.x) * leg.dx + (z - leg.z) * leg.dz, 0, leg.length);
}

export function nearestFootPoint(route, x, z) {
  let nearest;
  for (const [index, leg] of route.legs.entries()) {
    const along = project(leg, x, z);
    const px = leg.x + along * leg.dx, pz = leg.z + along * leg.dz;
    const distance = Math.hypot(x - px, z - pz);
    if (!nearest || distance < nearest.distance) nearest = { index, along, distance };
  }
  return nearest;
}

export function startFootRoute(route, nearest, blocked) {
  const direction = route.offset < .5 ? 1 : -1;
  const index = route.crossing ? direction > 0 ? 0 : route.legs.length - 1 : nearest.index;
  const leg = route.legs[index];
  const margin = Math.min(.15, leg.length * .2);
  const desired = route.crossing ? leg.length * (direction > 0 ? .35 : .65)
    : clamp(nearest.along + (route.offset - .5) * 12, margin, leg.length - margin);
  for (const along of [desired, leg.length * .5, 0, leg.length]) {
    const x = leg.x + along * leg.dx, z = leg.z + along * leg.dz;
    if (!blocked(x, z, .24)) return { phase: 'walking', direction, index, x, z, clearFor: 0, wait: 0, speed: 0 };
  }
}

export function advanceFootRoute(route, walk, position, dt, canStep, traffic) {
  if (walk.phase === 'at-destination') {
    walk.wait -= dt;
    if (walk.wait > 0) return 0;
    walk.direction *= -1;
    walk.phase = 'walking';
  }
  const { x, z } = position;
  let leg = route.legs[walk.index];
  let end = route.points[walk.index + Number(walk.direction > 0)];
  if (Math.hypot(end[0] - x, end[1] - z) <= .028) {
    const next = walk.index + walk.direction;
    walk.clearFor = 0;
    if (next < 0 || next >= route.legs.length) {
      walk.phase = 'at-destination';
      walk.wait = walk.direction > 0 || !route.destination ? route.pause : 2.5;
      walk.speed = 0;
      return 0;
    }
    walk.index = next;
    walk.phase = 'walking';
    leg = route.legs[next];
    end = route.points[next + Number(walk.direction > 0)];
  }
  if (leg === route.crossing && walk.phase !== 'crossing') {
    walk.phase = 'at-kerb';
    walk.speed = 0;
    const space = canStep(x + leg.dx * walk.direction * .42, z + leg.dz * walk.direction * .42);
    walk.clearFor = space && !traffic(leg) ? walk.clearFor + dt : 0;
    if (walk.clearFor < .48) return 0;
    walk.phase = 'crossing';
  }
  const dx = end[0] - x, dz = end[1] - z;
  const distance = Math.hypot(dx, dz);
  if (distance < .0001) return 0;
  const crossing = walk.phase === 'crossing';
  const cruise = crossing ? 1.52 : route.speed * (walk.pace ?? 1);
  const next = route.legs[walk.index + walk.direction];
  const turnSpeed = !next || next === route.crossing ? 0 :
    cruise * clamp(.60 + .40 * (leg.dx * next.dx + leg.dz * next.dz), .44, 1);
  const limit = Math.min(cruise, Math.sqrt(turnSpeed ** 2 + 3.8 * distance));
  walk.speed += clamp(limit - walk.speed, -3.6 * dt, (crossing ? 4.8 : 2.4) * dt);
  const step = Math.min(distance, walk.speed * dt);
  if (!step) return 0;
  const moveX = dx / distance * step, moveZ = dz / distance * step;
  // Probe ahead so a walker can start stepping around a bin before reaching it.
  const look = Math.min(distance, .52) / Math.max(step, .0001);
  if (canStep(x + moveX * look, z + moveZ * look) && canStep(x + moveX, z + moveZ)) {
    walk.x = x + moveX;
    walk.z = z + moveZ;
    walk.avoidSide = 0;
    return step / Math.max(dt, .0001);
  }
  const preferred = walk.avoidSide || 1;
  for (const side of [preferred, -preferred]) {
    const sideX = (moveX - side * moveZ * 1.45) * .56;
    const sideZ = (moveZ + side * moveX * 1.45) * .56;
    const sx = x + sideX, sz = z + sideZ;
    const along = project(leg, sx, sz);
    if (Math.hypot(sx - leg.x - along * leg.dx, sz - leg.z - along * leg.dz) > .72) continue;
    if (!canStep(sx, sz) || !canStep(x + sideX * look, z + sideZ * look)) continue;
    walk.x = sx;
    walk.z = sz;
    walk.avoidSide = side;
    return Math.hypot(sideX, sideZ) / Math.max(dt, .0001);
  }
  walk.speed = Math.max(0, walk.speed - 4.2 * dt);
  return 0;
}

export function onCrossing(leg, x, z, margin) {
  const along = project(leg, x, z);
  return Math.hypot(x - leg.x - along * leg.dx, z - leg.z - along * leg.dz) <= margin;
}

function sweepAxis(position, velocity, min, max) {
  if (Math.abs(velocity) < .01) return position >= min && position <= max ? [-Infinity, Infinity] : [Infinity, -Infinity];
  const start = (min - position) / velocity, end = (max - position) / velocity;
  return start < end ? [start, end] : [end, start];
}

export function crossingThreat(leg, x, z, yaw, speed, halfLength, halfWidth, horizon = 3.2) {
  const px = x - leg.x, pz = z - leg.z;
  if (Math.hypot(px, pz) > leg.length + halfLength + 3 + horizon * Math.abs(speed)) return false;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const along = px * leg.dx + pz * leg.dz;
  const across = px * leg.dz - pz * leg.dx;
  const facingAlong = fx * leg.dx + fz * leg.dz;
  const facingAcross = fx * leg.dz - fz * leg.dx;
  const span = Math.abs(facingAlong) * halfLength + Math.abs(facingAcross) * halfWidth + .18;
  const band = Math.abs(facingAcross) * halfLength + Math.abs(facingAlong) * halfWidth + .68;
  const [beginAlong, endAlong] = sweepAxis(along, speed * facingAlong, -span, leg.length + span);
  const [beginAcross, endAcross] = sweepAxis(across, speed * facingAcross, -band, band);
  return Math.max(0, beginAlong, beginAcross) <= Math.min(horizon, endAlong, endAcross);
}
