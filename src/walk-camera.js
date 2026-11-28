import { damp } from './driving.js';

export function clearCameraArm(origin, yaw, lateral, distance, blocked) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const dx = sin + cos * lateral, dz = cos - sin * lateral;
  let clear = 0;
  while (clear < distance) {
    const check = Math.min(clear + .32, distance);
    if (blocked(origin.x + check * dx, origin.z + check * dz)) break;
    clear = check;
  }
  return clear;
}

const fightAngles = [.88, -.88];
const wallAngles = [1.05, -1.05, 1.57, -1.57, 2.09, -2.09];
const recoveryFractions = [.25, .5, .75, 1];
const wallMin = 1.9;

export function createWalkFraming() {
  let angle = 0, wallSide = 0, fightSide = 0;
  let blend = 0, wallBlend = 0, focusX = 0, focusZ = 0;
  return {
    reset() {
      angle = wallSide = fightSide = blend = wallBlend = focusX = focusZ = 0;
    },
    update({ origin, yaw, lateral, distance, blocked, opponent, manual, dt }) {
      const sweep = (offset, reach = distance) => clearCameraArm(origin, yaw + offset, lateral, reach, blocked);
      const base = sweep(0);
      const dx = opponent ? opponent.x - origin.x : 0, dz = opponent ? opponent.z - origin.z : 0;
      const gap = Math.hypot(dx, dz);
      const fighting = gap > .1 && !manual;
      const shoulder = Math.atan(lateral);
      const bearing = Math.atan2(dx, dz) - yaw - shoulder;
      const composition = offset => {
        const separation = Math.abs(Math.sin(bearing - offset));
        const toward = Math.cos(bearing - offset);
        return Math.min(.86, separation) - .12 * Math.max(0, toward);
      };

      // Start turning while the remaining boom is long enough to keep the player in frame.
      const wallThreshold = wallSide ? 2.72 : manual ? 1.3 : 2.24;
      if (base >= Math.min(distance, wallThreshold)) wallSide = 0;
      else if (!wallSide || sweep(wallSide, wallMin) < wallMin) {
        let best = -Infinity;
        wallSide = 0;
        for (const offset of wallAngles) {
          const reach = sweep(offset);
          if (reach < wallMin) continue;
          const score = Math.min(reach, 3.3) - .42 * Math.abs(offset) + (fighting ? .72 * composition(offset) : 0);
          if (score > best) { best = score; wallSide = offset; }
        }
      }

      if (fighting && !wallSide) {
        let side = 0, best = composition(0) + (fightSide === 0 ? .13 : 0);
        for (const offset of fightAngles) {
          const score = composition(offset) - .23 + (fightSide === offset ? .13 : 0);
          const reach = Math.min(2.75, distance);
          if (score > best && sweep(offset, reach) >= reach) { best = score; side = offset; }
        }
        fightSide = side;
      } else if (!fighting) fightSide = 0;

      const desired = wallSide || fightSide;
      angle = damp(angle, desired, wallSide ? 11 : manual ? 12 : 7.5, dt);
      if (!desired && Math.abs(angle) < .001) angle = 0;
      let arm = angle ? sweep(angle) : base;
      let shortened = false;
      if (arm < 1.3 && (wallSide || (angle && base >= wallMin))) {
        // At a sudden obstruction, take the nearest usable intermediate ray before the boom collapses.
        for (const fraction of recoveryFractions) {
          const candidate = angle + (desired - angle) * fraction;
          const reach = sweep(candidate);
          if (reach < wallMin) continue;
          angle = candidate;
          arm = reach;
          shortened = true;
          break;
        }
      }
      blend = damp(blend, fighting ? 1 : 0, 8, dt);
      if (!fighting && blend < .001) blend = 0;
      const towardOpponent = fighting ? .5 : 0;
      focusX = damp(focusX, dx * towardOpponent, 10, dt);
      focusZ = damp(focusZ, dz * towardOpponent, 10, dt);
      wallBlend = wallSide ? Math.min(1, Math.abs(angle)) : damp(wallBlend, 0, 10, dt);
      if (!wallSide && wallBlend < .001) wallBlend = 0;
      return { angle, arm, blend, wallBlend, protectReach: Boolean(wallSide) || shortened, focusX, focusZ };
    },
  };
}
