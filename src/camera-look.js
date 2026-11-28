import { angleDelta, damp } from './driving.js';

const recenterDelay = 1300;
const recenterSpeed = 1.8;

export function createCameraLook(initialYaw) {
  let yaw = initialYaw;
  let pitch = 0;
  let recenterAt;
  let drag;

  return {
    get yaw() { return yaw; },
    get pitch() { return pitch; },
    get pointerId() { return drag?.id; },
    face(heading, holdUntil) {
      yaw = heading;
      pitch = 0;
      recenterAt = holdUntil;
    },
    beginDrag(id, x, y) {
      if (drag) return false;
      drag = { id, x, y, moved: false };
      return true;
    },
    moveDrag(id, x, y) {
      if (!drag || drag.id !== id) return;
      const dx = x - drag.x;
      const dy = y - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      yaw = angleDelta(yaw - dx * .006, 0);
      pitch = Math.max(-.49, Math.min(1.19, pitch + dy * .004));
      drag.x = x;
      drag.y = y;
      drag.moved = true;
    },
    endDrag(id, now) {
      if (!drag || drag.id !== id) return;
      if (drag.moved) recenterAt = now + recenterDelay;
      drag = undefined;
    },
    follow(heading, speed, dt, now) {
      if (drag?.moved || (recenterAt !== undefined && (now < recenterAt || speed <= recenterSpeed))) return;
      recenterAt = undefined;
      yaw += damp(0, angleDelta(heading, yaw), 5.8, dt);
      pitch = damp(pitch, 0, 4.3, dt);
    },
  };
}
