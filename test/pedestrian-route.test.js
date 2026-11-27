import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceFootRoute, crossingThreat, makeFootRoute, nearestFootPoint, startFootRoute } from '../src/pedestrian-route.js';

const clear = () => true;
const quiet = () => false;
const interval = .05;
const cross = makeFootRoute({ points: [[-3, 0], [0, 0], [8, 0], [11, 0]], crossingLeg: 1 }, 0);

function advance(route, walk, seconds, traffic = quiet, canStep = clear) {
  for (let i = 0; i < Math.round(seconds / interval); i++) {
    advanceFootRoute(route, walk, walk, interval, canStep, traffic);
  }
}

test('a pedestrian follows bends and dwells at the exact destination', () => {
  const route = makeFootRoute({ points: [[0, 0], [4, 0], [4, 3]], pause: 5, destination: [4, 5] }, 0);
  assert.deepEqual(nearestFootPoint(route, 4, 2), { index: 1, along: 2, distance: 0 });
  const walk = startFootRoute(route, nearestFootPoint(route, 0, 0), quiet);
  advance(route, walk, 2);
  assert.equal(walk.z, 0);
  assert.ok(walk.x > 1 && walk.x < 4);
  advance(route, walk, 6);
  assert.equal(walk.phase, 'at-destination');
  assert.ok(Math.hypot(walk.x - 4, walk.z - 3) <= .029);
});

test('a pedestrian accelerates from rest and keeps pace through a straight waypoint', () => {
  const route = makeFootRoute({ points: [[0, 0], [3, 0], [6, 0]] }, 0);
  const walk = startFootRoute(route, nearestFootPoint(route, 0, 0), quiet);
  const firstStep = advanceFootRoute(route, walk, walk, interval, clear, quiet);
  assert.ok(firstStep > 0 && firstStep < route.speed * .35);
  let cornerSpeed;
  for (let i = 0; i < 100 && walk.index === 0; i++) {
    cornerSpeed = advanceFootRoute(route, walk, walk, interval, clear, quiet);
  }
  assert.equal(walk.index, 1);
  assert.ok(cornerSpeed > route.speed * .8);
  advance(route, walk, 4);
  assert.equal(walk.phase, 'at-destination');
  assert.equal(walk.speed, 0);
});

test('a walker holds at the kerb, waits for a continuous gap, then finishes crossing', () => {
  const walk = startFootRoute(cross, nearestFootPoint(cross, -3, 0), quiet);
  const busy = () => true;
  advance(cross, walk, 6, busy);
  assert.equal(walk.phase, 'at-kerb');
  assert.ok(walk.x <= 0);
  advance(cross, walk, .3);
  advance(cross, walk, .1, busy);
  advance(cross, walk, .3);
  assert.equal(walk.phase, 'at-kerb');
  advance(cross, walk, .5);
  assert.equal(walk.phase, 'crossing');
  advance(cross, walk, 5.6, busy);
  assert.equal(walk.phase, 'walking');
  assert.ok(walk.x > 8, 'Traffic arriving after commitment does not strand walkers in the carriageway');
});

test('a walker detours around a small obstacle without stepping through it', () => {
  const route = makeFootRoute({ points: [[0, 0], [5, 0]] }, 0);
  const walk = startFootRoute(route, nearestFootPoint(route, 0, 0), quiet);
  const free = (x, z) => Math.hypot(x - 1.9, z) > .24;
  for (let i = 0; i < 85; i++) {
    advance(route, walk, interval, quiet, free);
    assert.ok(free(walk.x, walk.z));
  }
  assert.ok(walk.x > 3);
});

test('vehicle prediction includes oncoming and reversing traffic, and vehicles stopped on the crossing', () => {
  const threat = (x, z, yaw, speed) => crossingThreat(cross.crossing, x, z, yaw, speed, 2, .85);
  assert.equal(threat(4, -18, 0, 7), true);
  assert.equal(threat(4, -18, Math.PI, 7), false);
  assert.equal(threat(4, -18, Math.PI, -7), true);
  assert.equal(threat(4, 0, 0, 0), true);
  assert.equal(threat(4, -9, 0, 0), false);
  assert.equal(threat(13, -18, 0, 7), false);
});
