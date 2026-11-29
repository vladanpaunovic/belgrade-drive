import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createRemarkReactions, getPlayerRemark, playerRemarks, trafficThreatensWalker, walkerCrossingAhead } from '../src/player-remarks.js';
import { nearRoadwork } from '../src/roadworks.js';

test('every playable line has a stable network ID, a recording and a credited source', () => {
  const credits = readFileSync(new URL('../public/data/CREDITS.txt', import.meta.url), 'utf8');
  for (const [character, lines] of Object.entries(playerRemarks)) {
    for (const line of lines) {
      assert.equal(getPlayerRemark(character, line.id), line);
      assert.match(line.text, /[.!?]$/);
      assert.ok(readFileSync(new URL(`../public/audio/voices/${line.clip}.mp3`, import.meta.url)).length > 1000);
      assert.ok(credits.includes(`${line.clip.split('/').at(-1)} | `));
    }
  }
  assert.equal(getPlayerRemark('caci', 5), undefined); // Retired mid-sentence coffee clip.
  assert.equal(getPlayerRemark('__proto__', 1), undefined);
});

test('only sustained scenery or actual events speak, with no walking or manual fallback line', () => {
  const react = createRemarkReactions(playerRemarks.student);
  const heard = [];
  let time;
  const say = (id, started) => { started(time); heard.push(getPlayerRemark('student', id).topic); return true; };
  const see = (topics, at, manual = false) => { time = at; react(topics, at, say, manual); };
  see(['street', 'transit', 'cafe'], 0, true);
  see(['ana'], 2000);
  see([], 2250);
  see(['campus'], 5000);
  see(['campus'], 6000);
  see(['campus'], 200000);
  see([], 201000);
  see(['hurt'], 202000);
  see(['ana'], 204000);
  see([], 220000);
  see(['students'], 230000, true);
  assert.deepEqual(heard, ['campus', 'hurt', 'students']);
});

test('a busy voice does not consume an encounter or replace it with a lower priority topic', () => {
  const react = createRemarkReactions(playerRemarks.caci);
  const topics = ['hurt', 'students'];
  assert.equal(react(topics, 1, () => false), false);
  assert.equal(react(topics, 400, id => getPlayerRemark('caci', id).topic === 'hurt'), true);
});

test('Komšija sets off once and a poster already heard leaves new reactions eligible', () => {
  const react = createRemarkReactions(playerRemarks.miki);
  const heard = [];
  const encounter = (topics, time) => react(topics, time, (id, started) => {
    started(time);
    heard.push(getPlayerRemark('miki', id).topic);
    return true;
  });
  encounter(['vucic'], 0);
  encounter(['vucic'], 1000);
  encounter(['vucic', 'setting-out'], 3000);
  encounter(['vucic', 'setting-out'], 12000);
  encounter(['crash', 'vucic'], 17000);
  encounter([], 18500);
  encounter(['car-fault'], 24000);
  encounter(['close-pass'], 29000);
  encounter(['setting-out'], 220000);
  encounter(['setting-out'], 222000);
  assert.deepEqual(heard, ['vucic', 'setting-out', 'crash', 'car-fault', 'close-pass']);
});

test('a close pass requires a moving bumper to approach the walker at street level', () => {
  const vehicle = { car: { position: { x: 0, y: 0, z: 0 }, rotation: { y: Math.PI / 2 } },
    spec: { width: 2, length: 4 }, speed: 7 };
  const threatened = (x, y, z) => trafficThreatensWalker({ x, y, z }, vehicle);
  assert.ok(threatened(4, 0, .8));
  for (const point of [[-3, 0, 0], [4, 0, 3], [4, 5, 0], [12, 0, 0]]) assert.equal(threatened(...point), false);
  vehicle.reversing = true;
  assert.ok(threatened(-4, 0, .8));
  assert.equal(threatened(4, 0, .8), false);
  vehicle.speed = 2;
  assert.equal(threatened(-4, 0, .8), false);
});

test('yielding requires a visible walker crossing in the lane ahead on the same level', () => {
  const car = { position: { x: 0, y: 0, z: 0 }, rotation: { y: Math.PI / 2 } };
  const spec = { width: 2, length: 4 };
  const crossing = (x, y, z, phase = 'crossing', visible = true) => walkerCrossingAhead(car, spec, [{
    route: {}, walk: { phase }, pedestrian: { position: { x, y, z }, visible },
  }]);
  assert.ok(crossing(5, 0, 1));
  assert.equal(crossing(-5, 0, 0), false);
  assert.equal(crossing(5, 4, 0), false);
  assert.equal(crossing(5, 0, 5), false);
  assert.equal(crossing(5, 0, 1, 'at-kerb'), false);
  assert.equal(crossing(5, 0, 1, 'crossing', false), false);
});

test('road closure speech works along a closed section and misses adjacent streets', () => {
  const works = [{ path: [[0, 0], [100, 0]] }];
  assert.ok(nearRoadwork(works, { x: 50, z: 4 }, 12));
  assert.equal(nearRoadwork(works, { x: 50, z: 20 }, 12), false);
  assert.equal(nearRoadwork(works, { x: -20, z: 0 }, 12), false);
});

test('dropping a stale or failed audio load leaves the next genuine encounter eligible', () => {
  const react = createRemarkReactions(playerRemarks.miki);
  let count = 0;
  const loading = () => { count++; return true; };
  react(['vucic'], 1000, loading, true);
  react([], 2000, loading);
  react(['vucic'], 3000, loading);
  react(['vucic'], 4500, loading);
  assert.equal(count, 2);
});
