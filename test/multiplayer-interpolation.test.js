import test from 'node:test';
import assert from 'node:assert/strict';
import { angleDelta } from '../src/driving.js';
import { motionStep } from '../src/multiplayer-motion.js';
import { appendMovement, createSnapshotClock, sampleMovement, samplePredictedMotion } from '../src/multiplayer-interpolation.js';

const tickMs = motionStep * 1000;
const frameMs = 1000 / 60;
const speed = 12;
const row = tick => [1, tick * motionStep * speed, 0, 0, speed];

test('remote motion keeps a steady pace through jitter and recovers from a dropped update without jumping', () => {
  const clock = createSnapshotClock();
  const car = {};
  const ride = {};
  const jitter = [0, 18, 3, 28, 10];
  const packets = Array.from({ length: 65 }, (_, i) => [i * 2, i * 2 * tickMs + jitter[i % jitter.length]])
    .filter(([tick]) => tick !== 36);
  let previous, previousRide;
  for (let time = 0; time < 3900; time += frameMs) {
    while (packets[0] && packets[0][1] <= time) {
      const [tick, arrival] = packets.shift();
      clock.observe(tick, arrival);
      appendMovement(car, tick, row(tick));
      appendMovement(ride, tick, row(tick));
    }
    const [x] = sampleMovement(car, clock.tickAt(time), frameMs / 1000);
    const [ridingX] = sampleMovement(ride, clock.tickAt(time, 'passenger'), frameMs / 1000);
    if (time > 400) {
      const stride = x - previous;
      assert(stride >= -1e-9 && stride <= .301, `Motion jumped at ${time} ms`);
      // The missing packet may briefly exhaust the buffer. Normal playback should recover.
      if (time < 1200 || time > 1800) assert(Math.abs(stride - .2) < .03, `Uneven movement at ${time} ms`);
      assert(Math.abs(ridingX - previousRide - .2) < .03, `Passenger motion stalled at ${time} ms`);
    }
    previous = x;
    previousRide = ridingX;
  }
});

test('distant movement stays continuous when it changes update rate', () => {
  const clock = createSnapshotClock();
  const car = {};
  let previous;
  for (let frame = 0; frame <= 230; frame++) {
    const time = frame * frameMs;
    const tick = frame / 2;
    const distant = tick >= 42 && tick < 84;
    if (frame % 4 === 0) {
      clock.observe(tick, time);
      if (!distant || tick % 14 === 0) appendMovement(car, tick, row(tick));
    }
    const [x] = sampleMovement(car, clock.tickAt(time, distant ? 'distant' : 'nearby'), frameMs / 1000);
    if (previous !== undefined) assert(x >= previous - 1e-9 && x - previous <= .301);
    previous = x;
  }
});

test('local substeps spread movement across render frames and turn through the shortest arc', () => {
  const from = { x: 0, z: 0, heading: Math.PI - .08 };
  const to = { x: .4, z: 0, heading: -Math.PI + .08 };
  const middle = samplePredictedMotion(from, to, motionStep / 2, { x: 0, z: 0, heading: 0 });
  assert.equal(middle.x, .2);
  assert(Math.abs(angleDelta(middle.heading, Math.PI)) < 1e-9);
});
