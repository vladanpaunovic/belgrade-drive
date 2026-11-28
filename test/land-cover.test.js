import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Color } from 'three';
import { canopyCells, groundCover, woodlandTrees } from '../src/land-cover.js';

test('adjacent WorldCover tiles agree on their shared crop edge', () => {
  const size = 1536;
  const sample = (i,j) => {
    const {cover} = JSON.parse(readFileSync(new URL(`../public/data/city/${i}_${j}.json`,import.meta.url)));
    return groundCover({cover,left:i*size,top:j*size},size);
  };
  const west = sample(-12,5), east = sample(-11,5);
  const base = new Color('#a1a990');
  let hasCrop = false;
  for (let z = 5*size; z <= 6*size; z += 48) {
    const a = west(-11*size,z,base), b = east(-11*size,z,base);
    assert.ok(a.shade.equals(b.shade));
    assert.equal(a.crop,b.crop);
    hasCrop ||= a.crop > 0;
  }
  assert.ok(hasCrop);
  assert.equal(groundCover({},size),undefined);
});

test('woodland bits reconstruct the same signed-world positions as the importer', () => {
  const cover = ['',Buffer.from([0b1001]).toString('base64')];
  assert.deepEqual(woodlandTrees({cover,left:-48,top:48},48),[[-42,59],[-8,92]]);
  assert.deepEqual(woodlandTrees({},48),[]);
});

test('canopy tiers reconstruct the baked positions on either side of a negative-world seam', () => {
  const cover = ['', null, 'yw=='];
  assert.deepEqual([...canopyCells({cover,left:-48,top:48},48)],
    [[-39,61,3,109],[-11,59,2,54],[-10,88,3,89]]);
  assert.deepEqual([...canopyCells({cover,left:0,top:48},48)],
    [[11,60,3,82],[37,63,2,24],[34,80,3,22]]);
  assert.deepEqual([...canopyCells({cover: ['', 'CQ=='],left:-48,top:48},48)],[]);
});
