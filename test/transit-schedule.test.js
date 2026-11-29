import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { belgradeTime } from '../src/city-time.js';
import { CAF_URBOS, kt4MaxBend, TATRA_KT4 } from '../src/transit-dimensions.js';
import { createScheduledFleet, scheduledPose, serviceDates } from '../src/transit-schedule.js';

test('scheduled vehicles move along the route shape and wait at stops', () => {
  const trip = {
    shape: [[0, 0, 0], [100, 0, 100], [100, 100, 200]],
    stops: [0, 60, 200],
    calls: [0, [60, 70], 120],
  };
  assert.deepEqual(scheduledPose(trip, 30), { x: 30, z: 0, yaw: Math.PI / 2, speed: 1 });
  assert.deepEqual(scheduledPose(trip, 65), { x: 60, z: 0, yaw: Math.PI / 2, speed: 0 });
  assert.deepEqual(scheduledPose(trip, 95), { x: 100, z: 30, yaw: 0, speed: 2.8 });
  assert.equal(scheduledPose(trip, 120), undefined);
});

test('a late trip keeps its previous service date and respects calendar exceptions', () => {
  const table = {
    start: '20261101', end: '20261231',
    services: { weekday: { start: '20261101', end: '20261231', days: [1, 1, 1, 1, 1, 0, 0] } },
    exceptions: [['weekday', '20261128', 1]],
  };
  const fleet = createScheduledFleet({
    shapes: [[[0, 120, 0, 0], [[0, 0], [120, 0]]]],
    routes: [[0, '29', 11, 'Studentski trg', [0, 120]]],
    patterns: [[0, 'weekday', [0, 120], [0, 86390]]],
  });
  const now = Date.parse('2026-11-27T23:00:30Z');
  const clock = belgradeTime(now);
  const dates = serviceDates(table, clock);
  const trips = fleet(clock, dates, now, { x: 0, z: 0 }, 470).map(({ fix }) => fix.id);
  assert.deepEqual(trips, ['schedule:20261128:0:0', 'schedule:20261127:0:86390']);
  table.exceptions.push(['weekday', '20261127', 2]);
  assert.deepEqual(fleet(clock, serviceDates(table, clock), now, { x: 0, z: 0 }, 470).map(({ fix }) => fix.id),
    ['schedule:20261128:0:0']);
});

test('the bundled Belgrade schedule puts buses, trolleybuses and trams on city streets', () => {
  const readData = name => readFileSync(new URL(`../public/data/${name}`, import.meta.url));
  const fleet = createScheduledFleet(JSON.parse(gunzipSync(readData('transit-fleet.json.gz'))));
  const timetable = JSON.parse(readData('transit.json'));
  const now = Date.parse('2026-11-27T12:00:00Z');
  const clock = belgradeTime(now);
  const dates = serviceDates(timetable, clock);
  const districts = [{ x: 0, z: 0 }, { x: 1450, z: 1650 }];
  const fixes = player => fleet(clock, dates, now, player, 470).map(({ fix }) => fix);
  const all = districts.flatMap(fixes);
  const types = new Set(all.map(fix => fix.type));
  assert.deepEqual(types, new Set([0, 3, 11]));
  assert.deepEqual(new Set(all.filter(fix => fix.type === 0).map(fix => fix.model)), new Set([CAF_URBOS, TATRA_KT4]));
  assert.deepEqual(districts.flatMap(fixes).map(fix => [fix.id, fix.model]), all.map(fix => [fix.id, fix.model]));
  assert.ok(all.every(fix => fix.type === 0 || fix.model === undefined));
});

test('scheduled KT4 bogie chords bend across a curve and stay safe at its endpoints', () => {
  const radius = 20;
  const shape = Array.from({ length: 61 }, (_, i) => {
    const t = (i - 30) / 50;
    return [radius * (1 - Math.cos(t)), radius * Math.sin(t), i * radius / 50];
  });
  const trip = { shape, stops: [0, 24], calls: [0, 24], model: TATRA_KT4 };
  const center = scheduledPose(trip, 12);
  assert.ok(Math.abs(center.yaw) < .01);
  assert.ok(center.bend > .1 && center.bend < kt4MaxBend);
  assert.equal(scheduledPose(trip, 0).bend, 0);
  assert.equal(scheduledPose(trip, 23.9).bend, 0);
  const reversal = { ...trip, shape: [[0, -12, 0], [0, 0, 12], [0, -12, 24]] };
  assert.equal(scheduledPose(reversal, 12).bend, 0);
});
