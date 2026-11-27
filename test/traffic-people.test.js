import assert from 'node:assert/strict';
import test from 'node:test';
import { makeTrafficPerson, trafficLine } from '../src/traffic-people.js';

test('the three temperaments have different patience and following gaps', () => {
  const people = [.1, .5, .96].map(draw => makeTrafficPerson(() => draw));
  assert.deepEqual(people.map(person => person.mood), ['friendly', 'neutral', 'irritable']);
  assert.ok(people[0].patience > people[1].patience && people[1].patience > people[2].patience);
  assert.ok(people[0].followingGap > people[2].followingGap);
});

test('a friendly driver answers, a neutral driver can stay quiet, and a repeat horn annoys an irritable driver', () => {
  const friendly = makeTrafficPerson(() => .1);
  const neutral = makeTrafficPerson(() => .5);
  const irritable = makeTrafficPerson(() => .9);
  assert.equal(trafficLine(friendly, 'horn', 10, () => .9), 'traffic-friendly');
  assert.equal(trafficLine(neutral, 'horn', 10, () => .9), undefined);
  assert.equal(trafficLine(irritable, 'horn', 10, () => .9), 'traffic-neutral');
  assert.equal(trafficLine(irritable, 'horn', 12, () => .9), 'traffic-angry-horn');
});

test('a close call and collision have their own line pool and respect the cooldown', () => {
  const person = makeTrafficPerson(() => .9);
  assert.equal(trafficLine(person, 'close-pass', 1), 'traffic-angry');
  person.nextLine = 10;
  assert.equal(trafficLine(person, 'impact', 4), undefined);
  assert.equal(trafficLine(person, 'impact', 10), 'traffic-angry');
});
