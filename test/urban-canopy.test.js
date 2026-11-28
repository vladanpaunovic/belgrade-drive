import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {urbanCanopyLoader, urbanTrees} from '../src/urban-canopy.js';
import shards from '../src/urban-canopy-index.json' with {type:'json'};

test('bundled canopy records fit their tile and use supported tree dimensions', () => {
  const read = path => JSON.parse(readFileSync(new URL('../public/data/'+path,import.meta.url)));
  const {tileSize:size,tiles} = read('city/manifest.json');
  const keys = new Set(tiles);
  const core = read('stari-grad.json').bounds;
  for (const shard of shards) {
    for (const [key,data] of Object.entries(read('urban-canopy/'+shard+'.json'))) {
      assert.ok(keys.has(key));
      const [i,j] = key.split('_').map(Number);
      assert.equal(shard,`${Math.floor(i/4)}_${Math.floor(j/4)}`);
      const [left,top] = [i*size,j*size];
      const seen = new Set();
      for (const [x,z,,height,width] of urbanTrees(data,left,top)) {
        assert.ok(x>=left && x<left+size && z>=top && z<top+size);
        assert.ok(x<core[0] || x>core[1] || z<core[2] || z>core[3]);
        assert.ok(height>=5 && height<=19 && width>=3.5 && width<=11);
        assert.ok(!seen.has(`${x},${z}`));
        seen.add(`${x},${z}`);
      }
      assert.equal(seen.size,Buffer.from(data,'base64').length/4);
    }
  }
});

test('canopy shards share concurrent requests, respect the base path, and retry failed fetches', async t => {
  let calls = 0;
  const fetch = t.mock.method(globalThis,'fetch', async url => {
    assert.equal(url,'/game/data/urban-canopy/0_0.json');
    if (++calls === 1) return new Response(null,{status:503});
    return Response.json({'2_2':'tree data'});
  });
  const load = urbanCanopyLoader('/game/');
  assert.equal(await load('100_100'),undefined);
  assert.equal(fetch.mock.callCount(),0);
  assert.deepEqual(await Promise.all([load('2_2'),load('2_3')]),[undefined,undefined]);
  assert.equal(fetch.mock.callCount(),1);
  assert.deepEqual(await Promise.all([load('2_2'),load('2_3')]),['tree data',undefined]);
  assert.equal(fetch.mock.callCount(),2);
});
