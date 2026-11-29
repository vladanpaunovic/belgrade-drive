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

test('paving passes follow the travelled width and keep their material when the way reverses or splits', () => {
  const section = (start,end) => ({a:[start,0],b:[end,0],length:Math.abs(end-start),
    dx:Math.sign(end-start),dz:0,width:12,lanes:3,name:'Pariska'});
  const sample = (road,z) => {
    const packed = [];
    asphaltProfile(road,new Set())([56,0,z],[],[],packed);
    return packed;
  };
  const forward = sample(section(0,100),3);
  const reverse = sample(section(100,0),3);
  assert.deepEqual(forward.slice(0,3),reverse.slice(0,3));
  assert.equal(forward[3]+reverse[3],256);
  assert.equal(forward[2]%16,3);
  assert.deepEqual(sample(section(50,100),3),forward);
  assert.deepEqual(sample({...section(0,100),curbParking:[{}]},3),forward);
  const bay = {...section(0,100),curbLanes:[null,{from:20,to:85,depth:3}]};
  assert.equal(sample(bay,3)[3],192); // Travel lane ends three metres in from the curb.
  assert(sample(bay,6)[3]>192);
});

test('mapped slab roads and twin concrete strips use their own finish and omit asphalt repairs', () => {
  for (const [key,name,kind] of [['-3_-4','Crvenka',2],['-5_-3','Hemingvejeva',3]]) {
    const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
    const tile = readTileGeometry(raw,key,1536,48);
    const road = tile.segments.find(s=>s.name===name && ((s.form>>7)&3)===kind && s.length>45);
    assert.ok(road,name);
    const condition = [], detail = [];
    const middle = [road.a[0]+road.dx*20,0,road.a[1]+road.dz*20];
    asphaltProfile(road,new Set())(middle,condition,detail,[]);
    assert.equal(condition[1],1+kind);
    assert.deepEqual(roadDistressSites(road),[]);
    if (kind===2) {
      const next = [];
      asphaltProfile(road,new Set())([middle[0]+road.dx*4.8,0,middle[2]+road.dz*4.8],[],next,[]);
      assert(Math.abs((next[0]-detail[0])*8-4.8)<1e-7);
    }
  }
});
