import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { createSharedCity } from '../server/multiplayer/city.js';
import { createCityCollision, roadDistance } from '../server/multiplayer/map.js';
import { createTraffic } from '../server/multiplayer/traffic.js';

test('outer traffic enters ordinary snapshots on legal lanes and leaves with room interest', () => {
  const map=createCityCollision();
  map.manifest.locations.push(['Surčin test',-13755,2690],['Glavna test',-3600,-2855],
    ['One-way test',714,1725],['Fenek test',-17377,8440]);
  let now=0;
  const city=createSharedCity({map,clock:()=>now});
  const central=city.stats().vehicles;
  const connect=(name,district)=>{
    const ws={readyState:1,bufferedAmount:0,send(data){this.message=JSON.parse(data);}};
    city.receive(ws,Buffer.from(JSON.stringify({t:'hello',name,district,model:'yugo'})));
    assert.equal(ws.message.t,'welcome');
    return ws;
  };
  const advance=()=>{now+=1000/30;city.tick();};
  const ana=connect('Ana','Surčin test'), pera=connect('Pera','Surčin test');
  const mila=connect('Mila','Glavna test'), bojan=connect('Bojan','One-way test');
  const lena=connect('Lena','Fenek test');
  const traffic=ws=>ws.message.cars.filter(row=>row[0]<0);
  const seen=new Set();
  const lanes=new Map([['Vojvođanska',0],['Glavna',0]]);
  let shared=0,oneWay=0;
  const {names,nodes,ways}=JSON.parse(gunzipSync(readFileSync(new URL(
    '../public/data/city/navigation-roads.json.gz',import.meta.url))));
  const directed=[];
  for (const [name,sign,,points] of ways) {
    if (names[name]!=='Svetog Save' || !sign) continue;
    for (let i=1;i<points.length;i++) {
      const [x,z]=nodes[points[i-1]], [xx,zz]=nodes[points[i]];
      const length=Math.hypot(xx-x,zz-z);
      if (length>.1) directed.push({x,z,length,dx:(xx-x)/length,dz:(zz-z)/length,sign});
    }
  }

  for (let step=1;step<=780;step++) {
    advance();
    if (step%2) continue;
    assert.equal(traffic(lena).length,0);
    if (step%20===0) assert(city.stats().vehicles<=central+5+36);
    for (const row of traffic(ana)) {
      const same=traffic(pera).find(other=>other[0]===row[0]);
      if (same) { assert.deepEqual(same,row); shared++; }
    }
    for (const [ws,name] of [[ana,'Vojvođanska'],[mila,'Glavna']]) {
      for (const [id,x,z,h,speed] of traffic(ws)) {
        if (!seen.has(id)) {
          assert(Math.hypot(ws.player.x-x,ws.player.z-z)>130,'traffic enters at the interest boundary');
          seen.add(id);
        }
        if (speed<3) continue;
        const dx=Math.sin(h), dz=Math.cos(h);
        const road=map.roadsAt(x,z).find(road=>road.name===name&&!road.foot&&roadDistance(road,x,z)<3&&
          Math.abs(road.dx*dx+road.dz*dz)>.99&&road.length>25);
        if (!road) continue;
        const direction=Math.sign(road.dx*dx+road.dz*dz);
        const right=((z-road.z)*road.dx-(x-road.x)*road.dz)*direction;
        assert(right>.7 && right<road.width/2,`${name} ${x},${z} uses the right half of the road (${right})`);
        lanes.set(name,lanes.get(name)+1);
      }
    }
    for (const [,x,z,h,speed] of traffic(bojan)) {
      if (speed<3) continue;
      const edge=directed.find(edge=>roadDistance(edge,x,z)<.4 && edge.length>20);
      if (!edge) continue;
      assert(edge.sign*(edge.dx*Math.sin(h)+edge.dz*Math.cos(h))>.97,'one-way cars follow mapped direction');
      oneWay++;
    }
  }
  assert(shared>100);
  assert(seen.size>=4);
  for (const n of lanes.values()) assert(n>50);
  assert(oneWay>25);
  assert(traffic(ana).length);
  for (const ws of [ana,pera,mila,bojan]) Object.assign(ws.player,{x:lena.player.x,z:lena.player.z});
  for (let step=0;step<12;step++) advance();
  assert.equal(traffic(ana).length,0);
  assert.equal(city.stats().vehicles,central+5);
});

test('an outer car brakes for an obstruction in its lane and resumes after it clears', () => {
  const map=createCityCollision();
  const {cars,outer}=createTraffic(map);
  const vehicles=new Map(cars.map(car=>[car.id,car]));
  const anchor={x:-13755.8,z:2686.2,heading:0,speed:0};
  const staticBlocked=(x,z,r)=>map.collide(x,z,r);
  assert(outer.refresh([anchor],staticBlocked,vehicles));
  const car=[...vehicles.values()].at(-1);
  const leg=car.path.legs[0];
  const [x,z]=[car.x+leg.dx*20,car.z+leg.dz*20];
  const carBlocked=(px,pz,r)=>Math.hypot(px-x,pz-z)<r+1 || staticBlocked(px,pz,r);
  for (let i=0;i<210;i++) outer.update(carBlocked);
  assert(car.along>9 && car.along<17);
  assert.equal(car.dynamics.speed,0);
  for (let i=0;i<100;i++) outer.update(staticBlocked);
  assert(car.along>21);
});

test('a published closure stops outer traffic before the closed segment and reopening releases it', () => {
  const map = createCityCollision();
  const fleet = createTraffic(map);
  const vehicles = new Map(fleet.cars.map(car => [car.id, car]));
  const anchor = {x:-13755.8, z:2686.2, heading:0, speed:0};
  const blocked = (x,z,r) => map.collide(x,z,r);
  assert(fleet.outer.refresh([anchor],blocked,vehicles));
  const car = [...vehicles.values()].at(-1);
  const leg = car.path.legs.find(leg => leg.start > 10 && leg.end < car.path.length && leg.end-leg.start > 3);
  assert.ok(leg);
  fleet.setRoadworks([{street:car.path.streetKey, path:[leg.a,leg.b]}]);
  for (let i=0; i<1800; i++) fleet.outer.update(blocked);
  assert.ok(car.along > 0 && car.along + car.spec.length / 2 < leg.start);
  assert.equal(car.dynamics.speed,0);
  fleet.setRoadworks([]);
  for (let i=0; i<180; i++) fleet.outer.update(blocked);
  assert.ok(car.along > leg.start);
});
