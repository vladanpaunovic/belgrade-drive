import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { createCityCollision } from '../server/multiplayer/map.js';
import { readTile } from '../src/city-tile-data.js';
import { palaceGround, palaceSite, palaceWorldPoint } from '../src/palace-serbia-site.js';
import { palaceSerbia } from '../src/palace-serbia.js';
import { signedDistance } from '../src/world-collision.js';

const city = createCityCollision();
const {tileSize,step} = city.manifest;
const raw = JSON.parse(readFileSync(new URL('../public/data/city/-2_-1.json',import.meta.url)));
const tile = readTile(raw,'-2_-1',tileSize,step);
const footprints = palaceGround(tile.left,tile.top,tileSize);

test('Palace has solid H-shaped wings and open courts in both collision indexes', () => {
  for (const [x,z,blocked] of [
    [-94,-112,true], [121,-112,true], [-90,-65,true], [118,-65,true],
    [16,-29,true], [16,23,true], [-137,37,true], [162,37,true],
    [-53,-10,false], [85,-10,false], [16,75,false],
  ]) {
    const point = palaceWorldPoint(x,z);
    assert.equal(tile.buildingIndex.at(...point).some(shape=>shape.distance(...point)<.45),blocked,`${x},${z}`);
    assert.equal(Boolean(city.collide(...point,.45)),blocked,`${x},${z}`);
  }
  assert.equal(palaceGround(tile.left+tileSize,tile.top,tileSize).length,0);
});

test('Palace ground solids clear mapped road and footway widths', () => {
  const [cx,cz] = palaceSite.point;
  const span = 250;
  let nearestEdge = Infinity;
  for (const {a,b,mode,width,length} of tile.segments) {
    if (mode > 1 || Math.min(a[0],b[0]) > cx+span || Math.max(a[0],b[0]) < cx-span ||
      Math.min(a[1],b[1]) > cz+span || Math.max(a[1],b[1]) < cz-span) continue;
    const intervals = Math.ceil(length);
    for (let i=0;i<=intervals;i++) {
      const t = i/intervals;
      const x = THREE.MathUtils.lerp(a[0],b[0],t), z = THREE.MathUtils.lerp(a[1],b[1],t);
      for (const {ring} of footprints) {
        nearestEdge = Math.min(nearestEdge,signedDistance(x,z,ring)-width/2);
      }
    }
  }
  // One-metre probes can overestimate the true gap by at most half a metre.
  assert.ok(nearestEdge > 1.6 && nearestEdge < 3,`nearest road edge: ${nearestEdge} m`);
});

test('Ceremonial projection has headroom over the existing approach', () => {
  const model = palaceSerbia();
  const [x,z] = palaceSite.point;
  const datum = tile.height(x,z);
  model.position.set(x,datum,z);
  model.rotation.y = palaceSite.yaw;
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  assert.ok(Math.abs(bounds.max.y-datum-21.4)<.01);
  assert.ok(model.children.length <= 14);

  for (const position of [[-23,39],[0,38.5],[16,37.5],[39,37.5],[58,37]]) {
    const [x,z] = palaceWorldPoint(...position);
    const ground = tile.height(x,z);
    const ray = new THREE.Raycaster(new THREE.Vector3(x,ground+.168,z),new THREE.Vector3(0,1,0));
    const [underside] = ray.intersectObject(model,true);
    assert.ok(underside?.distance > 4,`${position}: ${underside?.distance} m of clearance`);
    assert.equal(city.collide(x,z,.83),undefined);
  }
  assert.ok(Math.abs(datum - tile.height(...palaceWorldPoint(16,38))) < 1.5);
  assert.ok(Math.abs(city.gradeAt(...palaceWorldPoint(16,38),palaceSite.yaw)) < .06);
});
