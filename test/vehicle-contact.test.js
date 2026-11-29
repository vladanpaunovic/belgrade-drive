import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import GTFS from 'gtfs-realtime-bindings';
import { createSharedCity } from '../server/multiplayer/city.js';
import { createCityCollision } from '../server/multiplayer/map.js';
import { createCityTransit } from '../server/multiplayer/transit.js';
import { createTransitFeed, createTransitMiddleware } from '../server/transit.js';
import { sweepVehicle } from '../server/multiplayer/vehicle-sweep.js';
import { latitude, longitude } from '../src/city-time.js';
import { vehicleBodyCollider, vehicleContact, vehicleSeparation } from '../src/collision-shapes.js';
import { driveVehicle, resetDriving } from '../src/driving.js';
import { vehicleBridge } from '../src/elevation.js';
import { appendMovement, sampleMovement } from '../src/multiplayer-interpolation.js';
import { createScheduledFleet } from '../src/transit-schedule.js';
import { CAF_URBOS, TATRA_KT4, transitDimensions } from '../src/transit-dimensions.js';
import { vehicleSpecs } from '../src/vehicles.js';

const yugo = vehicleSpecs('yugo');
const hitBox = ({x=0,z=0,heading=0,y=0}={}, spec=yugo) =>
  ({x,z,heading,y,width:spec.width,length:spec.length,height:spec.height});
const boxAt = row => ({
  ...hitBox({x:row[1],z:row[2],heading:row[3],y:row[8]},transitDimensions(row[5],row[10])),
  bend:row[11],
});

function roomConnections(city) {
  const send = (socket,message) => city.receive(socket,Buffer.from(JSON.stringify(message)));
  const join = (name, district) => {
    const socket = { readyState:1,bufferedAmount:0,send(data) {
      const message = JSON.parse(data);
      if (message.t==='state') this.frame = message;
      if (message.t==='position' || message.t==='welcome') this.own = message.own;
    } };
    send(socket,{t:'hello',name,district});
    return socket;
  };
  return { send, join };
}

function room({ car = hitBox(), transitMode = 'live', elevated = () => 0, secondCar = hitBox({x:7}), passengerNearby = false, trafficEnabled = false } = {}) {
  let now = Date.UTC(2026,10,29,9), vehicles = [];
  const feed = { snapshot: () => ({ state:transitMode, vehicles }) };
  const timetable = { start:'20260101',end:'20261231',exceptions:[],services:{
    daily:{start:'20260101',end:'20261231',days:[1,1,1,1,1,1,1]},
  } };
  const fleet = createScheduledFleet({
    shapes:[[[-1,1,-12,40],[[0,-12],[0,40]]]],
    routes:[[0,'26',3,'Dorćol',[0,52]]],
    patterns:[[0,'daily',[0,8],[36000]]],
  });
  const transit = createCityTransit(feed,()=>({ timetable,fleet }));
  let spawnIndex = 0, parking;
  const map = {
    manifest:{locations:[]},prewarm(){},roadsAt(){return [];},canPlace(){return true;},collide(){},
    vehicleHeight:elevated,
    center:{roads:[{points:[[0,0],[0,100],[0,200]],surface:'asphalt',width:9,
      name:'Fixture street',oneWay:true,noParking:true}]},
    spawnNear(x,z,foot) {
      if (foot) {
        parking = spawnIndex++ ? secondCar : car;
        const foot = passengerNearby ? car : parking;
        return {x:foot.x+1.1,z:foot.z,heading:0};
      }
      return {x:parking.x,z:parking.z,heading:parking.heading};
    },
  };
  const city = createSharedCity({ map,transit,trafficEnabled,clock:()=>now });
  const { send, join } = roomConnections(city);
  function report(x,z,bearing=180,speed=12) {
    vehicles = [{ id:'fixture',line:'26',destination:'Dorćol',type:3,
      lat:latitude-z/111130,lon:longitude+x/78830,bearing,speed,timestamp:now }];
  }
  function step(count=1,input,driver) {
    for (let i=0; i<count; i++) {
      now+=1000/30;
      if (input) send(driver,{t:'input',input:[(driver.seq=(driver.seq??0)+1),...input]});
      city.tick();
    }
  }
  return { join,send,step,report,jump:ms=>{now+=ms;},city };
}

test('two room connections see the same scheduled bus hit, hold, and resume after an idle occupied car moves', () => {
  const { join,send,step,jump } = room({transitMode:'unconfigured',passengerNearby:true});
  const driver=join('Ana'), passenger=join('Bojan');
  const id=driver.own.owned;
  send(driver,{t:'seat',car:id});
  send(passenger,{t:'seat',car:id});
  assert.equal(driver.own.role,'driver');
  assert.equal(passenger.own.role,'passenger');
  let impact=0;
  for (let i=0;i<180;i+=2) {
    step(2);
    const [bus]=driver.frame.transit.vehicles;
    assert.equal(driver.frame.transit.mode,'scheduled');
    assert.deepEqual(driver.frame.transit,passenger.frame.transit);
    assert.deepEqual(driver.frame.cars.find(row=>row[0]===id),passenger.frame.cars.find(row=>row[0]===id));
    assert.equal(passenger.frame.own.role,'passenger');
    const {x,z,h,y,drive}=driver.frame.own;
    assert(vehicleSeparation(hitBox({x,z,heading:h,y}),boxAt(bus)).gap>=-.002);
    impact=Math.max(impact,drive[17]);
  }
  assert(impact>.015);
  const [held] = driver.frame.transit.vehicles;
  assert(held[2]<-7);
  assert.equal(held[6],'26');
  assert.equal(held[7],'Dorćol');
  assert.equal(held[4],0);
  // A large frame gap must not catch the delayed trip up through the car.
  jump(6000);
  step(4);
  assert.deepEqual(driver.frame.transit.vehicles[0],held);
  step(120,[1,0,0,0,0],driver);
  assert(driver.frame.own.z>5);
  assert(driver.frame.transit.vehicles[0][2]>held[2]+4);
});

test('head-on contact in a normal room driver step blocks the car and produces suspension and camera recoil', () => {
  const { join,send,step,report }=room({car:hitBox({ z:0 })});
  const driver=join('Ana');
  send(driver,{t:'seat',car:driver.own.owned});
  report(0,18,0,0);
  let peak=0;
  for (let i=0;i<210;i+=2) {
    step(2,[1,0,0,0,0],driver);
    const [bus]=driver.frame.transit.vehicles;
    const {x,z,h,y,drive}=driver.frame.own;
    const gap=vehicleSeparation(hitBox({x,z,heading:h,y}),boxAt(bus)).gap;
    assert(gap>=-.002);
    peak=Math.max(peak,drive[17]);
  }
  assert(peak>.10);
  assert(driver.frame.own.z>9 && driver.frame.own.z<10.3);
  assert(Math.abs(driver.frame.own.drive[0])<.15);
});

test('a KT4 section sweeps into contact and is predicted from the same bend sent to clients', () => {
  const from = { ...hitBox({}, transitDimensions(0, TATRA_KT4)), bend: -.22 };
  const to = { ...from, bend: .22 };
  const car = hitBox({x:1.6,z:8.2});
  const collider = vehicleBodyCollider('vehicle', car);
  assert.ok(vehicleSeparation(from, car).gap > 0);
  assert.ok(vehicleSeparation(to, car).gap < 0);
  const result = sweepVehicle(from, to, pose=>vehicleContact({...from,...pose},[collider],()=>0));
  assert.ok(result.contact);
  assert.ok(result.fraction > 0 && result.fraction < 1);
  assert.ok(vehicleSeparation({...from,...result.pose}, car).gap >= 0);

  const entity = { heightField:8, epochField:9, bendField:11 };
  const row = bend=>['tram',0,0,0,0,0,'2L','Kalemegdan',0,1,TATRA_KT4,bend];
  appendMovement(entity, 10, row(from.bend));
  appendMovement(entity, 12, row(to.bend));
  assert.equal(sampleMovement(entity, 11, 0)[5], 0);
  const predicted = vehicleBodyCollider('transit', boxAt(row(to.bend)));
  assert.equal(predicted.body.length, from.length);
  assert.ok(vehicleContact(car, [predicted], ()=>0));
  assert.ok(predicted.distance(1.6, 8.2) < 0);
  assert.ok(predicted.distance(-.9, 8.2) > 0);
});

test('the bundled Vukov spomenik trips share the same CAF model and moving KT4 bend with both players', () => {
  let now = Date.parse('2026-11-29T09:44:18Z');
  const district = 'Vukov spomenik';
  const base = createCityCollision();
  const map = { ...base, manifest: { ...base.manifest, locations: [[district, 1490, 1425]] } };
  const transit = createCityTransit({ snapshot: () => ({ state: 'unconfigured' }) });
  const city = createSharedCity({ map, transit, trafficEnabled: false, clock: () => now });
  const { join } = roomConnections(city);
  const ana = join('Ana', district), bojan = join('Bojan', district);
  let bend = 0;
  for (let tick = 1; tick <= 16 * 30; tick++) {
    now += 1000 / 30;
    city.tick();
    if (tick % 2) continue;
    const tram = ana.frame.transit.vehicles.find(row => row[5] === 0 && row[6] === '8' && row[10] === TATRA_KT4);
    if (!tram) continue;
    assert.deepEqual(bojan.frame.transit.vehicles.find(row => row[0] === tram[0]), tram);
    bend = Math.max(bend, tram[4] > 0 ? Math.abs(tram[11]) : 0);
  }
  const caf = ana.frame.transit.vehicles.find(row => row[5] === 0 && row[6] === '6' && row[10] === CAF_URBOS);
  assert.ok(caf);
  assert.deepEqual(bojan.frame.transit.vehicles.find(row => row[0] === caf[0]), caf);
  assert.ok(bend > .1);
});

test('live corrections jump only to a clear destination and reset both playback histories', () => {
  const { join,step,report,jump }=room();
  const first=join('Ana'), second=join('Bojan');
  report(0,-12);
  step(2);
  const initial=first.frame.transit.vehicles[0];
  jump(15000);
  report(0,80,180);
  step(50);
  assert(first.frame.transit.vehicles[0][2]<-6,'continuous fixes sweep toward the idle car');
  assert.equal(first.frame.transit.vehicles[0][4],0);
  const held=first.frame.transit.vehicles[0];
  assert.equal(held[9],initial[9]);
  jump(250);
  report(0,0);
  step(8);
  assert.equal(first.frame.transit.vehicles[0][9],held[9],'a correction cannot spawn inside the car');
  const tracks=Array.from({length:2},()=>({heightField:8,epochField:9}));
  for (const track of tracks) appendMovement(track,48,held);
  jump(250);
  report(0,80);
  step(8);
  for (const [i,socket] of [first,second].entries()) {
    const bus=socket.frame.transit.vehicles[0];
    assert(bus[9]>held[9]);
    appendMovement(tracks[i],socket.frame.tick,bus);
    assert.equal(sampleMovement(tracks[i],50,1/60)[1],80);
  }
});

test('a clear gap and separate bridge decks pass while side, rear and corner contacts remain solid during a hitch', () => {
  const bus=hitBox({},transitDimensions(3));
  const collider=vehicleBodyCollider('transit',bus);
  function sweep(start,end) {
    return sweepVehicle(start,end,pose=>vehicleContact({...start,...pose},[collider],()=>start.y));
  }
  assert(sweep(hitBox({z:-20}),hitBox({z:20})).contact);
  assert(sweep(hitBox({z:20}),hitBox({z:-20})).contact);
  assert(sweep(hitBox({x:-20,z:5.85,heading:Math.PI/2}),hitBox({x:20,z:5.85,heading:Math.PI/2})).contact);
  assert.equal(sweep(hitBox({x:2.07,z:-20}),hitBox({x:2.07,z:20})).fraction,1);
  assert.equal(sweep(hitBox({z:-20,y:5}),hitBox({z:20,y:5})).fraction,1);

  const state={};
  resetDriving(state);
  state.speed=20;
  const car=hitBox({z:-12});
  const pose=driveVehicle(state,car,{throttle:0,steering:0,handbrake:false,profile:yugo.drive},()=>undefined,.8,
    (x,z,heading)=>vehicleContact({...car,x,z,heading},[collider],()=>0));
  assert.equal(pose.impacts[0].collider,collider);
  assert(pose.z<=-7.744);
  assert(Math.abs(state.speed)<.01);

  const bridge = {a:[-20,0],dx:1,dz:0,length:40,width:8,startY:5,endY:5};
  assert.equal(vehicleBridge([bridge],0,0,Math.PI/2,5,0).y,5);
  assert.equal(vehicleBridge([bridge],0,0,0,0,0),undefined);
});

test('ordinary car-to-car contact still blocks and transfers an impact through the room', () => {
  const {join,send,step}=room({secondCar:hitBox({z:19})});
  const driver=join('Ana'), other=join('Bojan');
  send(driver,{t:'seat',car:driver.own.owned});
  assert.equal(driver.own.role,'driver');
  let hit = false;
  for (let i=0;i<210;i+=2) {
    step(2,[1,0,0,0,0],driver);
    const {x,z,h,y,drive}=driver.frame.own;
    const replacement=driver.frame.cars.find(row=>row[0]===other.own.owned);
    assert(replacement);
    const [ , rx, rz, rh]=replacement;
    assert(vehicleSeparation(hitBox({x,z,heading:h,y}),hitBox({x:rx,z:rz,heading:rh})).gap>=-.065);
    hit ||= drive[17]>.015;
  }
  assert(hit);
});

test('an ambient lane follower stops against transit and resumes when the lane clears', () => {
  const {join,step,report,jump}=room({car:hitBox({x:17,z:45}),trafficEnabled:true});
  const observer=join('Ana');
  report(-.4,95,0);
  step(2);
  jump(15_000);
  report(-.4,12,0);
  const read = () => {
    const [bus]=observer.frame.transit.vehicles;
    const [car]=observer.frame.cars.filter(row=>row[0]<0);
    const [,x,z,heading,speed,model,,,,,,y]=car;
    return {bus,car:hitBox({x,z,heading,y},vehicleSpecs(model)),speed};
  };
  for (let i=0;i<180;i+=2) {
    step(2);
    const {bus,car}=read();
    assert(vehicleSeparation(car,boxAt(bus)).gap>=-.065);
  }
  const held=read();
  assert.equal(held.speed,0);
  assert.equal(held.bus[4],0);
  assert(held.bus[2]<90);
  jump(15_000);
  report(8,90,0);
  step(100);
  assert(read().speed>3);
  assert(read().car.z>held.car.z+5);
});

test('the published feed preserves the original GPS fix and optional measurements', async t => {
  const {routes}=JSON.parse(gunzipSync(readFileSync(new URL('../server/data/transit-index.json.gz',import.meta.url))));
  const [routeId]=Object.entries(routes).find(([, [,type]])=>type===3);
  const {FeedMessage}=GTFS.transit_realtime;
  const timestamp=Math.floor(Date.now()/1000);
  const position={ latitude:Math.fround(latitude),longitude:Math.fround(longitude),bearing:180 };
  const payload=FeedMessage.encode({
    header:{gtfsRealtimeVersion:'2.0',timestamp},
    entity:[{id:'raw',vehicle:{trip:{routeId},position,timestamp}}],
  }).finish();
  t.mock.method(globalThis,'fetch',async () => new Response(payload));
  const env={TRANSIT_VEHICLE_POSITIONS_URL:'https://fixture.invalid/vehicle-positions'};
  const feed=createTransitFeed(env);
  const middleware=createTransitMiddleware(env,feed);
  let raw;
  const response={writeHead(status){assert.equal(status,200);}, end(body){raw=JSON.parse(body);}};
  await middleware({url:'/api/transit',method:'GET'},response,()=>assert.fail());
  assert.equal(raw.state,'live');
  const [report]=raw.vehicles;
  assert.equal(report.lat,position.latitude);
  assert.equal(report.lon,position.longitude);
  assert.equal(report.timestamp,timestamp*1000);
  assert.equal(report.bearing,180);
  assert.equal(report.speed,null);
  assert.deepEqual(feed.snapshot().vehicles,raw.vehicles);
});

test('the default Yugo route on Vase Čarapića blocks the published EKO2 trip and clears by reversing', () => {
  let now=Date.UTC(2026,10,29,9);
  const feed={snapshot:()=>({state:'unconfigured',vehicles:[]})};
  const transit=createCityTransit(feed);
  const city=createSharedCity({map:createCityCollision(),transit,clock:()=>now});
  const {send,join}=roomConnections(city);
  const driver=join('Ana');
  send(driver,{t:'seat',car:driver.own.owned});
  assert.equal(driver.own.role,'driver');
  const bus=()=>driver.frame.transit.vehicles.find(row=>row[6]==='EKO2' && row[7]==='Beograd na vodi');
  let jolt=0, held;
  for (let tick=0;tick<780;tick++) {
    const moves=tick<48 ? [1,-1,0] : tick>=600 && tick<660 ? [-1,0,0] : [0,0,1];
    send(driver,{t:'input',input:[tick+1,...moves,0,0]});
    now+=1000/30;
    city.tick();
    if (driver.frame) jolt=Math.max(jolt,driver.frame.own.drive[17]);
    if (tick===599) held=bus();
  }
  assert(jolt>.01);
  assert.equal(held[4],0);
  assert(bus()[1]>held[1]+5);
  assert(bus()[4]>2);
});
