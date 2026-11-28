import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createCityCollision } from '../server/multiplayer/map.js';
import { readTile } from '../src/city-tile-data.js';
import { barrierSegments } from '../src/realm-barriers.js';

test('town-centre roadway stays clear and both simulations collide with yard barriers', () => {
  const map = createCityCollision();
  const key = '12_27';
  const {tileSize,step} = map.manifest;
  const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
  const tile = readTile(raw,key,tileSize,step);
  const homeFrontages = tile.realm.barriers.filter(([kind])=>kind>=3);
  assert.ok(homeFrontages.length>10);
  for (const row of homeFrontages.slice(0,15)) for (const {point,length} of barrierSegments(row)) {
    const [x,z] = point(length/2,0);
    assert.ok(tile.buildingIndex.at(x,z).some(shape=>shape.kind==='street' && shape.distance(x,z)<0));
    assert.equal(map.collide(x,z,.1)?.kind,'street');
  }
  const street = tile.segments.filter(road=>road.name==='Slobodana Jovanovića');
  assert.ok(street.length>0);
  for (const road of street) {
    const [x,z] = road.a.map((value,i)=>(value+road.b[i])/2);
    assert.equal(map.collide(x,z,.83),undefined);
  }
});
