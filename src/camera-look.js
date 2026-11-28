import { angleDelta, damp } from './driving.js';

const recenterDelay = 1300;
const recenterSpeed = 1.8;
const recenterRamp = 250;
const dragDeadzone = 3;
const maxSwipeRate = 2 * Math.PI; // radians per second, across both axes

export function createCameraLook(initialYaw) {
  let yaw = initialYaw;
  let pitch = 0;
  let logZoom = 0;
  let recenterAt;
  let recenterStarted = -Infinity;
  let drag;
  let swipeYaw = 0;
  let swipePitch = 0;

  function cancelSwipe() {
    swipeYaw = swipePitch = 0;
  }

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
      cancelSwipe();
      yaw = heading;
      pitch = 0;
      recenterAt = holdUntil;
      recenterStarted = -Infinity;
    },
    hold,
    cancelSwipe,
    swipe(dx, dy, now) {
      // WebKit can combine several trackpad deltas into one event between frames.
      swipeYaw -= dx * .0036;
      swipePitch = Math.max(-.49, Math.min(1.19, pitch + swipePitch + dy * .0024)) - pitch;
      hold(now);
    },
    advanceSwipe(dt) {
      const remaining = Math.hypot(swipeYaw, swipePitch);
      if (!remaining) return;
      // Small deltas arrive in full on the next draw. Spread large batches across draws.
      const fraction = Math.min(1, maxSwipeRate * Math.min(dt, 1 / 30) / remaining);
      const dx = swipeYaw * fraction;
      const dy = swipePitch * fraction;
      yaw += dx;
      pitch += dy;
      swipeYaw -= dx;
      swipePitch -= dy;
    },
    zoomBy(logScale) {
      logZoom = Math.max(Math.log(.8), Math.min(Math.log(1.45), logZoom + logScale));
    },
    beginDrag(id, x, y) {
      if (drag) return false;
      cancelSwipe();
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
