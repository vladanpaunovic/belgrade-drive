import assert from 'node:assert/strict';
import test from 'node:test';
import { createCameraLook } from '../src/camera-look.js';
import { angleDelta } from '../src/driving.js';

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `expected ${expected}, got ${actual}`);
}

test('a drag holds its view through a turn and starts the recenter delay on release', () => {
  const look = createCameraLook(0);
  look.beginDrag(4, 100, 100);
  look.moveDrag(4, 200, 150);
  const yaw = look.yaw;
  const pitch = look.pitch;
  assert.ok(yaw < 0 && pitch > 0);

  look.follow(1, 8, .05, 2500);
  assert.equal(look.yaw, yaw);
  assert.equal(look.pitch, pitch);

  look.endDrag(4, 2600);
  look.follow(1, 8, .05, 3899);
  look.follow(1, 0, .05, 4000);
  assert.equal(look.yaw, yaw);
  assert.equal(look.pitch, pitch);

  look.follow(1, 8, .05, 4100);
  assert.equal(look.yaw, yaw);
  look.follow(1, 8, .05, 4150);
  assert.ok(look.yaw > yaw && look.yaw < 1);
  assert.ok(look.pitch > 0 && look.pitch < pitch);

  const recentering = look.yaw;
  look.follow(1, 0, .05, 4200);
  assert.ok(look.yaw > recentering);
});

test('tap jitter and another pointer do not move the camera', () => {
  const look = createCameraLook(0);
  look.beginDrag(4, 100, 100);
  look.moveDrag(4, 102, 101);
  assert.equal(look.beginDrag(7, 100, 100), false);
  look.moveDrag(7, 240, 240);
  look.endDrag(7, 50);
  assert.equal(look.pointerId, 4);
  assert.equal(look.yaw, 0);
  assert.equal(look.pitch, 0);

  look.endDrag(4, 100);
  look.follow(1, 8, .05, 200);
  assert.ok(look.yaw > 0);
});

test('a held pointer locks the bearing and only motion beyond the deadzone is applied', () => {
  const look = createCameraLook(0);
  look.beginDrag(4, 0, 0);
  look.follow(2, 8, .05, 800);
  assert.equal(look.yaw, 0);
  look.moveDrag(4, 3, 0);
  assert.equal(look.yaw, 0);
  look.moveDrag(4, 4, 0);
  assert.equal(look.yaw, -.006);
  look.moveDrag(4, 5, 0);
  assert.equal(look.yaw, -.012);
});

test('recentering takes the short path across the angle boundary', () => {
  const look = createCameraLook(Math.PI - .2);
  look.beginDrag(4, 100, 100);
  look.moveDrag(4, 96, 100);
  look.endDrag(4, 0);

  const heading = -Math.PI + .2;
  const remaining = angleDelta(heading, look.yaw);
  look.follow(heading, 6, .05, 1300);
  look.follow(heading, 6, .05, 1350);
  assert.ok(angleDelta(heading, look.yaw) < remaining);
  assert.ok(look.yaw > 0);
});

test('momentum extends the hold and recentering ramps in from the last swiped angle', () => {
  const look = createCameraLook(Math.PI - .01);
  look.swipe(-64, 30, 0);
  for (let frame = 0; frame < 3; frame++) look.advanceSwipe(1 / 60);
  assert.ok(look.yaw > Math.PI);
  let yaw = look.yaw;
  for (const [now, dx] of [[600, -8], [1200, -2]]) {
    look.follow(0, 8, .05, now);
    assert.equal(look.yaw, yaw);
    look.swipe(dx, 0, now);
    look.advanceSwipe(1 / 60);
    assert.ok(look.yaw > yaw && look.yaw - yaw < .03);
    yaw = look.yaw;
  }
  look.follow(0, 8, .05, 2499);
  look.follow(0, 8, .05, 2500);
  assert.equal(look.yaw, yaw);
  look.follow(0, 8, .016, 2516);
  assert.ok(look.yaw > yaw && look.yaw - yaw < .02);
});

test('pinch zoom is bounded in both directions and reverses immediately at either limit', () => {
  const look = createCameraLook(0);
  look.zoomBy(4);
  assert.equal(look.zoom, 1.45);
  look.zoomBy(-.02);
  assert.ok(look.zoom < 1.45);
  look.zoomBy(-4);
  assert.equal(look.zoom, .8);
  look.zoomBy(.02);
  assert.ok(look.zoom > .8);
});

test('isolated coalesced swipes spread both axes across frames and preserve the final angle', () => {
  for (const hz of [30, 60, 120]) {
    for (const [dx, dy] of [[-162, 0], [0, 216], [-216, -36]]) {
      const look = createCameraLook(Math.PI);
      look.swipe(dx, dy, 0);
      for (let i = 0; i < Math.ceil(.125 * hz); i++) {
        const { yaw, pitch } = look;
        look.advanceSwipe(1 / hz);
        assert.ok(Math.hypot(look.yaw - yaw, look.pitch - pitch) <= 2 * Math.PI / hz + 1e-12);
        if (i === 0) {
          if (dx) assert.ok(look.yaw > yaw && look.yaw < yaw - dx * .0036);
          if (dy) assert.ok(Math.abs(look.pitch) > 0 && Math.abs(look.pitch) < Math.abs(dy * .0024));
        }
      }
      close(look.yaw, Math.PI - dx * .0036);
      close(look.pitch, dy * .0024);
    }
  }
});

test('differently grouped native swipes preserve their full orbit', () => {
  for (const hz of [30, 60, 120]) {
    for (const deltas of [[-162, -54, -5, -5], [-36, -90, -54, -36, -5, -5]]) {
      const look = createCameraLook(Math.PI);
      for (let i = 0; i < deltas.length - 1 + Math.ceil(.125 * hz); i++) {
        if (i < deltas.length) look.swipe(deltas[i], -4, i * 1000 / hz);
        look.advanceSwipe(1 / hz);
      }
      close(look.yaw, Math.PI + 226 * .0036);
      close(look.pitch, -4 * deltas.length * .0024);
    }
  }
});

test('a sustained fast swipe keeps turning during input and settles within 134 ms of the last batch', () => {
  for (const hz of [30, 60, 120]) {
    for (const [dx, dy] of [[-216, 48], [24, 112]]) {
      const look = createCameraLook(0);
      const framesBetweenSamples = hz / 30;
      for (let i = 0; i < 4; i++) {
        look.swipe(dx, dy, i * 1000 / 30);
        for (let j = 0; j < framesBetweenSamples; j++) look.advanceSwipe(1 / hz);
      }
      assert.ok(Math.abs(look.yaw) > 2 * Math.abs(dx * .0036), `${hz} Hz yaw lag`);
      assert.ok(look.pitch > 2 * dy * .0024, `${hz} Hz pitch lag`);
      for (let i = framesBetweenSamples; i < Math.ceil(.125 * hz); i++) look.advanceSwipe(1 / hz);
      close(look.yaw, -4 * dx * .0036);
      close(look.pitch, 4 * dy * .0024);
    }
  }
});

test('eight coalesced wheel batches share one angular budget across render rates and hitches', () => {
  const degrees = 180 / Math.PI;
  for (const hz of [30, 60, 120]) {
    for (const frames of [
      Array(8).fill(1 / hz),
      [...Array(7).fill(1 / hz), 1 / 30],
      [1 / hz, .8 / hz, .6, .64 / hz, 1.3 / hz, .9 / hz, .05, 1 / hz],
    ]) {
      const look = createCameraLook(Math.PI);
      let now = 0, lastInput = 0, largest = 0;
      function draw(gap) {
        const { yaw, pitch } = look;
        look.advanceSwipe(Math.min(.05, gap));
        const step = Math.hypot(yaw - look.yaw, pitch - look.pitch) * degrees;
        assert.ok(step <= (gap > .04 ? 14.25 : 28.5) + 1e-10, `${hz} Hz step of ${step}°`);
        largest = Math.max(largest, step);
        now += gap * 1000;
      }
      for (const [i, gap] of frames.entries()) {
        // The same input can arrive as one coalesced event or several before the draw.
        lastInput = now;
        for (const part of i % 2 ? [.25, .75] : [1]) look.swipe(-120 * part, 42 * part, now);
        if (i === 7) {
          assert.ok(look.yaw - Math.PI > 2.5 * 120 * .0036, `${hz} Hz input lag`);
        }
        draw(gap);
      }
      if (frames.every(gap => gap === 1 / hz) && hz === 60) assert.ok(largest < 23);
      const settleAt = lastInput + 134;
      while (now + 1000 / hz <= settleAt) draw(1 / hz);
      close(look.yaw, Math.PI + 8 * 120 * .0036);
      close(look.pitch, 8 * 42 * .0024);
    }
  }
});

test('small wheel deltas apply in full on the next draw at every frame rate', () => {
  for (const hz of [30, 60, 120]) {
    const look = createCameraLook(0);
    look.swipe(-9, 4, 0);
    look.advanceSwipe(1 / hz);
    close(look.yaw, 9 * .0036);
    close(look.pitch, 4 * .0024);
  }
});

test('overlapping swipes retain pitch limits and the final angle after reversing direction', () => {
  for (const [dy, limit] of [[-216, -.49], [520, 1.19]]) {
    const look = createCameraLook(0);
    look.swipe(-216, dy, 0);
    look.advanceSwipe(1 / 120);
    const reverse = -Math.sign(dy) * 6;
    look.swipe(0, reverse, 1000 / 120);
    for (let i = 1; i < 15; i++) {
      look.advanceSwipe(1 / 120);
      assert.ok(look.pitch >= -.49 && look.pitch <= 1.19);
    }
    close(look.yaw, 216 * .0036);
    close(look.pitch, limit + reverse * .0024);
  }
});

test('direct drag, focus loss and a new camera mode discard queued and draining wheel motion', () => {
  for (const stop of [
    look => look.beginDrag(1, 12, 32),
    look => look.cancelSwipe(),
    look => look.face(0),
  ]) {
    const look = createCameraLook(0);
    look.swipe(220, -40, 0);
    look.advanceSwipe(1 / 60);
    look.swipe(90, 110, 20);
    stop(look);
    const { yaw, pitch } = look;
    for (let i = 0; i < 10; i++) look.advanceSwipe(1 / 60);
    assert.equal(look.yaw, yaw);
    assert.equal(look.pitch, pitch);
  }
});

test('camera reset discards an old drag hold and pitch', () => {
  const look = createCameraLook(0);
  look.beginDrag(4, 0, 0);
  look.moveDrag(4, 100, 100);
  look.endDrag(4, 1500);
  look.face(1);

  assert.equal(look.yaw, 1);
  assert.equal(look.pitch, 0);
  look.follow(2, 0, .05, 1501);
  assert.ok(look.yaw > 1);
});
