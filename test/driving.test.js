import assert from 'node:assert/strict';
import test from 'node:test';
import { driveVehicle, resetDriving } from '../src/driving.js';
import { circleCollider, vehicleCollider } from '../src/collision-shapes.js';

function simulate(refreshRate, start = { x: 0, z: 0, heading: 0 }) {
  const state = {};
  let pose = start;
  resetDriving(state);
  return (seconds, input, colliderAt = () => undefined) => {
    const hits = [];
    for (let frames = Math.round(seconds * refreshRate); frames > 0; frames--) {
      pose = driveVehicle(state, pose, { throttle: 0, steering: 0, handbrake: false, grip: 1, ...input },
        colliderAt, 1 / refreshRate);
      hits.push(...pose.impacts);
    }
    return { ...state, ...pose, hits };
  };
}

const collisionQuery = (...colliders) => (x, z, radius) =>
  colliders.find(collider => collider.distance(x, z) < radius);

test('fitted pads increase service braking without changing the handbrake', () => {
  function brake(input, brakeStrength) {
    const drive = simulate(60);
    drive(2, { throttle: 1 });
    return drive(.35, { ...input, brakeStrength }).speed;
  }
  assert.ok(brake({ throttle: -1 }, 1.24) < brake({ throttle: -1 }, 1));
  assert.equal(brake({ handbrake: true }, 1.24), brake({ handbrake: true }, 1));
});

test('reverse and forward pull away from rest at high refresh rates', () => {
  for (const rate of [60, 120, 240]) {
    assert.ok(simulate(rate)(1, { throttle: -1 }).speed < -4);
    const forward = simulate(rate)(2.65, { throttle: 1 });
    assert.ok(forward.speed > 8);
    assert.ok(forward.gear > 0);
  }
});

test('an opposing input brakes and holds until released in either direction', () => {
  for (const direction of [-1, 1]) {
    const drive = simulate(60);
    drive(1, { throttle: direction });
    let state;
    do {
      state = drive(1/60, { throttle: -direction });
      assert.ok(state.speed * direction >= 0 && state.engineLoad <= 0);
    } while (state.speed !== 0);
    assert.equal(drive(2, { throttle: -direction }).speed, 0);
    assert.equal(drive(1/60, {}).brakeLights, false);
    assert.ok(drive(.40, { throttle: -direction }).speed * direction < -.5);
  }
});

test('the handbrake rotates the car and rear slip recovers on release', () => {
  const drive = simulate(60);
  drive(2, { throttle: 1 });
  const slide = drive(.5, { steering: 1, handbrake: true });
  assert.ok(slide.heading > .45);
  assert.ok(slide.slip < -.22);
  const straight = drive(.65, {});
  assert.ok(Math.abs(straight.slip) < .06);
});

test('a wall stops the car even when it crosses several collision steps in a frame', () => {
  const wall = { kind: 'building', distance: (_x, z) => 30 - z };
  const colliderAt = collisionQuery(wall);
  const drive = simulate(20);
  const stop = drive(5, { throttle: 1 }, colliderAt);
  assert.ok(stop.z < 30 - .94 - .81);
  assert.equal(stop.speed, 0);
  assert.equal(stop.hits.length, 1);
  assert.equal(stop.hits[0].collider, wall);
  assert.ok(stop.hits[0].speed > 10);
  assert.equal(drive(2, { throttle: 1 }, colliderAt).hits.length, 0);
  drive(1.5, { throttle: -1 }, colliderAt);
  assert.equal(drive(1, { throttle: 1 }, colliderAt).speed, 0);
  drive(.05, {}, colliderAt);
  assert.equal(drive(4, { throttle: 1 }, colliderAt).hits.length, 1);
});

test('a glancing collision keeps forward motion and deflects away from a diagonal wall', () => {
  const wall = { kind: 'building', distance: (x, z) => 5 + .6 * x - .8 * z };
  const result = simulate(60, { x: 0, z: 0, heading: .65 })(2.65, { throttle: 1 }, collisionQuery(wall));
  assert.equal(result.hits[0]?.collider, wall);
  assert.ok(result.speed > 6);
  assert.ok(result.x > 9 && result.heading > .7);
  assert.ok(wall.distance(result.x, result.z) > .8);
});

test('a tree acts as a trunk and can turn the nose aside', () => {
  const tree = circleCollider('tree', .65, 8, .42);
  const result = simulate(60)(1.95, { throttle: 1 }, collisionQuery(tree));
  assert.equal(result.hits[0]?.collider, tree);
  assert.ok(result.heading < -.08);
  assert.ok(result.x < -.3);
});

test('a side impact transfers an impulse to a car while a low-speed tap still counts', () => {
  const body = { position: { x: 0, z: 3 }, rotation: { y: Math.PI / 2 } };
  const car = vehicleCollider('vehicle', body, 1.8, 4.4);
  const pushes = [];
  car.push = (x, z) => pushes.push([x, z]);
  const result = simulate(120)(1, { throttle: 1 }, collisionQuery(car));
  assert.equal(result.hits.length, 1);
  assert.equal(pushes.length, 1);
  assert.ok(Math.abs(pushes[0][0]) < .001 && pushes[0][1] > 0);
  const tap = simulate(240, { x: 0, z: .34, heading: 0 })(.25, { throttle: 1 }, collisionQuery(car));
  assert.equal(tap.hits.length, 1);
  assert.ok(tap.hits[0].speed < .65);

  car.velocity = () => [0, -3];
  body.position.z = 2.6;
  const incoming = simulate(60)(.2, {}, collisionQuery(car));
  assert.equal(incoming.hits[0]?.speed, 3);
  assert.ok(incoming.z < -.2);
});
