const meleeRange = 1.55;
export const meleeActiveTime = 95;
const maxMeleeSampleGap = 120;
export const knockdownTime = 1800;
export const meleeStagger = 220;
export const heavyStagger = 490;
const guardBreakStagger = 580;
export const guardBreakRecovery = 430;
export const heavyPace = .60;
export const counterWindow = 520;
export const blockedRecovery = 240;
export const punchWindup = (style, counter) => counter ? Math.round(style.windup * .78) : style.windup;
export const punchDuration = (style, counter, { blocked, guardBroken } = {}) =>
  punchWindup(style, counter) + (guardBroken ? guardBreakRecovery : style.recovery) + (blocked ? blockedRecovery : 0);
export const punchForce = (style, counter) => counter ? style.force * 1.24 : style.force;
export const hitStagger = (heavy, guardBroken) => guardBroken ? guardBreakStagger : heavy ? heavyStagger : meleeStagger;

export function blocksMelee(heading, impactHeading) {
  return heading !== undefined && Math.cos(heading - impactHeading) <= -.5;
}

const styles = {
  miki: { windup: 440, recovery: 465, force: 4.2, arc: .34, coil: .46, drive: .32 },
  caci: { windup: 385, recovery: 365, force: 3.3, arc: .54, coil: .51, drive: .19 },
  student: { windup: 340, recovery: 275, force: 2.55, arc: .12, coil: .20, drive: .13 },
  npc: { windup: 460, recovery: 500, force: 2.85, arc: .27, coil: .32, drive: .23 },
};

const heavyStyles = Object.fromEntries(Object.entries(styles).map(([character, { force }]) =>
  [character, { windup: 640, recovery: 720, force: force * 1.48, arc: .56, coil: .82, drive: .50 }]));

export const meleeStyle = (character, heavy) => (heavy ? heavyStyles : styles)[Object.hasOwn(styles, character) ? character : 'miki'];

export function clearMeleePath(a, b, blocked) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const steps = Math.max(2, Math.ceil(Math.hypot(dx, dz) / .18));
  for (let i = 1; i < steps; i++) {
    if (blocked(a.x + dx * i / steps, a.z + dz * i / steps, .12)) return false;
  }
  return true;
}

export function takeMeleeHit(state, now, heavy, guardBroken) {
  const weight = heavy && !guardBroken ? 2 : 1;
  state.hits = (now - (state.lastHit ?? -Infinity) > 6500 ? 0 : (state.hits ?? 0)) + weight;
  state.lastHit = now;
  if (state.hits < 4) return false;
  state.hits = 0;
  state.downUntil = now + knockdownTime;
  return true;
}

export function meleeContact(origin, point, heading, blocked, range = meleeRange) {
  const dx = point.x - origin.x, dz = point.z - origin.z;
  const distance = Math.hypot(dx, dz);
  // A torso can overlap the punch lane at close range, but its center must stay in front.
  const front = dx * Math.sin(heading) + dz * Math.cos(heading);
  const cone = .66 * Math.min(1, Math.max(0, (distance - .34) / .66));
  return distance <= range && Math.abs((point.y ?? 0) - (origin.y ?? 0)) < 1.25 &&
    (distance === 0 || front > distance * Math.max(.05, cone)) && clearMeleePath(origin, point, blocked);
}

const contactPoint = ({ x, y = 0, z }) => ({ x, y, z });
const interpolatePoint = (from, to, fraction) => ({
  x: from.x + (to.x - from.x) * fraction,
  y: from.y + ((to.y ?? 0) - from.y) * fraction,
  z: from.z + (to.z - from.z) * fraction,
});

export function sampleMeleeStrike(strike, now, origin, target, blocked, guard, guardUntil = Infinity) {
  const { at, heading, heavy, sample } = strike;
  const end = at + meleeActiveTime;
  const contact = (time, from, to, defense) =>
    meleeContact(from, to, heading, blocked, heavy ? 1.4 : meleeRange) && {
      at: time, guard: defense,
      heading: from.x === to.x && from.z === to.z ? heading : Math.atan2(to.x - from.x, to.z - from.z),
    };
  if (now >= at && sample && sample.at < now && now - sample.at <= maxMeleeSampleGap) {
    // Reconstruct elapsed contact before replacing a sample, even when this frame is still active.
    const first = Math.max(at, sample.at);
    const last = Math.min(now, end - .001);
    const steps = Math.max(1, Math.ceil((last - first) / 16));
    for (let i = 0; i <= steps && first <= last; i++) {
      const time = i === steps ? last : first + (last - first) * i / steps;
      if (time >= now) break; // The observed endpoint uses the current guard below.
      const fraction = (time - sample.at) / (now - sample.at);
      const impact = contact(time, interpolatePoint(sample.origin, origin, fraction),
        interpolatePoint(sample.target, target, fraction), time < sample.guardUntil ? sample.guard : undefined);
      if (impact) return impact;
    }
  }
  if (now < end) {
    if (now >= at) {
      const impact = contact(now, origin, target, guard);
      if (impact) return impact;
    }
    strike.sample = { at: now, origin: contactPoint(origin), target: contactPoint(target), guard, guardUntil };
  }
}

export function sampleMeleeTargets(strike, now, origin, candidates, blocked) {
  if (now < strike.at - maxMeleeSampleGap) return;
  const tracks = new Map();
  let first;
  for (const { target, position, guard, guardUntil } of candidates) {
    const track = strike.tracks?.get(target) ?? { at: strike.at, heading: strike.heading, heavy: strike.heavy };
    const impact = sampleMeleeStrike(track, now, origin, position, blocked, guard, guardUntil);
    // Keep the first candidate in stable iteration order on equal contact times.
    if (impact && (!first || impact.at < first.impact.at)) first = { target, impact };
    tracks.set(target, track);
  }
  strike.tracks = tracks;
  return first;
}

export function pushMelee(body, heading, force, down) {
  const speed = down ? force * 1.5 : force;
  body.kickX = Math.sin(heading) * speed;
  body.kickZ = Math.cos(heading) * speed;
}

export function slideOnFoot(body, dx, dz, blocked) {
  if (!dx && !dz) return;
  const { x, z } = body;
  const radius = .34;
  if (dx && dz && !blocked(x + dx, z + dz, radius)) {
    body.x += dx;
    body.z += dz;
    return;
  }
  // Try the larger component first so a glancing impact keeps its wall-parallel motion.
  if (Math.abs(dx) >= Math.abs(dz) && dx && !blocked(x + dx, z, radius)) body.x += dx;
  else if (dz && !blocked(x, z + dz, radius)) body.z += dz;
  else if (dx && !blocked(x + dx, z, radius)) body.x += dx;
}

export function stepMeleePush(body, dt, blocked) {
  if (!body.kickX && !body.kickZ) return;
  if (Math.hypot(body.kickX, body.kickZ) < .08) {
    body.kickX = body.kickZ = 0;
    return;
  }
  const decay = Math.exp(-12 * dt);
  const distance = (1 - decay) / 12;
  const steps = Math.max(1, Math.ceil(Math.hypot(body.kickX, body.kickZ) * distance / .12));
  for (let i = 0; i < steps; i++) {
    const { x, z } = body;
    const dx = body.kickX * distance / steps, dz = body.kickZ * distance / steps;
    const nextX = x + dx, nextZ = z + dz;
    const obstacle = blocked(nextX, nextZ, .34);
    if (!obstacle) {
      body.x = nextX;
      body.z = nextZ;
      continue;
    }
    if (obstacle.distance) {
      // Deflect against the actual face instead of stopping along a world axis.
      const nx = obstacle.distance(nextX + .01, nextZ) - obstacle.distance(nextX - .01, nextZ);
      const nz = obstacle.distance(nextX, nextZ + .01) - obstacle.distance(nextX, nextZ - .01);
      const squared = nx * nx + nz * nz;
      const inward = body.kickX * nx + body.kickZ * nz;
      if (squared > 1e-8 && inward < 0) {
        body.kickX -= nx * inward / squared;
        body.kickZ -= nz * inward / squared;
        slideOnFoot(body, body.kickX * distance / steps, body.kickZ * distance / steps, blocked);
        if (body.x === x && body.z === z) body.kickX = body.kickZ = 0;
        continue;
      }
    }
    slideOnFoot(body, dx, dz, blocked);
    if (body.x === x) body.kickX = 0;
    if (body.z === z) body.kickZ = 0;
  }
  body.kickX *= decay;
  body.kickZ *= decay;
}

export function meleeTarget(origin, heading, candidates, blocked) {
  let nearest;
  let range = 1.75;
  for (const candidate of candidates) {
    const point = candidate.position;
    const dx = point.x - origin.x, dz = point.z - origin.z;
    const distance = Math.hypot(dx, dz);
    if (meleeContact(origin, point, heading, blocked, range)) {
      range = distance;
      nearest = candidate;
    }
  }
  return nearest;
}
