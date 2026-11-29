import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { createStreetVoices } from '../src/street-voices.js';

const listener = new Vector3();
function person(speaker, z = -4) {
  return { speaker, pedestrian: { visible: true, position: new Vector3(0, 0, z), rotation: { y: 0 } } };
}

test('only someone sharing a table replies after the recorded opener actually plays', () => {
  const pick = createStreetVoices(() => 0);
  const table = {}, man = person('Komšija'), woman = person('Komšinica');
  man.table = woman.table = table;
  const hear = (time, driving = false) => pick(time, listener, [], [man, woman], driving);
  assert.equal(hear(0, true), undefined);
  const opener = hear(2);
  assert.equal(opener.actor, man);
  assert.equal(opener.line.clip, 'street/bozovic-kafa');
  opener.onStart(3, 4);
  assert.equal(hear(7.1), undefined);
  const answer = hear(7.5);
  assert.equal(answer.actor, woman);
  assert.equal(answer.line.text, 'Da li je to moguće?');
  assert.equal(hear(240), undefined);
});

test('no café conversation comes from another table or through a wall, and leaving cancels the reply', () => {
  const pick = createStreetVoices(() => 0);
  const man = person('Komšija'), woman = person('Komšinica');
  man.table = {}; woman.table = {};
  assert.equal(pick(0, listener, [], [man, woman]), undefined);
  woman.table = man.table;
  assert.equal(pick(1, listener, [], [man, woman], false, () => false), undefined);
  const line = pick(2, listener, [], [man, woman]);
  line.onStart(2, 4);
  woman.fighting = true;
  assert.equal(pick(7, listener, [], [man, woman]), undefined);
});

test('a pedestrian speaks about a wait only after waiting at the kerb, and a near miss requires a real traffic reaction', () => {
  const pick = createStreetVoices(() => 0);
  const actor = person('Komšinica');
  actor.route = {}; actor.walk = { phase: 'walking' };
  const hear = t => pick(t, listener, [actor], []);
  assert.equal(hear(0), undefined);
  actor.walk.phase = 'at-kerb';
  assert.equal(hear(10), undefined);
  assert.equal(hear(11), undefined);
  assert.equal(hear(12), undefined);
  const waiting = hear(13);
  assert.equal(waiting.line.text, 'Ima vremena.');
  assert.equal(waiting.addressed, undefined);
  waiting.onStart(14, 1);
  assert.equal(hear(240), undefined);
  actor.reaction = { kind: 'traffic' };
  const traffic = hear(241);
  assert.equal(traffic.line.text, 'O čemu se radi?');
  traffic.onStart(241, 1);
  assert.equal(hear(480), undefined);
});

test('a walker complaining about the wait invites a player reply at the crossing', () => {
  const pick = createStreetVoices(() => .5);
  const actor = person('Komšija');
  actor.route = {}; actor.walk = { phase: 'at-kerb' };
  for (const t of [0, 1, 2]) assert.equal(pick(t, listener, [actor], []), undefined);
  const line = pick(3, listener, [actor], []);
  assert.equal(line.line.text, 'Sve nešto čekamo, do kada, ne znam.');
  assert.equal(line.addressed, 'crossing-wait');
});

test('a passerby greets someone facing them on foot only once on that route', () => {
  const pick = createStreetVoices(() => .99);
  const actor = person('Komšinica', 2);
  actor.route = {}; actor.walk = { phase: 'walking' };
  const hear = (t, driving) => pick(t, listener, [actor], [], driving);
  assert.equal(hear(1), undefined);
  actor.pedestrian.rotation.y = Math.PI;
  assert.equal(hear(2, true), undefined);
  const greeting = hear(3);
  assert.equal(greeting.line.text, 'Kako ste?');
  greeting.onStart(3, 1);
  assert.equal(hear(200), undefined);
});

test('offers a seat to the player at a solitary table and never treats a tablemate’s greeting as addressed to the player', () => {
  const pick = createStreetVoices(() => .99);
  const patron = person('Komšinica', -2), guest = person('Komšija', -2);
  patron.table = {};
  const offer = pick(0, listener, [], [patron]);
  assert.equal(offer.line.text, 'Možete sesti.');
  assert.equal(offer.addressed, 'seat');
  patron.table = guest.table = {};
  const conversation = pick(3, listener, [], [patron, guest]);
  assert.equal(conversation.line.text, 'Kako ste?');
  assert.equal(conversation.addressed, undefined);
});
