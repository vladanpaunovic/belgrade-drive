import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { readTileGeometry } from '../src/city-tile-data.js';
import { roadCorners } from '../src/road-corners.js';
import { clearOfTramTracks, roadDistressSites } from '../src/road-distress.js';
import { asphaltProfile } from '../src/road-surface.js';

test('Borča repair selection stays in its lane and sends the center in road-relative coordinates', () => {
  const key = '-1_-4';
  const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
  const {segments,tramTracks} = readTileGeometry(raw,key,1536,48);
  const {junctions} = roadCorners(segments.filter(road=>road.mode===0 && road.startY===undefined),
    road=>!(road.form&48),([x,z])=>x%1536===0 || z%1536===0);
  const clear = clearOfTramTracks(tramTracks);
  const candidates = segments.filter(road=>road.name==='Petra Drapšina')
    .flatMap(road=>roadDistressSites(road,{junctions,clear}).map(site=>({road,site})));
  const {road,site} = candidates.find(({site})=>Math.hypot(site.x+144.38,site.z+5972.88)<.01);
  assert(Math.abs(site.side)>1.12 && Math.abs(site.side)+1.12<road.width/2);
  for (const tiledRoad of [{...road,curbParking:[{}]},road]) {
    const uv = [], detail = [];
    asphaltProfile(tiledRoad,junctions,{site})([site.x,0,site.z],uv,detail);
    assert.equal(uv.length,2);
    assert.equal(detail.length,4);
    assert(Math.hypot(...detail.slice(0,2))<1e-9);
    assert.equal(detail[3],1+site.seed);
  }
  assert.deepEqual(roadDistressSites({...road,startY:74},{junctions,clear}),[]);
  assert.deepEqual(roadDistressSites({...road,form:64},{junctions,clear}),[]);
  const underRail = clearOfTramTracks([[1,[[site.x*100-400,site.z*100],[site.x*100+400,site.z*100]]]]);
  assert(!underRail(site.x,site.z));
  assert(!roadDistressSites(road,{junctions,clear:underRail}).some(other=>other.meter===site.meter));
});
