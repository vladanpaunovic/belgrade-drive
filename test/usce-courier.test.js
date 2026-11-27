import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createCityCollision } from '../server/multiplayer/map.js';
import blocks from '../src/usce-blocks.json' with { type:'json' };
import survey from '../scripts/usce-survey.json' with { type:'json' };

test('Ušće approaches stay driveable and streamed furniture retains shared collision', () => {
  const map = createCityCollision();
  for (const {point} of survey.arrows) assert.equal(map.collide(...point,.82),undefined);
  for (const {name,solids} of blocks) {
    const file = readFileSync(new URL(`../public/data/city/usce/${name}.glb`,import.meta.url));
    assert.equal(file.toString('ascii',0,4),'glTF');
    assert.equal(file.readUInt32LE(8),file.length);
    for (const ring of solids) {
      const [x,z] = ring.reduce(([x,z],[a,b]) => [x+a/ring.length,z+b/ring.length],[0,0]);
      assert.equal(map.collide(x,z,.08)?.kind,'street');
    }
  }
});
