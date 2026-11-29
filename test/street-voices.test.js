import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { createStreetVoices } from '../src/street-voices.js';

test('nearby pedestrians take turns, keep their voices and vary their lines', () => {
  const pick = createStreetVoices(() => 0);
  const listener = new Vector3();
  const actor = () => ({ speaker: 'Komšinica', pedestrian: { visible: true, position: new Vector3(4, 0, 0) } });
  const walker = actor(), patron = actor();
  const speak = now => pick(now, listener, [walker], [patron]);
  const first = speak(5);
  assert.equal(first.actor, walker);
  assert.equal(speak(8), undefined);
  const second = speak(16);
  assert.equal(second.actor, patron);
  assert.notEqual(second.line.speaker, first.line.speaker);
  const third = speak(28);
  assert.equal(third.actor, walker);
  assert.equal(third.line.speaker, first.line.speaker);
  assert.notEqual(third.line.clip, first.line.clip);
  walker.fighting = true;
  patron.pedestrian.position.y = 15;
  assert.equal(speak(42), undefined);
  walker.fighting = false;
  walker.pedestrian.visible = false;
  assert.equal(speak(44), undefined);
});

test('each street voice uses all six recordings before repeating, including across different people', () => {
  const pick = createStreetVoices(() => 0);
  let now = 20;
  const actors = Array.from({ length: 4 }, () => ({
    speaker: 'Komšija', pedestrian: { visible: true, position: new Vector3() },
  }));
  const hear = actor => pick(now += 20, new Vector3(), [actor], []).line;
  const first = hear(actors[0]);
  hear(actors[1]);
  hear(actors[2]);
  const cycle = [first, ...Array.from({ length: 5 }, (_, i) => hear(actors[i % 2 ? 0 : 3]))];
  assert.ok(cycle.every(line => line.speaker === first.speaker));
  assert.equal(new Set(cycle.map(line => line.clip)).size, 6);
  assert.notEqual(hear(actors[0]).clip, cycle.at(-1).clip);
});
