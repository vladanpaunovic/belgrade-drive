import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readTileGeometry } from '../src/city-tile-data.js';
import { inferredSidewalks } from '../src/road-sidewalks.js';

const size = 1536, step = 48;
const pack = points => points.map(p=>p.map(v=>v*2));
const road = (xs,form=0) => [7.4,0,'Test street',0,pack(xs.map(x=>[x,100])),[],null,form];
const frontage = (from,to) => [5,0,pack([[from,107],[to,107],[to,109],[from,109]])];
const path = (a,b) => [1.8,1,'',0,pack([a,b]),[]];
const buildings = [[110,126],[140,170],[235,260]].map(([a,b])=>frontage(a,b));
function fixture(roads, features=buildings, key='0_0') {
  const height = Buffer.alloc(2*(size/step+1)**2).toString('base64');
  return readTileGeometry({height,roads,buildings:features,water:[],parks:[],trees:[]},key,size,step);
}
function covers(tile, side, x) {
  const {walks:profiles} = inferredSidewalks(tile,size);
  return tile.segments.some(segment=>{
    const t = (x-segment.a[0])/(segment.b[0]-segment.a[0]);
    const index = side*segment.dx < 0 ? 0 : 1;
    return profiles.get(segment)?.[index].some(([from,to])=>t>=from && t<=to);
  });
}

test('sidewalk inference bridges gaps in metres across subdivision and reversed ways', () => {
  const whole = fixture([road([100,280])]);
  const split = fixture([road([100,114,126,129]),road([180,157,141,137,130,129]),road([180,227,246,280])]);
  for (let x=100.5;x<280;x++) {
    assert.equal(covers(split,1,x),covers(whole,1,x),`world x=${x}`);
    assert.equal(covers(split,-1,x),false);
  }
  assert(covers(split,1,133));
  assert(!covers(split,1,196));
  assert(covers(split,1,250));
});

test('mapped sidewalk tags and separate parallel footways bound inference', () => {
  const tagged = fixture([road([100,130]),road([130,135],2<<2),road([135,160],1<<2),road([160,280])]);
  assert(!covers(tagged,1,132));
  assert(!covers(tagged,1,150));
  const separated = fixture([road([100,280]),path([128,107],[144,107])]);
  assert(!covers(separated,1,135));
  const crossing = fixture([road([100,280]),path([135,92],[135,110])]);
  assert(covers(crossing,1,135));
});

test('only nearby frontage carries inference to a tile edge', () => {
  const west = fixture([road([1490,1536])],[frontage(1498,1528)]);
  const east = fixture([road([1536,1582])],[frontage(1544,1574)],'1_0');
  const rural = fixture([road([1536,1582])],[],'1_0');
  assert(covers(west,1,1536));
  assert(covers(east,1,1536));
  assert(!covers(rural,1,1536));
});

test('Ivana Milutinovića keeps one connected sidewalk around the Borča bend', () => {
  const raw = JSON.parse(readFileSync(new URL('../public/data/city/-1_-4.json',import.meta.url)));
  const tile = readTileGeometry(raw,'-1_-4',size,step);
  const {walks:profiles,joins} = inferredSidewalks(tile,size);
  const bend = tile.segments.filter(({name,a,b})=>name==='Ivana Milutinovića' && a[1]>=-6047 && b[1]<=-5989);
  assert.equal(bend.length,8);
  for (const road of bend) {
    const [left,right] = profiles.get(road);
    assert.deepEqual(left,[]);
    assert.equal(right.length,1);
    assert(right[0][0] < 1e-8 && right[0][1] > 1-1e-8);
  }
  assert(bend.slice(0,-1).every(road=>joins.has(road)));
});
