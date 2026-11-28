import assert from 'node:assert/strict';
import test from 'node:test';
import { createCameraLook } from '../src/camera-look.js';
import { angleDelta } from '../src/driving.js';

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

test('coalesced native swipes have bounded render steps and preserve their full orbit', () => {
  for (const hz of [30, 60, 120]) {
    for (const deltas of [[-162, -54, -5, -5], [-36, -90, -54, -36, -5, -5]]) {
      const look = createCameraLook(Math.PI);
      for (let i = 0; i < hz; i++) {
        if (i < deltas.length) look.swipe(deltas[i], -4, i * 1000 / hz);
        const yaw = look.yaw;
        look.advanceSwipe(1 / hz);
        assert.ok(look.yaw - yaw <= 2 * Math.PI / hz + 1e-12);
      }
      assert.ok(Math.abs(look.yaw - Math.PI - 226 * .0036) < 1e-12);
      assert.ok(Math.abs(look.pitch + 4 * deltas.length * .0024) < 1e-12);
    }
  }
});

test('direct drag, focus loss and a new camera mode discard unapplied wheel motion', () => {
  for (const stop of [look => look.beginDrag(1, 12, 32), look => look.cancelSwipe(), look => look.face(0)]) {
    const look = createCameraLook(0);
    look.swipe(220, -40, 10);
    stop(look);
    look.advanceSwipe(.5);
    assert.equal(look.yaw, 0);
    assert.equal(look.pitch, 0);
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
