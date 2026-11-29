// Lower edge of the sightline between the look-ahead target and the desired camera.
export function cameraRayFloor(station, distance, gaze, focusY, eyeY) {
  return focusY + (eyeY - focusY) * (gaze + station) / (gaze + distance) - .15;
}

export function sweepCameraArm(origin, yaw, lateral, distance, blocked, firstStep = .32) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const dx = sin + cos * lateral, dz = cos - sin * lateral;
  let clear = 0;
  let step = firstStep;
  while (clear < distance) {
    const check = Math.min(clear + step, distance);
    if (blocked(origin.x + check * dx, origin.z + check * dz, check)) break;
    clear = check;
    step = .32;
  }
  return clear;
}
