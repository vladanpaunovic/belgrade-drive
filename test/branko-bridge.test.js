import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { Ray, Vector3 } from 'three';
import { createSharedCity } from '../server/multiplayer/city.js';
import { createCityCollision } from '../server/multiplayer/map.js';
import { angleDelta } from '../src/driving.js';
import { approachPavingLift, brankoPiers, bridgeAt } from '../src/branko-bridge.js';
import { addBrankoDeck } from '../src/branko-bridge-mesh.js';
import { readTile } from '../src/city-tile-data.js';
import { cityHeight, elevationGrid, vehicleBridge } from '../src/elevation.js';
import { makeDriveState, simulateDrive, simulateWalk } from '../src/multiplayer-motion.js';
import { createRouteFinder } from '../src/navigation-route.js';
import { vehicleSpecs } from '../src/vehicles.js';

const read = file => readFileSync(new URL('../public/data/'+file,import.meta.url));
const key = '-1_0';
const tile = readTile(JSON.parse(read('city/'+key+'.json')),key,1536,48);
const map = createCityCollision();
const centerHeight = elevationGrid(JSON.parse(read('elevation.json')));
const ground = (x,z)=>cityHeight(centerHeight,tile.height,map.center.bounds,x,z);

test('the navigation graph drives over both Branko carriageways and connects to both banks', () => {
  const route = createRouteFinder(JSON.parse(gunzipSync(read('city/navigation-roads.json.gz'))));
  const trips = [[[-1282,333],[-473,277]], [[-474,266],[-1280,322]]];
  for (const [[startX,startZ],[endX,endZ]] of trips) {
    const {path,streets} = route({x:startX,z:startZ},{x:endX,z:endZ});
    assert(streets.includes('Brankova') && streets.includes('Bulevar Mihajla Pupina'));
    const [[x,z],next] = path;
    const body = {x,z,heading:Math.atan2(next[0]-x,next[1]-z)};
    const drive = makeDriveState();
    let waypoint = 1, deckSteps = 0;
    for (let tick=0; tick<2000 && waypoint<path.length; tick++) {
      const [px,pz] = path[waypoint];
      if (Math.hypot(px-body.x,pz-body.z)<5) { waypoint++; continue; }
      const heading = Math.atan2(px-body.x,pz-body.z);
      const steering = Math.max(-1,Math.min(1,2*angleDelta(heading,body.heading)));
      body.deck = map.bridgeLevel(body.x,body.z,body.heading,body.deck);
      const groundY = ground(body.x,body.z);
      const y = map.vehicleHeight(body.x,body.z,body.heading,undefined,body.deck);
      const predicted = vehicleBridge(tile.roadIndex.at(body.x,body.z),body.x,body.z,body.heading,undefined,groundY,body.deck);
      assert(Math.abs((predicted?.y ?? groundY)-y)<1e-6);
      if (body.previous) {
        const [x,z,height] = body.previous;
        assert(Math.abs(y-height) < .13*Math.hypot(body.x-x,body.z-z)+1e-5);
      }
      body.previous = [body.x,body.z,y];
      const grade = map.gradeAt(body.x,body.z,body.heading,body.deck);
      if (body.deck) {
        deckSteps++;
        assert(Math.abs(grade)<.12);
      }
      const result = simulateDrive(body,drive,[tick,drive.speed<18?1:0,steering,0,0,0],
        (x,z,r)=>map.collide(x,z,r,body.deck),vehicleSpecs('yugo').drive,grade);
      assert.equal(result.impacts.length,0);
    }
    assert.equal(waypoint,path.length);
    assert(deckSteps>1000);
    assert.equal(body.deck,undefined);
  }
});

test('the shipped bridge mesh meets the paving at both banks and its girders bear on the shore piers', () => {
  const collect = () => ({faces:[],quad(...args) { this.faces.push(args.slice(0,4)); }});
  const tiedEnds = [], supported = [];
  const river = tile.water.find(body=>body.collider.distance(-793,291)<0);
  assert(river);
  for (const road of tile.segments.filter(r=>r.branko?.endsWith('bound'))) {
    const asphalt = collect(), paths = collect(), details = collect();
    addBrankoDeck(road,asphalt,paths,details,null,null,ground,tile.water);
    for (const [x] of [road.a,road.b]) {
      if (x > -1183 && x < -531) continue;
      const edge = asphalt.faces.flat().filter(p=>Math.abs(p[0]-x)<.35);
      assert(edge.length>=2);
      for (const [px,y,pz] of edge) assert(Math.abs(y-ground(px,pz)-approachPavingLift)<1e-6);
      tiedEnds.push(x);
    }
    for (const x of brankoPiers) {
      if ((x-road.a[0])*(x-road.b[0])>=0) continue;
      const z = road.a[1]+(x-road.a[0])*road.dz/road.dx;
      const faces = paths.faces.filter(face=>face.every(([px,,pz])=>Math.abs(px-x)<4 && Math.abs(pz-z)<3));
      assert.equal(faces.length,4);
      for (const face of faces) for (const [px,y,pz] of face.slice(0,2)) {
        assert(y < Math.min(ground(px,pz),river.level));
      }
      const cap = details.faces.find(face=>face[0].every((v,i)=>v===faces[0][3][i]) && face[2][1]>face[0][1]);
      assert(cap);
      const ray = new Ray(new Vector3(x,0,z),new Vector3(0,-1,0));
      const hit = new Vector3();
      assert(details.faces.some(face=>[[0,1,2],[0,2,3]].some(indices=>{
        const tri = indices.map(i=>new Vector3(...face[i]));
        return ray.intersectTriangle(...tri,false,hit) && hit.y<=cap[2][1] && hit.y>cap[2][1]-.3;
      })));
      supported.push(x);
    }
  }
  assert.deepEqual(tiedEnds.sort((a,b)=>a-b),[-1184.5,-1183.5,-530.5,-530]);
  assert.deepEqual(supported.sort((a,b)=>a-b),[brankoPiers[0],brankoPiers[0],brankoPiers[1],brankoPiers[1]]);
  const lift = tile.segments.find(r=>r.branko==='stairs');
  const landing = collect();
  addBrankoDeck(lift,collect(),landing,collect(),null,null,ground,tile.water);
  const [a,b,,d] = landing.faces[0];
  assert(Math.abs(Math.hypot(d[0]-a[0],d[2]-a[2])-lift.width)<1e-6);
  assert(Math.abs((d[0]-a[0])*(b[0]-a[0])+(d[2]-a[2])*(b[2]-a[2]))<1e-6);
});

test('the bridge walkways and lower quay keep their surfaces through walking and vehicle placement', () => {
  for (const [start,end,deck] of [
    [[-945,289.8],[-702,272.6],true],
    [[-940,316],[-720,300.1],true],
    [[-646.5,251],[-646.5,303],false],
  ]) {
    const span = Math.hypot(end[0]-start[0],end[1]-start[1]);
    const dx = (end[0]-start[0])/span, dz = (end[1]-start[1])/span;
    const walker = {x:start[0],z:start[1],heading:Math.atan2(dx,dz),speed:0,vx:0,vz:0,deck};
    for (let tick=0; tick<Math.ceil(span*30/5.6)+7; tick++) {
      simulateWalk(walker,[tick,0,0,1,dx,dz],(x,z,r)=>map.collide(x,z,r,walker.deck,true));
      walker.deck = map.bridgeLevel(walker.x,walker.z,walker.heading,walker.deck,true);
      if (deck) assert.equal(walker.deck,true);
      else assert.notEqual(walker.deck,true);
    }
    assert(Math.hypot(walker.x-end[0],walker.z-end[1])<2);
  }
  for (let z=254; z<=303; z++) {
    assert.notEqual(map.bridgeLevel(-646.5,z,0,false),true);
    assert.equal(map.collide(-646.5,z,.82,false),undefined);
  }
  const [x,z] = [-614,277];
  const hit = bridgeAt(tile.roadIndex.at(x,z),x,z,false);
  assert(hit.y > -38);
  assert.equal(map.bridgeLevel(x,z,0,false),false);
  for (const deck of [true,false]) {
    const car = map.spawnNear(x,z,false,()=>false,20,deck);
    assert(car);
    assert.equal(car.deck === true,deck);
    assert(map.canPlace(car,false,()=>false));
  }
  assert.equal(map.collide(-850,296.3,.8,true)?.kind,'street');
});

test('the room preserves the bridge level when recalling, boarding, exiting or reconnecting', () => {
  let now = 1000;
  const city = createSharedCity({map,trafficEnabled:false,clock:()=>now});
  const socket = () => ({readyState:1,bufferedAmount:0,messages:[],
    send(raw) { this.messages.push(JSON.parse(raw)); }});
  const send = (ws,message) => {
    now += 200;
    city.receive(ws,Buffer.from(JSON.stringify(message)));
    return ws.messages.at(-1);
  };
  for (const deck of [true,false]) {
    const ws = socket();
    const welcome = send(ws,{t:'hello',name:deck?'Above':'Below'});
    const spawn = map.spawnNear(-614,277,true,()=>false,20,deck);
    assert.equal(spawn?.deck,deck);
    Object.assign(ws.player,spawn);
    assert.equal(send(ws,{t:'car',model:'fica'}).t,'notice');
    city.tick();
    city.tick();
    const row = ws.messages.at(-1).cars.find(car=>car[8]===welcome.id);
    assert(Number.isFinite(row[11]));
    assert.equal(row[13],deck);
    const [car,x,z,heading] = row;
    Object.assign(ws.player,{x,z,deck:!deck});
    assert.equal(send(ws,{t:'seat',car}).t,'error');
    Object.assign(ws.player,{x:x+Math.cos(heading)*1.2,z:z-Math.sin(heading)*1.2,deck});
    const inside = send(ws,{t:'seat',car}).own;
    assert.equal(inside.role,'driver');
    assert.equal(inside.deck,deck);
    const outside = send(ws,{t:'seat'}).own;
    assert.equal(outside.role,'foot');
    assert.equal(outside.deck,deck);
    city.close(ws);
    assert.equal(send(socket(),{t:'hello',resume:welcome.resume}).own.deck,deck);
  }
});
