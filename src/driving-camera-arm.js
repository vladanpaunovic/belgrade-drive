import { damp } from './driving.js';

const sideAngles = [.42, .70, .98, 1.22];

export function sweepCameraArm(origin, yaw, lateral, distance, blocked, firstStep = .32) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const dx = sin + cos * lateral, dz = cos - sin * lateral;
  let clear = 0;
  let step = firstStep;
  while (clear < distance) {
    const check = Math.min(clear + step, distance);
    if (blocked(origin.x + check * dx, origin.z + check * dz)) break;
    clear = check;
    step = .32;
  }
  return clear;
}

export function createDrivingCameraArm(blocked) {
  let offset = 0, goal = 0;
  let blockedFor = 0, clearFor = 0;
  return {
    reset() {
      offset = goal = blockedFor = clearFor = 0;
    },
    update(origin, yaw, lateral, distance, dt) {
      // Check close to the pivot before taking full steps, so a thin blocker cannot be skipped.
      const sweep = angle => sweepCameraArm(origin, yaw + angle, lateral, distance, blocked, .16);
      const straight = sweep(0);
      const usable = Math.min(distance, 3.8);
      const sideWorks = goal !== 0 && sweep(goal) >= usable - .35;
      const straightWorks = straight >= (sideWorks ? usable : Math.min(distance, 3.15));
      clearFor = straightWorks ? clearFor + dt : 0;
      if (clearFor >= .22) goal = 0;
      if (!straightWorks && !sideWorks) {
        blockedFor += dt;
        if (blockedFor >= .16) {
          blockedFor = 0;
          // Keep the selected side while it works. Look across the car only if that side stays blocked.
          const side = Math.sign(goal);
          const options = side
            ? [...sideAngles.map(angle => angle * side), ...sideAngles.map(angle => -angle * side)]
            : sideAngles.flatMap(angle => [angle, -angle]);
          goal = options.find(angle => sweep(angle) >= usable) ?? goal;
        }
      } else blockedFor = 0;

      const turn = damp(0, goal - offset, 9, dt);
      const turnLimit = 2.7 * dt;
      offset += Math.max(-turnLimit, Math.min(turnLimit, turn));
      if (!goal && Math.abs(offset) < .001) offset = 0;
      // The eased bearing has its own sweep. A clear destination does not clear the turn to it.
      return { yaw: yaw + offset, arm: offset ? sweep(offset) : straight };
    },
  };
}
