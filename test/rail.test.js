import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { belgradeTime } from '../src/city-time.js';
import { buildRailConsist, railModels } from '../src/rail-models.js';
import { buildRailServices, railMotion, railPosition } from '../src/rail-schedule.js';

const data = JSON.parse(readFileSync(new URL('../public/data/rail.json', import.meta.url), 'utf8'));
const services = buildRailServices(data);
const byNumber = number => services.find(trip => trip.number === number);
const clock = value => belgradeTime(Date.parse(value));
const motion = (trip, time) => railMotion(trip, clock(time), 0, data.start, data.end);

test('the current Soko table passes Novi Beograd and stops at Tošin bunar', () => {
  const trip = byNumber('12540');
  assert.deepEqual(trip.stations.slice(0, 3), ['beograd centar', 'tosin bunar', 'petrovaradin']);
  assert.deepEqual(trip.calls.slice(0, 2), [[5 * 3600 + 54 * 60, 5 * 3600 + 54 * 60], [6 * 3600 + 2 * 60, 6 * 3600 + 2 * 60]]);
  const pose = railPosition(trip.path, motion(trip, '2026-11-29T05:56:35+01:00').distance);
  assert.ok(pose.x > -1855 && pose.x < -1500 && pose.y > -36);
  assert.equal(pose.underground, false);
});

test('BG:VOZ uses the weekday shading and retains the Vračar tunnel underground', () => {
  assert.equal(motion(byNumber('8003'), '2026-11-29T06:35:00+01:00'), undefined);
  assert.ok(motion(byNumber('8003'), '2026-11-30T06:35:00+01:00'));
  const trip = byNumber('8001');
  const position = railPosition(trip.path, motion(trip, '2026-11-29T06:28:00+01:00').distance);
  assert.equal(position.underground, true);
  assert.equal(motion(trip, '2026-12-13T06:28:00+01:00'), undefined);
});

test('both Lovćen directions and regional trains use a continuous, timed rail path', () => {
  for (const [number, first, last] of [['432', 'valjevo', 'zemun'], ['433', 'zemun', 'valjevo']]) {
    const trip = byNumber(number);
    assert.equal(trip.stock, 'bar');
    assert.equal(trip.stations[0], first);
    assert.equal(trip.stations.at(-1), last);
  }
  assert.ok(byNumber('2102').stations.includes('beograd centar'));
  assert.ok(byNumber('2601').stations.includes('pancevacki most'));
  for (const trip of services) {
    assert.ok(trip.path.every((p, i) => Number.isFinite(p.y) && (!i || p.distance > trip.path[i - 1].distance)));
    assert.equal(trip.calls.length, trip.stops.length);
    assert.ok(Object.hasOwn(railModels, trip.stock));
  }
});

test('all documented rolling stock builds renderable, articulated consists', () => {
  for (const [model, stock] of Object.entries(railModels)) {
    const { cars, offsets } = buildRailConsist(model);
    assert.equal(cars.length, stock.cars.length);
    assert.equal(offsets[0], 0);
    assert.ok(offsets.every((offset, index) => !index || offset < offsets[index - 1]));
    assert.ok(cars.every(car => car.children.some(mesh => mesh.geometry.getAttribute('position').count > 100)));
  }
});
