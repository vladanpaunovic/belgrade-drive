import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {urbanTrees} from '../src/urban-canopy.js';

test('bundled canopy records fit their tile and use supported tree dimensions', () => {
  const read = path => JSON.parse(readFileSync(new URL('../public/data/'+path,import.meta.url)));
  const {tileSize:size,tiles} = read('city/manifest.json');
  let populated = 0;
  const core = read('stari-grad.json').bounds;
  for (const key of tiles) {
    const data = read('city/'+key+'.json').urbanCanopy;
    if (!data) continue;
    populated++;
    const [i,j] = key.split('_').map(Number);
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
  assert.ok(populated > 0);
});
