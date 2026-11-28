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
  assert.ok(look.yaw > yaw && look.yaw < 1);
  assert.ok(look.pitch > 0 && look.pitch < pitch);

  const recentering = look.yaw;
  look.follow(1, 0, .05, 4200);
  assert.ok(look.yaw > recentering);
});

test('tap jitter and another pointer do not move or hold the camera', () => {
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
  look.follow(1, 8, .05, 101);
  assert.ok(look.yaw > 0);
});

test('recentering takes the short path across the angle boundary', () => {
  const look = createCameraLook(Math.PI - .2);
  look.beginDrag(4, 100, 100);
  look.moveDrag(4, 96, 100);
  look.endDrag(4, 0);

  const heading = -Math.PI + .2;
  const remaining = angleDelta(heading, look.yaw);
  look.follow(heading, 6, .05, 1300);
  assert.ok(angleDelta(heading, look.yaw) < remaining);
  assert.ok(look.yaw > 0);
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
