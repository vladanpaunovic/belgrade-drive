import { clearMeleePath } from './melee.js';

const responseTime = 9000;
const warningTime = 4000;
const pace = 3.2;
export const policeWarning = 'Police: Break it up. Fighting paused.';

export function dispatchPolice(suspect, now, blocked) {
  for (const offset of [1, -1, .4, -.4, 2, -2, Math.PI, 0]) {
    const heading = suspect.heading + offset;
    const dx = Math.sin(heading), dz = Math.cos(heading);
    let distance = .4;
    for (; distance <= 6; distance += .4) {
      if (blocked(suspect.x + dx * distance, suspect.z + dz * distance, .34)) break;
    }
    if (distance < 4.4) continue;
    const spawn = distance - .4;
    return { x: suspect.x + dx * spawn, z: suspect.z + dz * spawn, heading: heading + Math.PI,
      speed: 0, approachesAt: now + 850, until: now + responseTime, warned: false };
  }
}

export function advancePolice(officer, suspect, now, dt, blocked) {
  if (now >= officer.until) return false;
  if (officer.warned) return true;
  if (!suspect) return false;
  if (now < officer.approachesAt) return true;
  const dx = suspect.x - officer.x, dz = suspect.z - officer.z;
  const gap = Math.hypot(dx, dz);
  if (gap > 22) return false;
  officer.heading = Math.atan2(dx, dz);
  officer.speed = 0;
  if (gap <= 1.85 && clearMeleePath(officer, suspect, blocked)) {
    officer.warned = true;
    officer.until = now + warningTime;
  } else if (gap > 1.55) {
    const step = Math.min(pace * dt, gap - 1.55);
    const x = officer.x + dx * step / gap, z = officer.z + dz * step / gap;
    if (step > 0 && !blocked(x, z, .34)) {
      officer.x = x;
      officer.z = z;
      officer.speed = pace;
    }
  }
  return true;
}
