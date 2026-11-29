import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { createSharedCity } from '../server/multiplayer/city.js';
import { createCityCollision, roadDistance } from '../server/multiplayer/map.js';
import { createCityTransit } from '../server/multiplayer/transit.js';
import { latitude, longitude } from '../src/city-time.js';
import { createScheduledFleet } from '../src/transit-schedule.js';

const start = Date.UTC(2026,10,29,9);

function room(map, transit, now, parking) {
  const city=createSharedCity({map:{...map,spawnNear(x,z,onFoot) {
    return onFoot ? {x:-620,z:325,heading:0} : parking;
  }},transit,trafficEnabled:false,clock:()=>now.value});
  const observer={readyState:1,bufferedAmount:0,send(data) {
    const message=JSON.parse(data);
    if (message.t==='state') this.state=message;
  }};
  city.receive(observer,Buffer.from(JSON.stringify({t:'hello',name:'Ana'})));
  return ticks=>{
    for (let i=0;i<ticks;i++) {
      now.value+=1000/30;
      city.tick();
    }
    return observer.state;
  };
}

test('the room aligns the published EKO1 return to the eastbound deck across the river', () => {
  const raw=JSON.parse(gunzipSync(readFileSync(new URL('../public/data/transit-fleet.json.gz',import.meta.url))));
  const [shape]=raw.routes.find(([,line,,destination])=>line==='EKO1' && destination==='Vukov spomenik');
  const points=raw.shapes[shape][1];
  const from=points.findIndex(([x,z])=>x<-1040 && x>-1055 && z>310);
  const end=points.findIndex(([x],i)=>i>from && x>-520);
  assert(from>=0 && end>from);
  const crossing=points.slice(from,end+1);
  const length=crossing.slice(1).reduce((sum,[x,z],i)=>sum+Math.hypot(x-crossing[i][0],z-crossing[i][1]),0);
  const fleet=createScheduledFleet({shapes:[[[ -1100,-500,250,350 ],crossing]],routes:[[0,'EKO1',3,'Vukov spomenik',[0,length]]],
    patterns:[[0,'daily',[0,90],[36000]]]});
  const timetable={start:'20260101',end:'20261231',exceptions:[],
    services:{daily:{start:'20260101',end:'20261231',days:[1,1,1,1,1,1,1]}}};
  const transit=createCityTransit({snapshot:()=>({state:'unconfigured'})},()=>({timetable,fleet}));
  const map=createCityCollision();
  const step=room(map,transit,{value:start+30_000});
  const [first]=step(2).transit.vehicles;
  const [last]=step(90).transit.vehicles;
  assert(last[1]>first[1]+10);
  for (const [,x,z,heading,,,,,y] of [first,last]) {
    const road=map.roadsAt(x,z).find(road=>road.branko==='eastbound' && roadDistance(road,x,z)<road.width/2-1.4);
    assert(road);
    assert(Math.abs(y-map.vehicleHeight(x,z,heading,undefined,true))<.002);
  }
});

test('a live bus clears a car above it while crossing under Branko on the quay', () => {
  const map=createCityCollision();
  const now={value:start};
  const x=-646.5;
  let fix;
  const transit=createCityTransit({snapshot:()=>({state:'live',vehicles:[fix]})});
  const step=room(map,transit,now,{x,z:278,heading:-Math.PI/2,deck:true});
  function report(z) {
    fix={id:'quay',type:3,line:'fixture',lat:latitude-z/111130,lon:longitude+x/78830,bearing:180,speed:12,timestamp:now.value};
  }
  report(254);
  const [first]=step(2).transit.vehicles;
  now.value+=6000;
  report(302);
  const {cars,transit:{vehicles:[last]}}=step(130);
  const [car]=cars;
  assert.equal(last[9],first[9]);
  assert.equal(car[13],true);
  assert(last[2]>290);
  assert(last[8]<car[11]-10);
});
