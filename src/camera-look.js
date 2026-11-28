import { angleDelta, damp } from './driving.js';

const recenterDelay = 1300;
const recenterSpeed = 1.8;
const recenterRamp = 250;
const dragDeadzone = 3;

export function createCameraLook(initialYaw) {
  let yaw = initialYaw;
  let pitch = 0;
  let logZoom = 0;
  let recenterAt;
  let recenterStarted = -Infinity;
  let drag;

  function orbit(dx, dy) {
    yaw -= dx * .006;
    pitch = Math.max(-.49, Math.min(1.19, pitch + dy * .004));
  }

  function hold(now) {
    recenterAt = now + recenterDelay;
  }

  return {
    get yaw() { return yaw; },
    get pitch() { return pitch; },
    get zoom() { return Math.exp(logZoom); },
    get pointerId() { return drag?.id; },
    face(heading, holdUntil) {
      yaw = heading;
      pitch = 0;
      recenterAt = holdUntil;
      recenterStarted = -Infinity;
    },
    hold,
    swipe(dx, dy, now) {
      // Limit unusually large wheel packets while keeping the direction of a diagonal swipe.
      const scale = .6 * Math.min(1, 96 / Math.hypot(dx, dy));
      orbit(dx * scale, dy * scale);
      hold(now);
    },
    zoomBy(logScale) {
      logZoom = Math.max(Math.log(.8), Math.min(Math.log(1.45), logZoom + logScale));
    },
    beginDrag(id, x, y) {
      if (drag) return false;
      drag = { id, x, y, moved: false };
      return true;
    },
    moveDrag(id, x, y) {
      if (!drag || drag.id !== id) return;
      let dx = x - drag.x;
      let dy = y - drag.y;
      if (!drag.moved) {
        const distance = Math.hypot(dx, dy);
        if (distance <= dragDeadzone) return;
        const beyondDeadzone = 1 - dragDeadzone / distance;
        dx *= beyondDeadzone;
        dy *= beyondDeadzone;
      }
      orbit(dx, dy);
      drag.x = x;
      drag.y = y;
      drag.moved = true;
    },
    endDrag(id, now) {
      if (!drag || drag.id !== id) return;
      if (drag.moved) hold(now);
      recenterStarted = now;
      drag = undefined;
    },
    follow(heading, speed, dt, now) {
      if (drag || (recenterAt !== undefined && (now < recenterAt || speed <= recenterSpeed))) return;
      if (recenterAt !== undefined) {
        recenterAt = undefined;
        recenterStarted = now;
      }
      const ramp = Math.max(0, Math.min(1, (now - recenterStarted) / recenterRamp));
      yaw += damp(0, angleDelta(heading, yaw), 5.8, dt * ramp);
      pitch = damp(pitch, 0, 4.3, dt * ramp);
    },
  };
}
