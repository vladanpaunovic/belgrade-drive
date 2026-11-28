import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createCityCollision} from '../server/multiplayer/map.js';
import {furnitureFootprints} from '../src/street-fixtures.js';
import {readTile} from '../src/city-tile-data.js';
import {showNearbyStreetMeshes} from '../src/city-street-mesh.js';
import {facadeLayout,facadeProfile,loggiaBay} from '../src/streamed-facades.js';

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

test('street façades retain building scale and distinguish low-rise districts from apartment blocks',()=>{
  const house = {meters:6.9,style:2,form:1};
  const outer = facadeProfile(house,18500,42100,92,17);
  const zemun = facadeProfile(house,-3800,-3200,92,17);
  const slab = facadeProfile({meters:33.9,style:1,form:2},-3400,125,920,17);
  const warehouse = facadeProfile({meters:10,style:1,form:4},-3400,125,920,17);
  assert.equal(outer.levels,2);
  assert.equal(zemun.levels,2);
  assert.equal(slab.levels,11);
  assert.equal(warehouse.levels,1);
  assert.equal(new Set([outer.family,zemun.family,slab.family,warehouse.family]).size,4);
});

test('one- and two-bay street façades always select a door bay while shops and rear walls use their own rows',()=>{
  for (const phase of [0,1,2,16]) {
    assert.deepEqual(facadeLayout(4,0,phase,true,1),{bays:1,door:0,frontage:2,family:0});
    assert.deepEqual(facadeLayout(8,0,phase,true,1),{bays:2,door:phase%2,frontage:2+phase%2,family:0});
  }
  assert.equal(facadeLayout(8,1,16,true,3).frontage,1);
  assert.equal(facadeLayout(8,1,16,false,3).frontage,0);
  assert.equal(facadeLayout(2,1,16,false,1).family,7);
});

test('documented estate footprints and cladding select distinct elevations',()=>{
  const mapped = (key,x,z)=>{
    const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
    const tile = readTile(raw,key,1536,48);
    const building = tile.buildings.find(({ring:[a]})=>a[0]===x && a[1]===z);
    assert.ok(building,`${key} contains the footprint at ${x},${z}`);
    return building;
  };
  const apartment = mapped('2_2',4159.5,3876); // Zidarska 4
  const profile = (x,z,building=apartment)=>facadeProfile(building,x,z,369,12);
  assert.equal(profile(4159.5,3876).family,3);
  assert.equal(profile(4159.5,3876).levels,6);
  assert.equal(profile(4110,506,mapped('2_0',4110,506)).family,3); // Marijane Gregoran 46
  assert.equal(profile(2392,2119.5).family,4); // mixed Zvezdara streets
  assert.equal(profile(4159.5,3876,{...apartment,finish:['#ab7964']}).family,4);
  assert.equal(profile(4159.5,3876,{...apartment,form:2 | (1 << 3)}).family,4);
  const tower = mapped('2_1',4009.5,2689); // Vjekoslava Kovača 14
  assert.equal(facadeProfile(tower,4009.5,2689,475,12).family,4);
  const cooperative = mapped('0_0',441.5,1187.5);
  assert.equal(facadeProfile(cooperative,441.5,1187.5,1400,12).family,2);
  assert.equal(loggiaBay(4,0),2);
  assert.equal(loggiaBay(4,3),1);
  assert.equal(loggiaBay(5,10),4);
  assert.equal(loggiaBay(1,3),-1);
  assert.equal(loggiaBay(4,2),-1);
});

test('mapped sidewalks, stone paving and model replacements survive the offline import',()=>{
  const load = key=>JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
  const zemun = readTile(load('-3_-3'),'-3_-3',1536,48);
  assert.ok(zemun.roads.some(road=>((road.form >> 4) & 3)===1));
  const center = readTile(load('0_0'),'0_0',1536,48);
  assert.ok(center.roads.some(road=>(road.form&15)===5));
  assert.ok(center.treeRows.length>0);
  assert.ok(center.buildings.some(building=>building.landmark==='saintMark'));
  const east = readTile(load('2_2'),'2_2',1536,48);
  assert.equal(east.buildings.filter(building=>building.landmark==='rudo').length,3);
});
