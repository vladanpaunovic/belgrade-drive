import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createCityCollision } from '../server/multiplayer/map.js';
import { massingGround, streamedBuildings } from '../src/building-massing.js';
import { readTile } from '../src/city-tile-data.js';

const city = createCityCollision();
const size = city.manifest.tileSize;
const read = key => JSON.parse(readFileSync(new URL('../public/data/city/'+key+'.json',import.meta.url)));

test('room and streamed collision preserve a real courtyard, emergency passage and tile seam', () => {
  for (const [x,z,blocked] of [
    [-60.94,2152.56,false],  // Clinical Centre courtyard
    [-140,2077,false],     // Emergency vehicle passage
    [-130,2084,true],      // Adjacent ground-level wall
    [-4440,1535.7,true],   // Replacement whose footprint crosses z=1536
    [-4440,1536.2,true],
  ]) {
    const key = `${Math.floor(x/size)}_${Math.floor(z/size)}`;
    const raw = read(key);
    const tile = readTile(raw,key,size,city.manifest.step);
    assert.equal([...massingGround(raw)].some(({collider})=>collider.distance(x,z)<.8),blocked,key);
    assert.equal(tile.buildingIndex.at(x,z).some(collider=>collider.distance(x,z)<.8),blocked,key);
    assert.equal(Boolean(city.collide(x,z,.8)),blocked,key);
  }
  const prior = read('-3_1');
  assert.ok(prior.buildingMassing.omit.length);
  assert.equal(streamedBuildings(prior).length,prior.buildings.length-prior.buildingMassing.omit.length);
});
