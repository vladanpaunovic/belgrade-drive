import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { blockedRecovery, guardBreakRecovery, hitStagger, meleeActiveTime, meleeContact, meleeStyle, punchDuration, pushMelee, sampleMeleeStrike, stepMeleePush } from '../src/melee.js';
import { createMeleeImpact } from '../src/melee-impact.js';
import { replayPendingInputs, simulateWalk } from '../src/multiplayer-motion.js';
import { createNpcMelee } from '../src/npc-melee.js';
import { sampleMeleeFall } from '../src/melee-fall.js';

test('the fall follows its impact, settles on the local floor, then recovers', () => {
  const open = () => false;
  const flat = () => 0;
  const curb = (_x, z) => z > .88 ? .16 : 0;
  const foot = new Vector3();
  const forward = { at: 0, heading: 0, force: 5 };
  const sideways = { ...forward, heading: -Math.PI / 2 };
  const early = sampleMeleeFall(forward, 100, foot, 1.5, flat, open);
  const level = sampleMeleeFall(forward, 950, foot, 1.5, flat, open);
  const raised = sampleMeleeFall({ ...forward, fall: undefined }, 950, foot, 1.5, curb, open);
  const left = sampleMeleeFall(sideways, 950, foot, 1.5, flat, open);
  assert(early.z > .20 && early.z < .40 && Math.abs(early.x) < .01);
  assert(level.z > 1.5 && raised.z < level.z - .10);
  assert(left.x < -1.5 && Math.abs(left.z) < .01);
  assert.deepEqual(sampleMeleeFall(forward, 1800, foot, 1.5, flat, open), {
    x: 0, z: 0, lift: 0, tuck: 0, recovery: 1,
  });
  assert.deepEqual(foot.toArray(), [0, 0, 0]);
});

test('a facade deflects a glancing fall and stops a head-on fall', () => {
  const wall = { distance: x => .57 - x };
  const blocked = (x, z, radius) => wall.distance(x, z) < radius && wall;
  const run = heading => {
    const foot = new Vector3();
    const effect = { at: 0, heading, force: 5 };
    let result;
    for (let now = 0; now <= 960; now += 16) {
      result = sampleMeleeFall(effect, now, foot, 0, () => 0, blocked);
      const tilt = Math.hypot(result.x, result.z);
      const headX = tilt ? 1.69 * Math.sin(tilt) * result.x / tilt : 0;
      assert(!blocked(headX, 0, .17));
    }
    return result;
  };
  const glancing = run(1.1);
  assert(glancing.x < .38 && glancing.z > 1.4);
  const headOn = run(Math.PI / 2);
  assert(headOn.x < .26 && Math.abs(headOn.z) < .01 && headOn.tuck > .9);
});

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
  assert.equal(meleeContact({ x: 0, z: 0 }, { x: .36, z: .15 }, 0, () => false), true);
  assert.equal(meleeContact({ x: 0, z: 0 }, { x: .36, z: -.01 }, 0, () => false), false);
  assert.equal(meleeContact({ x: 0, z: 0 }, { x: 0, z: .16 }, 0,
    (x, z, radius) => Math.abs(z - .08) < radius), false);
});

test('the player strike sampler bridges a 106 ms gap only at eligible contact time', () => {
  const origin = { x: 0, z: 0 };
  const target = { x: 0, z: 1.3 };
  const open = () => false;
  const strike = { at: 1000, heading: 0 };
  const observe = (now, position = target, guard) => sampleMeleeStrike(strike, now, origin, position, open, guard);
  assert.equal(observe(995), undefined);
  assert.deepEqual(observe(1101, target, Math.PI), { at: 1000, guard: undefined, heading: 0 });
  observe(995, {x: 0, z: 1.8});
  assert.equal(observe(1101, {x: 0, z: 1.54}), undefined);
  observe(995);
  assert.equal(observe(1600), undefined);
});

test('a retreating target in reach at activation is hit on both early and late frames', () => {
  const origin = { x: 0, z: 0 };
  for (const frames of [[995, 1012, 1050, 1101], [995, 1050, 1101], [995, 1101]]) {
    const strike = { at: 1000, heading: 0 };
    let hit;
    for (const now of frames) {
      const z = now <= 1050 ? 1.50 + .12 * (now - 995) / 55 : 1.62 + .11 * (now - 1050) / 51;
      hit = sampleMeleeStrike(strike, now, origin, { x: 0, z }, () => false, now < 1000 ? Math.PI : undefined);
      if (hit) break;
    }
    assert.deepEqual(hit, { at: 1000, guard: Math.PI, heading: 0 });
  }
});

test('the current guard applies at the observed instant of contact', () => {
  const strike = { at: 1000, heading: 0 };
  const origin = { x: 0, z: 0 }, target = { x: 0, z: 1.3 };
  sampleMeleeStrike(strike, 990, origin, target, () => false);
  assert.deepEqual(sampleMeleeStrike(strike, 1000, origin, target, () => false, Math.PI),
    { at: 1000, guard: Math.PI, heading: 0 });
});

test('reduced motion keeps the contact flash and removes moving shards and camera motion', () => {
  const scene = new Group();
  const reducedMotion = { matches: false };
  const impact = createMeleeImpact(scene, reducedMotion);
  const [flash, shards] = scene.children[0].children;
  const position = new Group().position;
  impact.show(position, 0, 'hit', 1000, 4.2, true);
  assert(impact.update(1040, false) > 0);
  assert(shards.visible);
  reducedMotion.matches = true;
  assert.equal(impact.update(1040, false), 0);
  assert(flash.visible);
  assert(!shards.visible);
  const scale = flash.scale.x;
  impact.update(1080, false);
  assert.equal(flash.scale.x, scale);
});

test('a delayed snapshot replays the original movement across punch, heavy and held guard phases', () => {
  const fresh = () => ({ x: 0, z: 0, vx: 0, vz: 0, heading: 0 });
  const predicted = fresh();
  const rebased = fresh();
  const open = () => false;
  const pending = Array.from({ length: 7 }, (_, index) => ({
    command: [index + 1, 1, 0, 1, 0, 1, ...(index >= 3 ? [0] : [])],
    windupHeading: index < 6 ? Math.PI / 2 : undefined,
    heavy: index >= 3 && index < 6, guard: index === 6 ? 0 : undefined,
  }));
  function walk(body, { command, windupHeading, heavy, guard }) {
    simulateWalk(body, command, open, false, guard, windupHeading, heavy);
  }
  for (const input of pending.slice(1)) {
    walk(predicted, input);
  }
  assert.equal(replayPendingInputs(pending, 1, input => walk(rebased, input)).length, 6);
  assert.deepEqual(rebased, predicted);
  assert.equal(rebased.z.toFixed(2), '0.13');
});

test('an NPC strike survives a 106 ms gap once, and expires across a pause', () => {
  const actor = { pedestrian: new Group(), animate() {}, pose: {
    lean() {}, bank() {}, nod() {}, reach() {},
  } };
  const player = new Group();
  player.position.z = 1.3;
  const hits = [];
  const fight = createNpcMelee({
    sidewalk: { walkers: [actor] }, cafes: { patrons: [] }, blocked: () => false, ground: () => 0,
    onHit: (...args) => hits.push(args),
  });
  const update = (now, guard) => fight.update(now, 1 / 60, player, true, false, false, guard);
  fight.hit(actor, 1000, Math.PI, 0);
  update(1580);
  const impact = 1580 + meleeStyle('npc').windup;
  update(impact - 5, Math.PI);
  update(impact + 101);
  update(impact + 120);
  assert.equal(hits.length, 1);
  assert.equal(hits[0][3], true);
  assert.equal(hits[0][5], impact);
  const secondSwing = impact + 1100;
  update(secondSwing);
  update(secondSwing + meleeStyle('npc').windup - 5);
  update(secondSwing + 900);
  assert.equal(hits.length, 1);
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

test('an evaded NPC backsteps during recovery without entering a wall', () => {
  let pace;
  const actor = { pedestrian: new Group(), animate(_name, _dt, speed) { pace = speed; },
    pose: { brace() {}, lean() {}, bank() {}, nod() {}, reach() {} } };
  const player = new Group();
  player.position.z = 1.3;
  const blocked = (_x, z, radius) => z - radius < -.48;
  const fight = createNpcMelee({ sidewalk: { walkers: [actor] }, cafes: { patrons: [] }, blocked, ground: () => 0,
    onHit: () => assert.fail('A retreated defender was out of reach') });
  const update = now => fight.update(now, 1 / 60, player, true, false, false);
  fight.hit(actor, 1000, 0, 0);
  update(1580);
  const impact = 1580 + meleeStyle('npc').windup;
  player.position.z = 1.8;
  update(impact);
  assert.equal(actor.pedestrian.position.z, 0);
  const end = impact + meleeActiveTime;
  update(end);
  assert(pace < 0);
  for (let now = end + 1000 / 60; now < end + 240; now += 1000 / 60) update(now);
  const { z } = actor.pedestrian.position;
  assert(z < -.10 && !blocked(0, z, .34));
  update(end + 255);
  assert.equal(actor.pedestrian.position.z, z);
  assert.equal(pace, 0);
});

test('an NPC reads a sustained close guard, can break it twice, and checks a late guard with a quick', () => {
  const actor = { pedestrian: new Group(), animate() {}, pose: { brace() {}, lean() {}, bank() {}, nod() {}, reach() {} } };
  const player = new Group();
  player.position.z = 1.3;
  const hits = [], swings = [];
  const fight = createNpcMelee({
    sidewalk: { walkers: [actor] }, cafes: { patrons: [] }, blocked: () => false, ground: () => 0,
    onSwing: heavy => swings.push(heavy),
    onHit: (down, now, heading, blocked, attacker, at, force, heavy, guardBroken) => hits.push({ blocked, heavy, guardBroken, force }),
  });
  const update = (now, guard) => fight.update(now, 0, player, true, false, false, guard);
  fight.hit(actor, 1000, Math.PI, 0);
  const style = meleeStyle('npc', true);
  update(1340, Math.PI);
  update(1580, Math.PI);
  assert.deepEqual(swings, [true]);
  update(1580 + style.windup - 1, Math.PI);
  assert.equal(hits.length, 0);
  update(1580 + style.windup, Math.PI);
  assert.deepEqual(hits.at(-1), { blocked: false, heavy: true, guardBroken: true, force: style.force });
  const second = 1580 + style.windup + guardBreakRecovery + 270;
  update(second - 1, Math.PI);
  assert.deepEqual(swings, [true]);
  update(second, Math.PI);
  assert.deepEqual(swings, [true, true]);
  const contact = second + style.windup;
  update(contact, Math.PI);
  update(contact + 400);
  const third = contact + guardBreakRecovery + 460;
  update(third - 10, Math.PI);
  update(third, Math.PI);
  assert.deepEqual(swings, [true, true, false]);
});

test('two clean heavy contacts knock down an NPC', () => {
  const actor = { pedestrian: new Group() };
  const fight = createNpcMelee({ sidewalk: { walkers: [actor] }, cafes: { patrons: [] } });
  assert.equal(fight.hit(actor, 1000, 0, 4, 1000, true).kind, 'hit');
  assert.equal(fight.hit(actor, 2400, 0, 4, 2400, true).kind, 'down');
  assert.deepEqual([...fight.targets(2400)], []);
});

function streetFight() {
  const actor = { pedestrian: new Group(), animate() {}, pose: { brace() {}, lean() {}, bank() {}, nod() {}, reach() {} } };
  const player = new Group();
  player.position.z = 1.05;
  const hits = [];
  const blocked = () => false;
  const fight = createNpcMelee({ sidewalk: { walkers: [actor] }, cafes: { patrons: [] }, blocked, ground: () => 0,
    onHit: (_down, _now, _heading, stopped, _actor, at, _force, heavy, guardBroken) => {
      if (!stopped) hits.push(at + hitStagger(heavy, guardBroken));
    },
  });
  return {
    player, actor, hits, guard: now => fight.guard(actor, now),
    update: now => fight.update(now, 1 / 60, player, true, false, false),
    strike(now, strike, force) {
      const guard = fight.guard(actor, now);
      const contact = sampleMeleeStrike(strike, now, player.position, actor.pedestrian.position, blocked, guard?.heading, guard?.until);
      if (contact) return fight.hit(actor, now, contact.heading, force, contact.at, strike.heavy, contact.guard);
    },
  };
}

for (const character of ['miki', 'caci', 'student']) {
  test(`${character} cannot win by chaining four frontal quicks`, () => {
    const street = streetFight();
    const style = meleeStyle(character);
    const outcomes = [];
    let strike, started = 0, ready = 0;
    for (let frame = 0; frame < 360; frame++) {
      const now = frame * 1000 / 60;
      if (strike) {
        const outcome = street.strike(now, strike, style.force);
        if (outcome || now >= strike.at + meleeActiveTime) {
          outcomes.push(outcome?.kind ?? 'miss');
          if (outcome?.kind === 'block') ready += blockedRecovery;
          strike = undefined;
        }
      }
      if (started < 4 && now >= Math.max(ready, street.hits.at(-1) ?? 0)) {
        const { x, z } = street.actor.pedestrian.position;
        strike = { heading: Math.atan2(x, z - street.player.position.z), at: now + style.windup };
        ready = now + punchDuration(style, false);
        started++;
      }
      street.update(now);
    }
    assert.deepEqual(outcomes.slice(0, 3), ['hit', 'hit', 'block']);
    assert.equal(outcomes.length, 4);
    assert.ok(!outcomes.includes('down'));
    assert.ok(street.hits.length > 0, 'standing still lets the NPC land a reply');
  });
}

for (const tactic of ['heavy', 'flank']) {
  test(`a ${tactic} can beat the NPC guard`, () => {
    const street = streetFight();
    const style = meleeStyle('student');
    const quick = at => ({ heading: Math.PI, at });
    assert.equal(street.strike(1000, quick(1000), 0).kind, 'hit');
    street.update(1300);
    assert.equal(street.guard(1300), undefined);
    assert.equal(street.strike(1700, quick(1700), 0).kind, 'hit');
    street.update(2000);
    const guard = street.guard(2000);
    assert.ok(guard);
    const heavy = tactic === 'heavy';
    if (!heavy) street.player.position.z = -1.05;
    street.update(2400);
    assert.equal(street.guard(2400)?.heading, guard.heading);
    const result = street.strike(2400, { heading: heavy ? Math.PI : 0, at: 2400, heavy }, 0);
    assert.deepEqual(result, { kind: 'hit', guardBroken: heavy });
    assert.equal(street.guard(2400), undefined);
    const followUp = heavy ? 3200 : 3000;
    assert.equal(street.strike(followUp, { heading: heavy ? Math.PI : 0, at: followUp }, style.force).kind, 'down');
  });
}

test('110 ms after guard-break recovery leaves time for Miki to punish with a quick', () => {
  for (const heavy of [false, true]) {
    const street = streetFight();
    for (const at of [1000, 1700]) {
      assert.equal(street.strike(at, { heading: Math.PI, at }, 0).kind, 'hit');
      street.update(at + 300);
    }
    const breakAt = 2400;
    assert(street.strike(breakAt, { heading: Math.PI, at: breakAt, heavy: true }, 0).guardBroken);
    const { windup, force } = meleeStyle('miki', heavy);
    const followUp = { heading: Math.PI, at: breakAt + guardBreakRecovery + 110 + windup, heavy };
    let result;
    for (let now = breakAt + 10; !result && !street.hits.length && now < followUp.at + meleeActiveTime; now += 10) {
      result = street.strike(now, followUp, force);
      if (!result) street.update(now);
    }
    if (heavy) assert(!result && street.hits.length === 1, 'the NPC interrupts a second wind-up');
    else assert.equal(result?.kind, 'down');
  }
});
