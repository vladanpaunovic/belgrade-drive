import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Group, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { makePedestrian } from '../src/actors.js';
import { poseMelee } from '../src/melee-poses.js';
import { circleCollider } from '../src/collision-shapes.js';
import { polygonCollider } from '../src/world-collision.js';
import { meleeStyle, punchWindup, punchDuration } from '../src/melee.js';

const folder = new URL('../public/models/people/', import.meta.url);
const assets = readdirSync(folder).filter(file => file.endsWith('.glb.gz'));
const identity = new Group().quaternion;
const sides = ['left', 'right'];
const flat = () => 0;
const facade = polygonCollider([[-3, -.58], [3, -.58], [3, -.66], [-3, -.66]]);
const corner = polygonCollider([[.41, -.62], [1, -.62], [1, -.40], [.41, -.40]]);
const post = circleCollider('street', 0, -.67, .036);

async function loadRig(file) {
  // Load the shipped bone hierarchies and animation tracks without the browser textures.
  const source = gunzipSync(readFileSync(new URL(file, folder)));
  const size = source.readUInt32LE(12);
  const spec = JSON.parse(source.subarray(20, 20 + size));
  for (const node of spec.nodes) delete node.mesh;
  delete spec.meshes;
  const json = Buffer.from(JSON.stringify(spec));
  const padding = Buffer.alloc((4 - json.length % 4) % 4, 32);
  const body = source.subarray(20 + size);
  const header = Buffer.from(source.subarray(0, 20));
  header.writeUInt32LE(20 + json.length + padding.length + body.length, 8);
  header.writeUInt32LE(json.length + padding.length, 12);
  const bytes = Uint8Array.from(Buffer.concat([header, json, padding, body]));
  const asset = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer, '');
  return makePedestrian(new Group(), { scene: asset.scene, clips: asset.animations });
}

function run(actor, { ground = flat, collider, heading = Math.PI, gap = false, reduced = false } = {}) {
  const { pose, pedestrian } = actor;
  const effect = { kind: 'down', at: 1, heading, force: 5 };
  const blocked = (x, z, radius) => collider?.distance(x, z) < radius ? collider : undefined;
  const read = name => pedestrian.getObjectByName('Bip01_' + name).getWorldPosition(new Vector3());
  const frames = [];
  let queries = 0;
  let minimum = Infinity;
  let wallPenetration = 0;
  let segment, frameTime, worst;
  const poseMs = [];
  function check(p, r, depth) {
    const e = r * .71;
    const floor = Math.max(ground(p.x, p.z) + depth, ...[[e, 0], [-e, 0], [0, e], [0, -e]]
      .map(([dx, dz]) => ground(p.x + dx, p.z + dz) + depth * .71));
    minimum = Math.min(minimum, p.y - floor);
    const penetration = r - (collider?.distance(p.x, p.z) ?? Infinity);
    if (penetration > wallPenetration) { wallPenetration = penetration; worst = { segment, frameTime, p: p.toArray(), r }; }
    return true;
  }
  for (let t = gap ? 583 : 0; t <= 1800; t = Math.min(1800, t + 16) + (t === 1800 ? 1 : 0)) {
    actor.animate('idle', .016);
    const started = performance.now();
    poseMelee(actor, effect, 1 + t, undefined, ground, (...args) => {
      queries++;
      return blocked(...args);
    }, { matches: reduced });
    poseMs.push(performance.now() - started);
    if (!reduced && t >= 80 && t <= 1640) {
      frameTime = t;
      segment = 'torso';
      pose.fallProbes(check);
      for (const side of sides) {
        segment = side + ' arm';
        pose.fallLimbClear(side, true, check);
        segment = side + ' leg';
        pose.fallLimbClear(side, false, check);
      }
    }
    frames.push({ t, pelvis: read('Pelvis'), head: read('Head'), knee: read('L_Calf'),
      toe: read('L_Toe0'), otherToe: read('R_Toe0'), hand: read('L_Hand'),
      tilt: pedestrian.children[0].quaternion.angleTo(identity) });
  }
  assert.deepEqual(pedestrian.position.toArray(), [0, 0, 0]);
  return { frames, effect, queries, minimum, wallPenetration, worst, poseMs };
}

test('shipped player and NPC rigs articulate, plant both soles and clear fall contacts', async t => {
  for (const file of assets) await t.test(file, async () => {
    const actor = await loadRig(file);
    const level = run(actor);
    const at = (ms, result = level) => result.frames.find(frame => frame.t >= ms);
    const low = at(800);
    const up = at(1200);
    assert(low.pelvis.y <= .21 && low.knee.y - low.pelvis.y > .13 && low.head.y < .36);
    assert(at(96).pelvis.y < .81 && at(96).hand.y > .70 && Math.max(...level.frames.filter(frame => frame.t > 100 && frame.t < 360).map(frame => frame.hand.y)) > at(96).hand.y + .16);
    assert(low.hand.y < .11 && up.head.y - low.head.y > .37 && up.pelvis.y - low.pelvis.y < .12);
    assert(at(1800).tilt < 1e-7 && at(1800).pelvis.y > .87);
    for (const frame of level.frames.filter(frame => frame.t >= 144 && frame.t < 1640)) {
      assert(frame.toe.distanceTo(low.toe) < .009 && frame.otherToe.distanceTo(low.otherToe) < .009);
    }
    const trials = [];
    for (const options of [{}, { ground: (_x, z) => z < -.58 ? .16 : 0 },
      { ground: (_x, z) => -.23 * z, heading: Math.PI - .4 },
      { collider: facade }, { collider: facade, heading: Math.PI - .85 },
      { collider: post, gap: true }, { collider: corner, heading: Math.PI - .45, gap: true }]) {
      const result = run(actor, options);
      trials.push(result);
      const note = JSON.stringify({ ...options, minimum: result.minimum, wallPenetration: result.wallPenetration, worst: result.worst });
      assert(result.minimum >= -.004, note);
      assert(result.wallPenetration < .004, note);
    }
    const headOn = run(actor, { collider: facade });
    const glance = run(actor, { collider: facade, heading: Math.PI - .85 });
    assert(headOn.effect.fall.wall > 0 && !headOn.effect.fall.glance && at(760, headOn).tilt < .65);
    assert(glance.effect.fall.glance && at(760, glance).head.x > .77 && at(760, glance).head.z > -.58);
    const reduced = run(actor, { reduced: true });
    assert(reduced.queries === 0 && !reduced.effect.fall && reduced.frames.every(frame => frame.tilt < 1e-7));
    if (process.env.FALL_METRICS === '1') {
      const sample = trials.flatMap(result => result.poseMs).sort((a, b) => a - b);
      console.log(JSON.stringify({ file,
        toeCm: +Math.max(...level.frames.filter(frame => frame.t > 144 && frame.t < 1640)
          .map(frame => 100 * frame.toe.distanceTo(low.toe))).toFixed(3),
        worstFloorMm: +(1000 * Math.min(...trials.map(result => result.minimum))).toFixed(3),
        worstWallMm: +(1000 * Math.max(...trials.map(result => result.wallPenetration))).toFixed(3),
        p95PoseMs: +sample[Math.floor(sample.length * .95)].toFixed(3),
      }));
    }
  });
});

test('standing melee uses distinct load, extension, brace and recovery on the shipped rigs', async t => {
  for (const file of assets) await t.test(file, async () => {
    const actor = await loadRig(file);
    const { pedestrian } = actor;
    const character = file.includes('.preview.') ? 'npc' : file.split('.')[0];
    function sample(effect, time, guard) {
      actor.animate('idle', 0);
      poseMelee(actor, effect, time, guard, flat, () => false, { matches: true });
      const read = name => pedestrian.getObjectByName('Bip01_' + name).getWorldPosition(new Vector3());
      return {
        pelvis: read('Pelvis'), head: read('Head'), shoulders: read('L_UpperArm').sub(read('R_UpperArm')),
        left: read('L_Hand'), right: read('R_Hand'), ankles: read('L_Foot').sub(read('R_Foot')),
      };
    }
    const idle = sample(undefined, 0);
    const guard = sample(undefined, 0, 0);
    assert(guard.pelvis.y < idle.pelvis.y - .075);
    assert(Math.abs(guard.ankles.z - idle.ankles.z) > .17);
    assert(Math.min(guard.left.y, guard.right.y) > Math.min(idle.left.y, idle.right.y) + .24);
    const block = sample({ kind: 'block', at: 0 }, 36, 0);
    assert(block.head.z < guard.head.z - .13, 'Blocked contact should visibly compress and rock the guard');
    for (const left of [true, false]) {
      const swing = { kind: 'swing', character, heading: 0, left, at: 0 };
      const heavy = { ...swing, heavy: true };
      const quickStyle = meleeStyle(character), heavyStyle = meleeStyle(character, true);
      const quickAt = punchWindup(quickStyle), heavyAt = punchWindup(heavyStyle);
      const hand = left ? 'left' : 'right';
      const quickLoad = sample(swing, quickAt - 90);
      const heavyLoad = sample(heavy, heavyAt - 150);
      const quickContact = sample(swing, quickAt);
      const heavyContact = sample(heavy, heavyAt);
      assert(heavyLoad.pelvis.y < quickLoad.pelvis.y - .09);
      assert(heavyLoad.ankles.length() > quickLoad.ankles.length() + .13);
      assert(Math.abs(heavyLoad.shoulders.z - heavyContact.shoulders.z) > .31);
      assert(Math.abs(quickLoad.shoulders.z - quickContact.shoulders.z) > .18);
      assert(quickContact[hand].z > quickLoad[hand].z + .46);
      assert(heavyContact[hand].z > heavyLoad[hand].z + .55);
      const retracted = sample(swing, quickAt + 145);
      assert(retracted[hand].z < quickContact[hand].z - .29);
      assert(retracted[hand].y > idle[hand].y + .15);
      const ready = sample(swing, punchDuration(quickStyle));
      assert(ready[hand].y > idle[hand].y + .15);
      assert(ready.pelvis.y < idle.pelvis.y - .04);
      const rested = sample(swing, punchDuration(quickStyle) + 1200);
      assert(rested[hand].distanceTo(idle[hand]) < 1e-6);
    }
    const recoil = sample({ kind: 'hit', at: 0, heading: Math.PI }, 36);
    const reset = sample({ kind: 'hit', at: 0, heading: Math.PI }, 145);
    assert(recoil.head.z < idle.head.z - .18);
    assert(reset.pelvis.y < idle.pelvis.y - .075 && reset.head.z > recoil.head.z + .20);
    assert.deepEqual(pedestrian.position.toArray(), [0, 0, 0]);
  });
});
