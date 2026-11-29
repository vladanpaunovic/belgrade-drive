import { sweepCameraArm } from '../src/camera-arm.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { createCameraLook } from '../src/camera-look.js';
import { damp } from '../src/driving.js';
import { createWalkFraming } from '../src/walk-camera.js';

const origin = new Vector3();
const front = new Vector3(0, 0, -1.1);
const clear = () => false;

function settle(camera, options, frames = 90) {
  let result;
  for (let i = 0; i < frames; i++) {
    result = camera.update({ origin, yaw: 0, lateral: .18, distance: 3.9, blocked: clear, dt: 1 / 60, ...options });
  }
  return result;
}

function eye({ angle, arm }, lateral, at = origin) {
  return new Vector3(at.x + (Math.sin(angle) + Math.cos(angle) * lateral) * arm, 2.04,
    at.z + (Math.cos(angle) - Math.sin(angle) * lateral) * arm);
}

test('front-on framing separates shoulders on desktop and portrait, with an easing return', () => {
  for (const [aspect, fov, distance, lateral] of [[1.6, 53, 3.9, .72 / 3.9], [390 / 690, 66, 4.62, .4 / 4.62]]) {
    const framing = createWalkFraming();
    const options = { distance, lateral };
    const baseline = settle(framing, options);
    const first = settle(framing, { ...options, opponent: front }, 1);
    assert(first.angle > 0 && first.angle < .12);
    const fighting = settle(framing, { ...options, opponent: front });
    assert(fighting.angle > .8 && fighting.angle <= .88);
    const camera = new PerspectiveCamera(fov, aspect, .12, 1000);
    function project(frame, aim) {
      camera.position.copy(eye(frame, lateral));
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      return [origin, front].flatMap(point => [0, 1.66].map(y => point.clone().setY(y).project(camera)));
    }
    const behind = project(baseline, new Vector3((lateral * distance) * .64, 1.28, -1.95));
    const both = project(fighting, new Vector3(fighting.focusX, aspect < .8 ? .91 : 1.04, fighting.focusZ));
    assert(Math.abs(both[1].x - both[3].x) > Math.abs(behind[1].x - behind[3].x) * 2.5);
    assert(both.every(({ x, y }) => Math.abs(x) < .65 && Math.abs(y) < .67));
    const returnStart = settle(framing, options, 1);
    assert(returnStart.angle > .76 && returnStart.angle < fighting.angle);
    const returned = settle(framing, options);
    assert.equal(returned.angle, 0);
    assert.equal(returned.blend, 0);
  }
});

test('a clear flank needs no extra orbit, and a blocked shoulder uses the clear side', () => {
  const flank = new Vector3(-1.2, 0, 0);
  const flankView = settle(createWalkFraming(), { opponent: flank });
  assert.equal(flankView.angle, 0);
  assert(Math.abs(flankView.focusX - flank.x / 2) < .01);
  const blocked = (x, z) => x > 1.2 && z > .3;
  const otherSide = settle(createWalkFraming(), { opponent: front, blocked });
  assert(otherSide.angle < -.8 && otherSide.arm >= 3.8);
  assert(!blocked(eye(otherSide, .18).x, eye(otherSide, .18).z));
});

test('wall approach turns before the boom collapses and keeps a safe side through recoil', () => {
  const framing = createWalkFraming();
  const blocked = (_x, z) => z >= -.27;
  const positions = [];
  let arm = 3.9;
  let close;
  for (let z = -4.2; z < -.34; z += .044) {
    const at = new Vector3(0, 0, z);
    const frame = settle(framing, { origin: at, blocked }, 1);
    close = frame;
    arm = Math.min(frame.arm, Math.max(frame.protectReach ? 1.55 : 0, damp(arm, frame.arm, 5.5, 1 / 60)));
    positions.push(eye({ ...frame, arm }, .18, at));
    assert(frame.arm >= 1.9);
    assert(!blocked(positions.at(-1).x, positions.at(-1).z));
  }
  const steps = positions.slice(1).map((position, i) => position.distanceTo(positions[i]));
  assert(Math.max(...steps) < .50, Math.max(...steps));
  const at = new Vector3(0, 0, -.35);
  assert(sweepCameraArm(at, 0, .18, 3.9, blocked) < 1.3);
  const near = settle(framing, { origin: at, blocked, opponent: new Vector3(-.9, 0, -.8) });
  assert.equal(Math.sign(near.angle), Math.sign(close.angle));
  assert(near.arm >= 2.8);
  const startingAtWall = settle(createWalkFraming(), { origin: at, blocked }, 1);
  assert(startingAtWall.arm >= 1.9, 'The first rendered position has room outside the wall');
});

test('drag and wheel suppress the optional framing without changing the aim', () => {
  const look = createCameraLook(0);
  const framing = createWalkFraming();
  settle(framing, { opponent: front });
  look.beginDrag(1, 0, 0);
  look.moveDrag(1, 35, 0);
  look.endDrag(1, 100);
  const yaw = look.yaw;
  const userView = settle(framing, { opponent: front, yaw, manual: look.orbiting(1200) });
  assert.equal(userView.angle, 0);
  assert.equal(userView.blend, 0);
  assert.equal(look.yaw, yaw);
  assert(!look.orbiting(1400));
  look.swipe(12, 0, 1600);
  assert(look.orbiting(1601));
  const reduced = settle(createWalkFraming(), { yaw });
  assert.equal(reduced.angle, 0);
});
