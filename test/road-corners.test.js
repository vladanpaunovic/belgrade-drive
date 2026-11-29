import assert from 'node:assert/strict';
import test from 'node:test';
import {drawRoadCorner,roadCorners} from '../src/road-corners.js';
import {curbTrees,roadBed} from '../src/road-bed.js';
import {asphaltProfile} from '../src/road-surface.js';

const segment = (a,b,width=6,layer=0) => {
  const length = Math.hypot(b[0]-a[0],b[1]-a[1]);
  return {a,b,width,layer,length,dx:(b[0]-a[0])/length,dz:(b[1]-a[1])/length};
};
const atSeam = ([x,z]) => x===0 || z===0;
const paved = () => true;
const center = [20,20];
const west = segment([2,20],center);
const north = segment(center,[20,2]);

test('an at-grade bend covers the exposed outside and rounds the inside while leaving the arms intact', () => {
  const {corners} = roadCorners([west,north],paved,atSeam);
  const outside = corners.find(corner=>corner.point===center && corner.outer);
  const inside = corners.find(corner=>corner.point===center && !corner.outer);
  assert(outside.rim.length > 3);
  for (const [x,z] of outside.rim) assert(Math.abs(Math.hypot(x,z)-3) < 1e-9);
  assert.deepEqual(inside.pivot,[-3,-3]);
  assert(inside.rim.every(([x,z])=>x<=-3 && z<=-3));
  for (const corner of [outside,inside]) drawRoadCorner(corner,(x,z)=>[x,z],([x,z],[bx,bz],[cx,cz])=>{
    assert((bz-z)*(cx-x) - (cz-z)*(bx-x) > 0,'road triangles face up');
  });
  assert.deepEqual(west.b,[20,20]);
  assert.deepEqual(north.a,[20,20]);
});

test('junctions keep a clear paint approach and seam/grade breaks do not add a join', () => {
  const east = segment(center,[45,20]);
  const {corners,junctions} = roadCorners([west,east,north],paved,atSeam);
  assert.equal(corners.filter(c=>c.point===center).length,2);
  const uv = asphaltProfile(east,junctions);
  const coordinates = (profile,x) => {
    const result = [];
    profile([x,0,23],result);
    return result;
  };
  assert.deepEqual(coordinates(uv,20),[0,1]);
  assert.deepEqual(coordinates(uv,27),[1,1]);
  assert.deepEqual(coordinates(asphaltProfile({...east,startY:8},junctions),27),[0,0]);
  assert(!roadCorners([west,north],paved,([x,z])=>x===20&&z===20).corners.some(c=>c.point===center));
  assert(roadCorners([west,{...north,layer:1}],paved,atSeam).corners
    .filter(c=>c.point===center).every(c=>c.a===c.b));
  assert(!roadCorners([west,north],road=>road===west,atSeam).corners.some(c=>c.point===center));
});

test('a nearly straight width transition tapers both exterior edges', () => {
  const narrow = segment(center,[40,20],4);
  const {corners} = roadCorners([west,narrow],paved,atSeam);
  const transitions = corners.filter(c=>c.point===center);
  assert.equal(transitions.length,2);
  for (const corner of transitions) {
    assert.equal(corner.rim.length,2);
    assert.equal(Math.abs(corner.pivot[1]),2);
    assert(corner.rim.some(([x,z])=>x>0 && Math.abs(z)===2));
    drawRoadCorner(corner,(x,z)=>[x,z],([x,z],[bx,bz],[cx,cz])=>{
      assert((bz-z)*(cx-x) - (cz-z)*(bx-x) > 0);
    });
  }
});

test('mapped bends carry the centerline through a shared node and keep both curb edges attached', () => {
  const first = segment([10,12],[60,12]), second = segment([60,12],[108,28]);
  const {bends,junctions} = roadCorners([first,second],paved,()=>false);
  const bed = roadBed(first,bends.get(first),junctions);
  const reverse = segment(first.b,first.a);
  const flipped = roadCorners([reverse,second],paved,()=>false);
  const reverseBed = roadBed(reverse,flipped.bends.get(reverse),flipped.junctions);
  for (const side of [-4.8,-3,0,3,4.8]) {
    assert.equal(bed.lateral(0,side),side);
    assert.equal(bed.lateral(50,side),side);
    for (let m=0;m<=50;m++) {
      assert(Math.abs(bed.lateral(m,side)+reverseBed.lateral(50-m,-side)) < 1e-6);
      assert(Math.abs(bed.lateral(m,side)-side) < 1);
    }
  }
  assert(bed.lateral(46,0)<-.05);
  assert(roadBed(second,bends.get(second),junctions).lateral(4,0)<-.05);
  assert.notEqual(bed.lateral(25,3),3);
  assert(Math.abs(bed.lateral(25,4.8)-bed.lateral(25,3)-1.8)<1e-8);
  assert.equal(bed.lateral(3,3),3);
  const tee = roadCorners([first,second,segment(first.b,[60,55])],paved,()=>false);
  assert(!tee.bends.has(first));
});

test('tree clearance and gutter material follow the same curb through a residential block', () => {
  const road = segment([0,0],[95,0]);
  const ends = new Set([road.a,road.b]);
  const trees = curbTrees([road],[[45,3.25],[72,12],[2,-3]]);
  assert.equal(trees.get(road).length,1);
  const bed = roadBed(road,null,ends,5,trees.get(road));
  assert(bed.lateral(45,3)<2.25);
  assert(Math.abs(bed.lateral(45,0))>.4);
  const uv = asphaltProfile(road,ends,{bed});
  for (const side of [-1,1]) {
    const coords = [];
    uv([45,0,bed.lateral(45,side*3)],coords);
    assert(Math.abs(coords[0]-side)<1e-8);
  }
  assert.equal(roadBed(road,null,ends,5,undefined,true).lateral(45,0),0);
  assert.equal(roadBed({...road,curbParking:[{}]},null,ends).lateral(45,0),0);
});
