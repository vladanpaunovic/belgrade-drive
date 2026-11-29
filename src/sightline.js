// Test the open segment, leaving the endpoint on the surface being looked at.
export function clearSight(from, to, blocked) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const steps = Math.ceil(Math.hypot(dx, dy, dz));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (blocked(from.x + dx * t, from.z + dz * t, .08, from.y + dy * t)) return false;
  }
  return true;
}
