import { cameraRayFloor, sweepCameraArm } from '../src/camera-arm.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readTile } from '../src/city-tile-data.js';
import { carRoofAt, vehicleCollider } from '../src/collision-shapes.js';
import { createDrivingCameraArm } from '../src/driving-camera-arm.js';
import { vehicleSpecs } from '../src/vehicles.js';
import { polygonCollider } from '../src/world-collision.js';

const dt = 1 / 60;
const distance = 5.85;
const lateral = .43 / distance;

function assertClearRay(origin, { yaw, arm }, blocked) {
  const dx = Math.sin(yaw) + Math.cos(yaw) * lateral;
  const dz = Math.cos(yaw) - Math.sin(yaw) * lateral;
  const samples = Math.ceil(arm / .025);
  for (let i = 1; i <= samples; i++) {
    const d = i * arm / samples;
    assert.equal(blocked(origin.x + d * dx, origin.z + d * dz), false);
  }
}

test('a brief blockage retracts immediately and a sustained wall can recover from a zero arm', () => {
  const origin = { x: 0, z: 0 };
  const wall = polygonCollider([[-.44, .41], [.44, .41], [.44, .71], [-.44, .71]]);
  let obstructed = true;
  const blocked = (x, z) => obstructed && wall.distance(x, z) < .27;
  const boom = createDrivingCameraArm(blocked);
  const update = () => boom.update(origin, 0, lateral, distance, dt);
  assert.equal(sweepCameraArm(origin, 0, lateral, distance, blocked), 0);
  for (let i = 0; i < 8; i++) assert.deepEqual(update(), { yaw: 0, arm: 0 });

  obstructed = false;
  assert.deepEqual(update(), { yaw: 0, arm: distance });
  obstructed = true;
  let previous = update();
  for (let i = 0; i < 100; i++) {
    const pose = update();
    assert.ok(Math.abs(previous.yaw - pose.yaw) <= 2.7 * dt + 1e-12);
    assertClearRay(origin, pose, (x, z) => wall.distance(x, z) <= 0);
    previous = pose;
  }
  assert.ok(previous.yaw > 0 && previous.yaw <= 1.22);
  assert.equal(previous.arm, distance);

  obstructed = false;
  for (let i = 0; i < 8; i++) assert.ok(update().yaw > 1);
  for (let i = 0; i < 90; i++) previous = update();
  assert.deepEqual(previous, { yaw: 0, arm: distance });
});

test('no driving bearing recovers through an enclosing wall', () => {
  const boom = createDrivingCameraArm((x, z) => Math.hypot(x, z) >= .15);
  for (let i = 0; i < 90; i++) {
    assert.deepEqual(boom.update({ x: 0, z: 0 }, 0, lateral, distance, dt), { yaw: 0, arm: 0 });
  }
});

test('Ustavska 124 keeps the chase view above the queued Yugo and respects elevated obstacles', () => {
  const data = new URL('../public/data/city/', import.meta.url);
  const read = file => JSON.parse(readFileSync(new URL(file, data)));
  const { tileSize, step } = read('manifest.json');
  const tile = readTile(read('-1_-4.json'), '-1_-4', tileSize, step);
  const yaw = (360 - 182.55289814717176) * Math.PI / 180;
  const nominal = { x: -128.998, z: -5871.497 };
  const worldBlocked = (x, z, radius = .27) =>
    tile.buildingIndex.at(x, z).some(collider => collider.distance(x, z) < radius);
  const origin = { x: -129.027, z: -5870.844 };
  for (const point of [nominal, { x: -129.016, z: -5871.077 }, origin]) {
    assert.equal(sweepCameraArm(point, yaw, lateral, distance, (x,z) => worldBlocked(x,z)), distance);
  }

  // A fixed snapshot of the previous survey driver coasting into this fixture after disconnect.
  const { width, length, height } = vehicleSpecs('yugo');
  const body = { position: { x: -129, z: -5875.1, y: .075 }, rotation: { x: 0, y: -.05, z: 0 } };
  const trailing = vehicleCollider('vehicle', body, width, length);
  const footprint = (x, z) => trailing.distance(x, z) < .24;
  const blocked = (x, z, station) => worldBlocked(x, z) || (footprint(x, z) &&
    carRoofAt(body, height, x, z) >= cameraRayFloor(station, distance, 5.8, 1.18, 2.37));
  assert.ok(sweepCameraArm(origin, yaw, lateral, distance, footprint) < 2.25);
  const boom = createDrivingCameraArm(blocked);
  for (let i = 0; i < 60; i++) {
    assert.deepEqual(boom.update(origin, yaw, lateral, distance, dt), { yaw, arm: distance });
  }
  body.position.y += 1;
  body.rotation.x = .12;
  assert.ok(boom.update(origin, yaw, lateral, distance, dt).arm < 2.25);
});

test('an enclosed corner selects a partial side view and returns once the back clears', () => {
  const origin = { x: 0, z: 0 };
  let wall = true;
  const blocked = (x, z) => wall && (Math.hypot(x, z) > 2.7 || (z > .9 && Math.abs(x) < .85));
  const boom = createDrivingCameraArm(blocked);
  const update = () => boom.update(origin, 0, lateral, distance, dt);
  const initial = update();
  assert(initial.arm < 1);
  let pose;
  for (let i = 0; i < 120; i++) {
    pose = update();
    assertClearRay(origin, pose, (x, z) => Math.hypot(x, z) > 2.97 || (z > 1.17 && Math.abs(x) < .58));
  }
  assert(pose.arm > 2.3 && pose.arm < 2.7);
  const chosen = pose.yaw;
  for (let i = 0; i < 60; i++) assert(Math.abs(update().yaw - chosen) < .001);
  wall = false;
  for (let i = 0; i < 120; i++) pose = update();
  assert.deepEqual(pose, { yaw: 0, arm: distance });
});
