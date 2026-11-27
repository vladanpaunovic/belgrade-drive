const meleeRange = 1.55;
export const knockdownTime = 1800;
export const meleeStagger = 160;
export const counterWindow = 520;
export const blockedRecovery = 240;
export const punchWindup = (style, counter) => counter ? Math.round(style.windup * .78) : style.windup;
export const punchDuration = (style, counter, blocked) =>
  punchWindup(style, counter) + style.recovery + (blocked ? blockedRecovery : 0);
export const punchForce = (style, counter) => counter ? style.force * 1.24 : style.force;

export function blocksMelee(heading, impactHeading) {
  return heading !== undefined && Math.cos(heading - impactHeading) <= -.5;
}

const styles = {
  miki: { windup: 440, recovery: 465, force: 3.5, arc: .32 },
  caci: { windup: 385, recovery: 365, force: 2.9, arc: .45 },
  student: { windup: 340, recovery: 275, force: 2.55, arc: .12 },
  npc: { windup: 460, recovery: 500, force: 2.85, arc: .27 },
};

export const meleeStyle = character => Object.hasOwn(styles, character) ? styles[character] : styles.miki;

export function clearMeleePath(a, b, blocked) {
  return [.25, .5, .75].every(t => !blocked(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, .12));
}

export function takeMeleeHit(state, now) {
  state.hits = now - (state.lastHit ?? -Infinity) > 6500 ? 1 : (state.hits ?? 0) + 1;
  state.lastHit = now;
  if (state.hits < 4) return false;
  state.hits = 0;
  state.downUntil = now + knockdownTime;
  return true;
}

export function meleeContact(origin, point, heading, blocked, range = meleeRange) {
  const dx = point.x - origin.x, dz = point.z - origin.z;
  const distance = Math.hypot(dx, dz);
  return distance <= range && Math.abs((point.y ?? 0) - (origin.y ?? 0)) < 1.25 &&
    (distance < .32 || dx * Math.sin(heading) + dz * Math.cos(heading) > distance * .55) &&
    clearMeleePath(origin, point, blocked);
}

export function pushMelee(body, heading, force, down) {
  const speed = down ? force * 1.5 : force;
  body.kickX = Math.sin(heading) * speed;
  body.kickZ = Math.cos(heading) * speed;
}

export function stepMeleePush(body, dt, blocked) {
  if (!body.kickX && !body.kickZ) return;
  const decay = Math.exp(-12 * dt);
  const distance = (1 - decay) / 12;
  const x = body.x + body.kickX * distance, z = body.z + body.kickZ * distance;
  if (blocked(x, z, .34) || Math.hypot(body.kickX, body.kickZ) < .08) {
    body.kickX = body.kickZ = 0;
    return;
  }
  body.x = x;
  body.z = z;
  body.kickX *= decay;
  body.kickZ *= decay;
}

export function meleeTarget(origin, heading, candidates, blocked) {
  let nearest;
  let range = 1.8;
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
