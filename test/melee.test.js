import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { meleeActiveTime, meleeContact, meleeStyle, pushMelee, stepMeleePush } from '../src/melee.js';
import { createNpcMelee } from '../src/npc-melee.js';

test('knockback slides along a wall and thin obstructions deny contact', () => {
  const body = { x: 0, z: 0 };
  const blocked = (x, z, radius) => x + radius > .39;
  pushMelee(body, Math.PI / 4, 4, true);
  stepMeleePush(body, 1 / 30, blocked);
  assert.equal(body.x, 0);
  assert.equal(body.kickX, 0);
  assert(body.z > .1 && body.kickZ > 0);
  assert.equal(meleeContact({ x: 0, z: 0 }, { x: 0, z: 1.48 }, 0,
    (x, z, radius) => Math.abs(z - .57) < radius), false);
  assert.equal(meleeContact({ x: 0, z: 0 }, { x: 0, z: -.2 }, 0, () => false), false);
});

test('an NPC telegraphs, can be evaded, and leaves an opening when blocked', () => {
  const actor = { pedestrian: new Group(), animate() {}, pose: {
    lean() {}, bank() {}, nod() {}, reach() {},
  } };
  const player = new Group();
  player.position.z = 1.3;
  const hits = [];
  let swings = 0;
  const fight = createNpcMelee({
    sidewalk: { walkers: [actor] }, cafes: { patrons: [] }, blocked: () => false, ground: () => 0,
    onSwing: () => swings++, onHit: (...args) => hits.push(args),
  });
  const update = (now, guard) => fight.update(now, 1 / 60, player, true, false, false, guard);
  const { windup, recovery } = meleeStyle('npc');
  fight.hit(actor, 1000, Math.PI, 0);
  update(1580);
  assert.equal(swings, 1);
  player.position.x = 1.4;
  update(1580 + windup);
  update(1580 + windup + meleeActiveTime);
  player.position.x = 0;
  update(1580 + windup + meleeActiveTime + 1);
  assert.equal(hits.length, 0);
  const recoveryEnd = 1580 + windup + recovery;
  update(recoveryEnd + 40);
  assert.notEqual(actor.pedestrian.position.x, 0);
  const secondSwing = recoveryEnd + 280;
  update(secondSwing);
  assert.equal(swings, 2);
  update(secondSwing + windup, Math.PI);
  assert.equal(hits.length, 1);
  assert.equal(hits[0][3], true);
  update(secondSwing + windup + recovery + 480);
  assert.equal(swings, 2);
});
