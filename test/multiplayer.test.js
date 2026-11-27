import test from 'node:test';
import assert from 'node:assert/strict';
import { createSharedCity } from '../server/multiplayer/city.js';
import { createActivities } from '../server/multiplayer/activities.js';
import { createBulletin } from '../server/multiplayer/bulletin.js';
import { courierPickup, courierHandoff, usceMeet, checkpointRun } from '../src/shared-places.js';

function simulation(capacity=100,map) {
  let now=1_000_000;
  const city=createSharedCity({capacity,clock:()=>now,trafficEnabled:false,map});
  function socket() {
    return {readyState:1,bufferedAmount:0,messages:[],send(value){this.messages.push(JSON.parse(value));},
      close(){this.readyState=3;city.close(this);}};
  }
  function send(ws,message) {
    city.receive(ws,Buffer.from(JSON.stringify(message)));
    return ws.messages.at(-1);
  }
  function setup(name,options={}) {
    const ws=socket();
    const result=send(ws,{t:'hello',name,...options});
    return {ws,result};
  }
  return {city,socket,send,setup,tick(milliseconds=250){now+=milliseconds;city.tick();}};
}

test('moving invitation follows the sender and offline invitation uses the original meeting point', () => {
  const { send,setup,socket,tick }=simulation();
  const {ws:host}=setup('Voja');
  const original={x:host.player.x,z:host.player.z};
  const invite=send(host,{t:'invite'});
  assert.match(invite.key,/^[A-Za-z0-9_-]{32}$/);
  assert.equal(invite.expires,1_000_000+30*60_000);
  assert.equal(send(socket(),{t:'invite-peek',invite:invite.key}).offline,false);

  Object.assign(host.player,courierPickup);
  const moved=setup('Mile',{invite:invite.key,model:'fica'}).result;
  assert.equal(moved.t,'welcome');
  assert.equal(moved.own.owned,0);
  assert.equal(moved.own.model,'fica');
  assert(Math.hypot(moved.own.x-courierPickup.x,moved.own.z-courierPickup.z)<8);
  host.close();
  assert.equal(setup('Ana',{invite:invite.key}).result.offline,true);
  const fallback=setup('Ana',{invite:invite.key,offline:true}).result;
  assert(Math.hypot(fallback.own.x-original.x,fallback.own.z-original.z)<8);
  tick(30*60_000);
  assert.equal(send(socket(),{t:'invite-peek',invite:invite.key}).code,'invite-expired');
});

test('capacity, revoke, and simultaneous passenger attempts preserve ownership', () => {
  const {send,setup,socket,tick}=simulation(3);
  const {ws:a,result:owner}=setup('Voja');
  const {ws:b}=setup('Ana');
  const {ws:c}=setup('Mile');
  assert.equal(setup('Vera').result.code,'full');
  const invite=send(a,{t:'invite'});
  assert.equal(send(a,{t:'invite-revoke'}).t,'invite-revoked');
  assert.equal(send(socket(),{t:'invite-peek',invite:invite.key}).code,'invite-invalid');
  assert(owner.own.owned);
  const body=owner.own;
  Object.assign(a.player,{x:body.x,z:body.z});
  assert.equal(send(a,{t:'seat',car:owner.own.owned}).own.role,'driver');
  const position=a.messages.at(-1).own;
  Object.assign(b.player,{x:position.x+1.3,z:position.z});
  Object.assign(c.player,{x:position.x-1.3,z:position.z});
  assert.equal(send(b,{t:'seat',car:owner.own.owned}).own.role,'passenger');
  assert.equal(send(c,{t:'seat',car:owner.own.owned}).message,'That seat is taken.');
  const session=b.player.secret;
  b.close();
  tick();
  const resumed=send(socket(),{t:'hello',resume:session});
  assert.equal(resumed.own.role,'passenger');
  assert.equal(resumed.own.car,owner.own.owned);
});

test('a driver impact moves the same parked player car for both observers', () => {
  let next=0;
  const map={
    manifest:{locations:[]}, prewarm(){}, roadsAt(){return [];}, collide(){}, canPlace(){return true;},
    spawnNear(x,z,foot) {
      if(foot) return {x:2.2,z:next++*5,heading:0};
      return {x:0,z,heading:0};
    },
  };
  const {setup,send,tick}=simulation(100,map);
  const {ws:a,result:driver}=setup('Voja');
  const {ws:b,result:parked}=setup('Ana');
  assert.equal(send(a,{t:'seat',car:driver.own.owned}).own.role,'driver');
  for(let seq=1;seq<=108;seq++) {
    send(a,{t:'input',input:[seq,1,0,0,0,0]});
    tick(1000/30);
  }
  const state=ws=>ws.messages.filter(message=>message.t==='state').at(-1);
  const stalledCar=state(a).cars.find(row=>row[0]===parked.own.owned);
  assert(stalledCar[2]>5.15);
  assert.deepEqual(state(b).cars.find(row=>row[0]===parked.own.owned),stalledCar);
});

test('many arrivals at a busy meeting point get distinct walkable locations', () => {
  const {setup,send}=simulation();
  const {ws}=setup('Voja',{district:'Ušće'});
  const invite=send(ws,{t:'invite'});
  const waiting=[];
  for (let i=0;i<40;i++) {
    const {result}=setup(`Gost ${i}`,{invite:invite.key,model:'florida'});
    assert.equal(result.t,'welcome');
    assert.equal(result.own.role,'foot');
    assert(waiting.every(p=>Math.hypot(result.own.x-p.x,result.own.z-p.z)>.7));
    waiting.push(result.own);
  }
});

test('courier is role-authoritative, transports the parcel and allows a mutual role swap', () => {
  let now=1_000_000;
  const a={id:1,name:'Vera',role:'driver',car:1,ws:{},inputs:[],seq:0,receivedSeq:0};
  const b={id:2,name:'Mile',role:'passenger',car:1,ws:{},inputs:[],seq:0,receivedSeq:0};
  const car={...courierPickup,id:1,owner:1,driver:1,passenger:2,dynamics:{speed:0}};
  const players=new Map([[1,a],[2,b]]);
  const vehicles=new Map([[1,car]]);
  const notices=[];
  const activity=createActivities({players,vehicles,clock:()=>now, send:(_,msg)=>notices.push(msg.message),fail:(_,reason)=>notices.push(reason)});
  const act=(p,t)=>activity.handle(p,{t});
  act(a,'courier-start');
  assert.equal(activity.status(a).stage,'pickup');
  act(a,'courier-step');
  assert.match(notices.at(-1),/passenger/);
  Object.assign(b,courierPickup,{car:0,role:'foot'});
  car.passenger=0;
  act(b,'courier-step');
  assert.equal(activity.status(b).stage,'delivery');
  Object.assign(b,{car:1,role:'passenger'});
  car.passenger=2;
  act(b,'swap-seats');
  now+=500;
  act(a,'swap-seats');
  assert.equal(a.role,'passenger');
  assert(activity.status(a).runner);
  assert(activity.mayDrive(b,car));
  Object.assign(car,courierHandoff);
  activity.tick();
  Object.assign(a,courierHandoff,{car:0,role:'foot'});
  car.passenger=0;
  act(a,'courier-step');
  assert.equal(activity.status(a).stage,'done');
  assert.equal(activity.status(b).stage,'done');
});

test('checkpoint order authorizes cosmetic and live rain unlocks only from a fresh observation', async () => {
  let now=1_800_000;
  const p={id:1,name:'Vera',role:'driver',car:1,ws:{}};
  const car={...usceMeet,id:1,owner:1,driver:1,passenger:0,dynamics:{speed:0}};
  const mockResponse=()=>Promise.resolve({ok:true,json:()=>Promise.resolve({current:{time:1800,rain:2,showers:1,temperature_2m:8}})});
  const bulletin=createBulletin({clock:()=>now,request:mockResponse});
  const activity=createActivities({players:new Map([[1,p]]),vehicles:new Map([[1,car]]),send(){},fail(){},clock:()=>now,bulletin});
  assert.equal(bulletin.current().status,'offline');
  await bulletin.refresh();
  assert(bulletin.current().wetJob);
  activity.handle(p,{t:'rain-start'});
  assert.equal(activity.extras(p).rain,'pickup');
  activity.handle(p,{t:'convoy'});
  assert.equal(activity.extras(p).run.leg,0);
  now+=10_001;
  Object.assign(car,checkpointRun[2]);
  activity.tick();
  assert.equal(activity.extras(p).run.leg,0);
  for(const gate of checkpointRun) {
    Object.assign(car,gate);
    activity.tick();
  }
  assert(activity.extras(p).reward);
  activity.handle(p,{t:'meet-paint'});
  assert.equal(activity.extras(p).paint,'#607b87');
  now+=20*60_000;
  assert.equal(bulletin.current().status,'stale');
  assert.equal(bulletin.current().wetJob,false);
});
