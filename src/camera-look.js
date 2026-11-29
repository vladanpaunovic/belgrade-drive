import { angleDelta, damp } from './driving.js';

const recenterDelay = 1300;
const recenterSpeed = 1.8;
const recenterRamp = 250;
const dragDeadzone = 3;
const isolatedSwipeRate = 2 * Math.PI; // radians per second
const maxSwipeDuration = .125;
const continuousSwipeDuration = .065;
const maxSwipeStep = 28.5 * Math.PI / 180;

function clampPitch(value) {
  return Math.max(-.49, Math.min(1.19, value));
}

export function createCameraLook(initialYaw) {
  let yaw = initialYaw;
  let pitch = 0;
  let logZoom = 0;
  let recenterAt;
  let recenterStarted = -Infinity;
  let drag;
  let targetYaw;
  let targetPitch;
  let swipeTime = 0;
  let newSwipe = false;

  function cancelSwipe() {
    targetYaw = targetPitch = undefined;
    swipeTime = 0;
    newSwipe = false;
  }

  function orbit(dx, dy) {
    yaw -= dx * .006;
    pitch = clampPitch(pitch + dy * .004);
  }

  function hold(now) {
    recenterAt = now + recenterDelay;
  }

  return {
    get yaw() { return yaw; },
    get pitch() { return pitch; },
    get zoom() { return Math.exp(logZoom); },
    get pointerId() { return drag?.id; },
    orbiting(now) { return Boolean(drag || now < recenterAt); },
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
      targetYaw = (targetYaw ?? yaw) - dx * .0036;
      targetPitch = clampPitch((targetPitch ?? pitch) + dy * .0024);
      newSwipe = true;
      hold(now);
    },
    advanceSwipe(dt) {
      if (targetYaw === undefined || dt <= 0) return;
      const dx = targetYaw - yaw, dy = targetPitch - pitch;
      const angle = Math.hypot(dx, dy);
      if (newSwipe) {
        const duration = swipeTime > 0 ? continuousSwipeDuration : maxSwipeDuration;
        // Tracking fast input needs a shorter horizon, even when the target is far ahead.
        swipeTime = Math.min(duration, angle / isolatedSwipeRate);
        newSwipe = false;
      }
      // A stalled draw gets one normal update's budget and half the angular limit.
      const hitch = dt > 1 / 30 + .001;
      const budget = hitch ? 1 / 60 : dt;
      const limit = hitch ? maxSwipeStep / 2 : maxSwipeStep;
      if (angle <= limit && swipeTime - budget <= 1e-10) {
        yaw = targetYaw;
        pitch = targetPitch;
        cancelSwipe();
        return;
      }
      const ratio = Math.min(budget / swipeTime, limit / angle, 1);
      yaw += dx * ratio;
      pitch = clampPitch(pitch + dy * ratio);
      swipeTime = Math.max(0, swipeTime - budget);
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
      if (targetYaw !== undefined || drag ||
          (recenterAt !== undefined && (now < recenterAt || speed <= recenterSpeed))) return;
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
