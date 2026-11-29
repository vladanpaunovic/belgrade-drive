import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createRemarkReactions, getPlayerRemark, playerRemarks } from '../src/player-remarks.js';
import { nearRoadwork } from '../src/roadworks.js';

test('every playable line has a stable network ID, a recording and a credited source', () => {
  const credits = readFileSync(new URL('../public/data/CREDITS.txt', import.meta.url), 'utf8');
  for (const [character, lines] of Object.entries(playerRemarks)) {
    for (const line of lines) {
      assert.equal(getPlayerRemark(character, line.id), line);
      assert.match(line.text, /[.?]$/);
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
