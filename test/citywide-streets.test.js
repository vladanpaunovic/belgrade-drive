import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createCityCollision} from '../server/multiplayer/map.js';
import {furnitureFootprints} from '../src/street-fixtures.js';
import {readTile} from '../src/city-tile-data.js';
import {showNearbyStreetMeshes} from '../src/city-street-mesh.js';

test('mapped city stops remain solid as their street meshes leave the viewing range',()=>{
  const map=createCityCollision();
  const size=map.manifest.tileSize;
  for (const [key,ref] of [['0_0','194'],['0_1','204'],['-3_-1','1094'],['12_27','8488']]) {
    const raw=JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
    const stop=raw.street.find(s=>s[0]==='stop' && s[6]===ref);
    assert.ok(stop,ref);
    const tile=readTile(raw,key,size,map.manifest.step);
    for (const ring of furnitureFootprints(stop)) {
      const [x,z]=ring.reduce(([a,b],[px,pz])=>[a+px/4,b+pz/4],[0,0]);
      assert.equal(map.collide(x,z,.08)?.kind,'street');
      assert.ok(tile.buildingIndex.at(x,z).some(c=>c.kind==='street' && c.distance(x,z)<.08));
    }
    assert.deepEqual(furnitureFootprints(raw.street.find(r=>r[0]==='crossing')),[]);
  }
  const seamTile=JSON.parse(readFileSync(new URL('../public/data/city/0_-5.json',import.meta.url)));
  const seamStop=seamTile.street.find(row=>row[0]==='stop' && row[6]==='1203');
  const adjacentCorners=furnitureFootprints(seamStop).flat().filter(([,z])=>z < -5*size);
  assert.ok(adjacentCorners.length);
  for (const [x,z] of adjacentCorners) assert.equal(map.collide(x,z,.08)?.kind,'street');
  const mesh={userData:{streetCenter:[0,0]}}, group={userData:{streetMeshes:[mesh]}};
  showNearbyStreetMeshes(group,0,0);
  assert.equal(mesh.visible,true);
  showNearbyStreetMeshes(group,1000,0);
  assert.equal(mesh.visible,false);
});

test('all streamed map tiles own their detail records and match the import totals',()=>{
  const root=new URL('../public/data/city/',import.meta.url);
  const manifest=JSON.parse(readFileSync(new URL('manifest.json',root)));
  const totals={};
  for (const key of manifest.tiles) {
    const {street=[]}=JSON.parse(readFileSync(new URL(key+'.json',root)));
    for (const [kind,x,z,heading] of street) {
      assert.equal(Math.floor(x/manifest.tileSize)+'_'+Math.floor(z/manifest.tileSize),key);
      assert.ok(Number.isFinite(heading));
      totals[kind]=(totals[kind]??0)+1;
    }
  }
  assert.deepEqual(totals,manifest.streetFeatures);
});

test('paint and asphalt conform to the same sloped terrain triangles at grid seams', async ()=>{
  const {drapePolygon}=await import('../src/terrain-paint.js');
  const height=(x,z)=>Math.max(0,x+z-48)*.4+Math.max(0,x-48)*.2;
  const corners=[[39,0],[53,0],[53,10],[39,10]], lift=.21;
  let area=0;
  drapePolygon({tri(a,b,c){
    const x=(a[0]+b[0]+c[0])/3,z=(a[2]+b[2]+c[2])/3;
    assert.ok(Math.abs((a[1]+b[1]+c[1])/3-height(x,z)-lift)<1e-8);
    area+=Math.abs((b[0]-a[0])*(c[2]-a[2])-(c[0]-a[0])*(b[2]-a[2]))/2;
  }},corners.map(([x,z])=>[x,height(x,z)+lift,z]),height,lift,0,48);
  assert.ok(Math.abs(area-140)<1e-8);
});
