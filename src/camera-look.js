import { angleDelta, damp } from './driving.js';

const recenterDelay = 1300;
const recenterSpeed = 1.8;
const recenterRamp = 250;
const dragDeadzone = 3;
const targetSwipeRate = 2 * Math.PI; // radians per second
const maxSwipeDuration = .125;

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
  let swipeYaw = 0;
  let swipePitch = 0;
  let swipePitchTarget;
  const drainingSwipes = new Set();

  function cancelSwipe() {
    swipeYaw = swipePitch = 0;
    swipePitchTarget = undefined;
    drainingSwipes.clear();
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
      swipeYaw -= dx * .0036;
      const previousPitch = swipePitchTarget ?? pitch;
      swipePitchTarget = clampPitch(previousPitch + dy * .0024);
      swipePitch += swipePitchTarget - previousPitch;
      hold(now);
    },
    advanceSwipe(dt) {
      if (swipePitchTarget === undefined || dt <= 0) return;
      const step = Math.min(dt, 1 / 30);
      const duration = Math.min(maxSwipeDuration, Math.hypot(swipeYaw, swipePitch) / targetSwipeRate);
      // Overlapping batches drain in parallel so new input cannot extend an old batch.
      if (duration > step) {
        drainingSwipes.add({ yawRate: swipeYaw / duration, pitchRate: swipePitch / duration, remaining: duration });
      } else {
        yaw += swipeYaw;
      }
      swipeYaw = swipePitch = 0;

      let pendingPitch = 0;
      for (const batch of drainingSwipes) {
        const elapsed = Math.min(step, batch.remaining);
        yaw += batch.yawRate * elapsed;
        batch.remaining -= elapsed;
        pendingPitch += batch.pitchRate * batch.remaining;
        if (!batch.remaining) drainingSwipes.delete(batch);
      }
      // Opposite pitch inputs can drain at different rates, so also bound the rendered pitch.
      pitch = clampPitch(swipePitchTarget - pendingPitch);
      if (!drainingSwipes.size) swipePitchTarget = undefined;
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
