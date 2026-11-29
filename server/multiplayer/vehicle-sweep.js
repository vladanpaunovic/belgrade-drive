import { angleDelta } from '../../src/driving.js';

// A route follower must clear its whole path, including the arc of a turning bumper.
export function sweepVehicle(from, to, contactAt) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const turn = angleDelta(to.heading, from.heading);
  const bend = (to.bend ?? 0) - (from.bend ?? 0);
  const distance = Math.hypot(dx, dz) + (Math.abs(turn) + Math.abs(bend)) * Math.hypot(from.length, from.width) / 2;
  const steps = Math.max(1, Math.ceil(distance / .18));
  const poseAt = fraction => ({
    x: from.x + dx * fraction, z: from.z + dz * fraction, heading: from.heading + turn * fraction,
    ...(bend && { bend: (from.bend ?? 0) + bend * fraction }),
  });
  for (let i = 1; i <= steps; i++) {
    let blocked = i / steps, free = (i - 1) / steps;
    let contact = contactAt(poseAt(blocked));
    if (!contact) continue;
    for (let j = 0; j < 6; j++) {
      const middle = (free + blocked) / 2;
      const hit = contactAt(poseAt(middle));
      if (hit) {
        contact = hit;
        blocked = middle;
      } else free = middle;
    }
    return { fraction: free, pose: poseAt(free), contact };
  }
  return { fraction: 1, pose: to };
}
