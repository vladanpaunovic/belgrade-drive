import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createCityCollision } from '../server/multiplayer/map.js';
import { readTile } from '../src/city-tile-data.js';
import { barrierSegments, barrierWidths, realmBarriers } from '../src/realm-barriers.js';
import { parkedColliders, parkingFrame } from '../src/parked-cars.js';
import { signedDistance } from '../src/world-collision.js';
import { addParkingMeshes } from '../src/parked-car-mesh.js';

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

test('a parked car beside a negative-world seam blocks the same probes on both sides', () => {
  const map = createCityCollision();
  const {tileSize,step} = map.manifest;
  const key = '-1_1';
  const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
  const row = raw.realm.parking.find(([qx,qz])=>qx===-12 && qz===11524);
  assert.ok(row);
  const {x,z,point} = parkingFrame(row);
  const [{ring,collider}] = parkedColliders([row]);
  assert.ok(ring.every(([px,pz])=>raw.realm.surfaces.some(([kind,[outer,...holes]])=>
    kind===0 && signedDistance(px,pz,outer.map(p=>p.map(v=>v/2))) < 0 &&
    holes.every(hole=>signedDistance(px,pz,hole.map(p=>p.map(v=>v/2))) >= 0))));
  const tile = readTile(raw,key,tileSize,step);
  for (const [px,pz,radius] of [[x,z,.83],[.1,z,2.5],[...point(0,6),.25]]) {
    const expected = collider.distance(px,pz) < radius;
    const client = tile.buildingIndex.at(px,pz).some(shape=>shape.distance(px,pz)<radius);
    assert.equal(client,expected);
    assert.equal(Boolean(map.collide(px,pz,radius)),expected);
  }
  assert.equal(parkedColliders([[...row.slice(0,3),-1,1]]).length,0);
});

test('parked wheels and paint follow the terrain triangle slope in one street cell', () => {
  const row = [-4,7,12,1,1];
  const vertices = [], cells = [];
  const receive = (...args)=>vertices.push(...args.slice(0,-1));
  const height = (x,z) => 151 + x*.11 - z*.13;
  addParkingMeshes((x,z)=>{
    cells.push([x,z]);
    return {body:{quad:receive,tri:receive}};
  },[row],height,48);
  assert.deepEqual(cells,[[-1,1.75]]);
  const wheelClearance = vertices.map(([x,y,z])=>y-height(x,z));
  assert.ok(Math.min(...wheelClearance) > -.02 && Math.min(...wheelClearance) < .05);
  assert.ok(Math.max(...wheelClearance) > 1.4);
  assert.ok(vertices.filter(([x,y,z])=>Math.abs(y-height(x,z)-.068) < 1e-7).length >= 8);
  vertices.length = 0;
  addParkingMeshes(()=>({body:{quad:receive,tri:receive}}),[[...row.slice(0,4),0,2]],height,48);
  const minimum = Math.min(...vertices.map(([x,y,z])=>y-height(x,z)));
  assert.ok(minimum > .158 && minimum < .169);
});

test('curb parking uses one tile owner and never touches the driving ribbon or footway', () => {
  const map = createCityCollision();
  const {tileSize,step,tiles,curbParking} = map.manifest;
  let cars = 0, closest = {gap:Infinity};
  for (const key of tiles) {
    const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
    if (!raw.realm?.curbParking) continue;
    const tile = readTile(raw,key,tileSize,step);
    const runs = tile.segments.filter(segment=>segment.curbParking);
    for (const row of raw.realm.parking.filter(row=>row[5]===2)) {
      const {x,z} = parkingFrame(row);
      const [{ring}] = parkedColliders([row]);
      const seam = Math.min(...ring.flatMap(([px,pz])=>[
        px-tile.left,pz-tile.top,tile.left+tileSize-px,tile.top+tileSize-pz
      ]));
      assert.ok(seam>=.25,key);
      if (seam < closest.gap) closest = {gap:seam,x,z,tile};
      assert.ok(runs.some(road=>road.curbParking.some(run=>ring.every(([px,pz])=>{
        const dx = px-road.a[0], dz = pz-road.a[1];
        const along = dx*road.dx+dz*road.dz;
        const lateral = (dz*road.dx-dx*road.dz)*run.side;
        return run.from+run.width*1.5 < along && along < run.to-run.width*1.5 &&
          road.width/2+.13 <= lateral && lateral <= road.width/2+run.width-.13;
      }))),key);
      cars++;
    }
  }
  assert.ok(cars>0);
  assert.equal(cars,curbParking.cars);
  const {x,z,tile} = closest;
  assert.ok(tile.buildingIndex.at(x,z).some(shape=>shape.kind==='street' && shape.distance(x,z)<0));
  assert.equal(map.collide(x,z,.1)?.kind,'street');
});

test('Surčin walls and gates leave clearance to the mapped road and footways', () => {
  const map = createCityCollision();
  const {tileSize,step} = map.manifest;
  const tiles = ['-10_1','-9_1'].map(key=>{
    const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
    // The earlier Surčin survey uses its own wall and gate styles.
    return {tile:readTile(raw,key,tileSize,step),surveyed:realmBarriers({barriers:raw.realm.barriers},key)};
  });
  for (const {tile,surveyed} of tiles) {
    const rows = surveyed.filter(([kind])=>kind >= 6);
    assert.deepEqual(new Set(rows.map(([kind])=>kind)),new Set([6,7]));
    for (const row of rows) for (const {kind,point,length} of barrierSegments(row)) {
      const [x,z] = point(length/2,0);
      assert.equal(map.collide(x,z,.1)?.kind,'street');
      assert.ok(tile.buildingIndex.at(x,z).some(shape=>shape.kind==='street' && shape.distance(x,z)<0));
      for (let i=0;i<=Math.ceil(length);i++) {
        const [px,pz] = point(length*i/Math.ceil(length),0);
        for (const {tile:neighbor} of tiles) for (const road of neighbor.roadIndex.at(px,pz)) {
          const t = Math.min(road.length,Math.max(0,(px-road.a[0])*road.dx+(pz-road.a[1])*road.dz));
          const distance = Math.hypot(px-road.a[0]-road.dx*t,pz-road.a[1]-road.dz*t);
          assert.ok(distance >= road.width/2+(road.mode===1 ? .8 : 2.85)+barrierWidths[kind]/2);
        }
      }
    }
  }
});

test('inferred collector gardens share barriers with multiplayer and leave roads and paths clear', () => {
  const map = createCityCollision();
  const {tileSize,step} = map.manifest;
  for (const key of ['-2_5','-1_-4','0_-5','2_5','13_10','12_27']) {
    const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
    const added = raw.realm.collectorFrontages;
    assert.ok(added.barriers.length>10,key);
    const tile = readTile(raw,key,tileSize,step);
    assert.ok(tile.realm.planting.includes(added.planting[0]),key);
    assert.ok(tile.realm.surfaces.includes(added.surfaces[0]),key);
    delete raw.realm.collectorFrontages;
    const baseline = readTile(raw,key,tileSize,step);
    assert.ok(!baseline.realm.barriers.includes(added.barriers[0]),key);

    for (const row of added.barriers) for (const {kind,point,length} of barrierSegments(row)) {
      const [x,z] = point(length/2,0);
      assert.ok(tile.buildingIndex.at(x,z).some(shape=>shape.kind==='street' && shape.distance(x,z)<0),key);
      assert.ok(!baseline.buildingIndex.at(x,z).some(shape=>shape.distance(x,z)<0),key);
      assert.equal(map.collide(x,z,.1)?.kind,'street',key);
      for (let i=0;i<=Math.ceil(length);i++) {
        const [px,pz] = point(length*i/Math.ceil(length),0);
        for (const road of tile.roadIndex.at(px,pz)) {
          const t = Math.min(road.length,Math.max(0,(px-road.a[0])*road.dx+(pz-road.a[1])*road.dz));
          const distance = Math.hypot(px-road.a[0]-road.dx*t,pz-road.a[1]-road.dz*t);
          assert.ok(distance >= road.width/2+(road.mode===1 ? .8 : 2.85)+barrierWidths[kind]/2,key);
        }
      }
    }
  }
});
