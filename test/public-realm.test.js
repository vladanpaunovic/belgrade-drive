import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createCityCollision } from '../server/multiplayer/map.js';
import { readTile } from '../src/city-tile-data.js';
import { barrierSegments } from '../src/realm-barriers.js';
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
});
