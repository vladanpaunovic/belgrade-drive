export const meleeRange = 2.05;
export const meleeCooldown = 560;
export const knockdownTime = 1800;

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

export function meleeTarget(origin, heading, candidates, blocked) {
  let nearest;
  let range = meleeRange;
  for (const candidate of candidates) {
    const point = candidate.position;
    const dx = point.x - origin.x, dz = point.z - origin.z;
    const distance = Math.hypot(dx, dz);
    if (distance < range && Math.abs(point.y - origin.y) < 1.25 &&
        (distance < .32 || dx * Math.sin(heading) + dz * Math.cos(heading) > distance * .22) &&
        clearMeleePath(origin, point, blocked)) {
      range = distance;
      nearest = candidate;
    }
  }
  return nearest;
}
