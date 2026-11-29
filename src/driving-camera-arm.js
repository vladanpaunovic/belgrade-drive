import { sweepCameraArm } from './camera-arm.js';
import { damp } from './driving.js';

const sideAngles = [.42, .70, .98, 1.22];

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
      const currentReach = goal ? sweep(goal) : straight;
      const sideWorks = goal !== 0 && currentReach >= usable - .35;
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
          let best = goal;
          let reach = currentReach;
          for (const angle of options) {
            const clearance = sweep(angle);
            if (clearance >= usable) { best = angle; reach = clearance; break; }
            if (clearance > reach + .32) { best = angle; reach = clearance; }
          }
          // Even in an enclosed corner, a partial side view can show the whole car.
          goal = reach >= straight + .64 ? best : 0;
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
