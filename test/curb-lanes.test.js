import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createCityCollision} from '../server/multiplayer/map.js';
import {createTraffic} from '../server/multiplayer/traffic.js';
import {curbTraversal} from '../server/multiplayer/outer-traffic.js';
import {readTile} from '../src/city-tile-data.js';
import lanes from '../src/curb-lanes.json' with {type:'json'};
import sections from '../src/street-cross-sections.json' with {type:'json'};
import {travelEdges} from '../src/curb-lanes.js';
import {parkedColliders,parkingFrame} from '../src/parked-cars.js';

test('in-carriageway parking fits the curb, has one owner and leaves room traffic clearance', () => {
  const map=createCityCollision();
  const {tileSize,step}=map.manifest;
  const positions=new Set();
  for (const [key,{runs,parking}] of [...Object.entries(lanes), ...Object.entries(sections).filter(([, section]) => section.parking)]) {
    const raw=JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
    const tile=readTile(raw,key,tileSize,step);
    const sections=runs.map(([rid,vertex,side,from,to,depth])=>{
      const [a,b]=raw.roads[rid][4].slice(vertex,vertex+2).map(p=>p.map(v=>v/2));
      const road=map.roadsAt(...a).find(r=>r.curbLanes && r.a.join()===a.join() && r.b.join()===b.join());
      assert.ok(road, key);
      assert.ok(from/4>=10 && to/4<=road.length-10+.01);
      return {road,side,from:from/4,to:to/4,depth:depth/20};
    });
    for (const row of parking) {
      const {x,z}=parkingFrame(row);
      const position=x+','+z;
      assert.ok(!positions.has(position));
      positions.add(position);
      const [{ring,collider}]=parkedColliders([row]);
      assert.ok(ring.every(([px,pz])=>px>=tile.left+.25 && px<=tile.left+tileSize-.25 &&
        pz>=tile.top+.25 && pz<=tile.top+tileSize-.25),key);
      assert.equal(map.collide(x,z,.1)?.kind,'street');
      assert.ok(tile.buildingIndex.at(x,z).some(shape=>shape.kind==='street' && shape.distance(x,z)<0));
      const fit=sections.find(({road,side,from,to,depth})=>ring.every(([px,pz])=>{
        const dx=px-road.x,dz=pz-road.z;
        const along=dx*road.dx+dz*road.dz;
        const lateral=(dz*road.dx-dx*road.dz)*side;
        return along>=from && along<=to && lateral>=road.width/2-depth && lateral<=road.width/2;
      }));
      assert.ok(fit,`${key} ${x} ${z}`);
      const {road}=fit;
      const {dx,dz,length}=road;
      const offset=road.lanes===2 ? Math.min(road.width*.25,2.15) : 0;
      const directions=road.lanes===2 ? [1,-1] : [1];
      for (const sign of directions) {
        const a=sign===1 ? road.a : road.b, b=sign===1 ? road.b : road.a;
        const route=curbTraversal(road,a,dx*sign,dz*sign,length,offset,road.lanes!==2);
        assert.equal(route.first,offset);
        assert.equal(route.last,offset);
        const legs=[[a[0]-dz*sign*offset,a[1]+dx*sign*offset], ...route.points,
          [b[0]-dz*sign*offset,b[1]+dx*sign*offset]];
        for (let i=1;i<legs.length;i++) {
          const [ax,az]=legs[i-1], [bx,bz]=legs[i];
          const samples=Math.ceil(Math.hypot(bx-ax,bz-az)/.5);
          for (let sample=0;sample<=samples;sample++) {
            const t=sample/samples;
            const u=ax+(bx-ax)*t, v=az+(bz-az)*t;
            // Wider than every room-owned passenger-car collision probe.
            assert.ok(collider.distance(u,v)>1.15,`${road.name} ${u},${v}`);
          }
        }
      }
      const [left,right]=travelEdges(road,(fit.from+fit.to)/2);
      assert.ok(right-left+1e-6 >= (road.lanes===2 ? 5.8 : 2.8));
    }
  }
  assert.ok(positions.size>=20);
});

test('room traffic completes the directed Jevrejska path through parked rows', () => {
  const city=createCityCollision();
  const roadsAt=(x,z)=>city.roadsAt(x,z).filter(r=>r.name==='Jevrejska');
  // Limit spawn candidates to this street while retaining its real direction and static colliders.
  const inhabited=(x,z)=>roadsAt(x,z).some(r=>r.layer===0 && Math.abs((x-r.x)*r.dz-(z-r.z)*r.dx)<7);
  const {cars,outer}=createTraffic({...city,roadsAt,inhabited});
  const vehicles=new Map(cars.map(car=>[car.id,car]));
  assert.ok(outer.refresh([{x:-75,z:-960,heading:0,speed:0}],city.collide,vehicles));
  const car=[...vehicles.values()].at(-1);
  const shifted=car.path.legs.filter(({a:[x,z],dx,dz})=>roadsAt(x,z).some(road=>{
    const along=(x-road.x)*road.dx+(z-road.z)*road.dz;
    const lane=(z-road.z)*road.dx-(x-road.x)*road.dz;
    const [left,right]=travelEdges(road,along);
    return road.curbLanes && along>10 && along<road.length-10 &&
      road.dx*dx+road.dz*dz>.95 && Math.abs(lane-(left+right)/2)<.21 && Math.abs(lane)>.8;
  }));
  assert.ok(shifted.length>1);
  for (let tick=0;tick<1_400;tick++) outer.update(city.collide);
  assert.equal(car.along,car.path.length);
});

test('two directions get distinct lanes around the same asymmetric curb', () => {
  const road={x:0,z:0,dx:0,dz:1,width:8.2,curbLanes:[undefined,{from:24,to:44,depth:2.2}]};
  const forward=curbTraversal(road,[0,0],0,1,70,2.05,false);
  const reverse=curbTraversal(road,[0,70],0,-1,70,2.05,false);
  const f=forward.points.find(p=>p[1]===24), r=reverse.points.find(p=>p[1]===24);
  assert.ok(Math.abs(f[0]+.4)<1e-8);
  assert.ok(Math.abs(r[0]-2.6)<1e-8);
  assert.equal(forward.first,2.05);
  assert.equal(reverse.last,2.05);
});
