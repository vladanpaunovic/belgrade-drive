import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createSharedCity } from '../server/multiplayer/city.js';
import { startCityServer } from '../server/multiplayer/index.js';
import { createActivities } from '../server/multiplayer/activities.js';
import { createBulletin } from '../server/multiplayer/bulletin.js';
import { courierPickup, usceMeet, checkpointRun } from '../src/shared-places.js';
import { remarkCooldownMs, remarkRadius } from '../src/player-remarks.js';
import { blockedRecovery, guardBreakRecovery, heavyPace, hitStagger, knockdownTime, meleeActiveTime, meleeStyle, meleeTarget, punchDuration, punchWindup } from '../src/melee.js';
import { replayPendingInputs, simulateWalk } from '../src/multiplayer-motion.js';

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

test('both default local preview addresses can open the multiplayer socket', async () => {
  const server=startCityServer({env:{PORT:'0'},trafficEnabled:false});
  try {
    const {port}=await server.listening;
    for (const origin of ['http://localhost:4173','http://127.0.0.1:4173']) {
      const socket=new WebSocket(`ws://127.0.0.1:${port}/city-ws`,{origin});
      try {
        await once(socket,'open');
      } finally {
        socket.close();
      }
    }
  } finally {
    await server.stop();
  }
});

test('the city map tracks online players across districts and shared seats without invites', () => {
  const {setup,send,tick} = simulation();
  const {ws:driver,result} = setup('Driver');
  const {ws:rider} = setup('Rider');
  const {ws:observer,result:welcome} = setup('Observer',{district:'Ušće'});
  const entry = (rows,name) => rows.find(row=>row[1]===name);
  const coords = row => row.slice(5);
  assert.equal(welcome.names.filter(row=>row[3] && coords(row).length===2).length,3);
  const seat = send(driver,{t:'seat',car:result.own.owned}).own;
  Object.assign(rider.player,{x:seat.x+2,z:seat.z});
  assert.equal(send(rider,{t:'seat',car:seat.car}).own.role,'passenger');
  const refresh = () => {
    for (let i=0;i<30;i++) tick(1000/30);
    return observer.messages.at(-1);
  };
  const state = refresh();
  assert.equal(state.players.some(row=>row[0]===driver.player.id),false);
  assert.deepEqual(coords(entry(state.names,'Driver')),coords(entry(state.names,'Rider')));
  assert.ok(Math.hypot(coords(entry(state.names,'Driver'))[0]-seat.x,coords(entry(state.names,'Driver'))[1]-seat.z)<.2);
  rider.close();
  const offline = entry(refresh().names,'Rider');
  assert.equal(offline[3],false);
  assert.deepEqual(coords(offline),[]);
});

test('character remarks use the selected character and only reach nearby players', () => {
  const { setup, send, tick } = simulation();
  const { ws: speaker } = setup('Voja', { character: 'caci' });
  const { ws: nearby } = setup('Ana');
  const { ws: distant } = setup('Mile');
  const { x, z, id } = speaker.player;
  Object.assign(nearby.player, { x: x + 2, z });
  Object.assign(distant.player, { x: x + remarkRadius + 1, z });
  const remarks = ws => ws.messages.filter(message => message.t === 'remark');

  send(speaker, { t: 'remark', index: 99 });
  tick();
  assert.equal(remarks(nearby).length, 0);
  send(speaker, { t: 'remark', index: 13, character: 'student', name: 'Spoofed' });
  assert.deepEqual(remarks(nearby), [{ t: 'remark', id, character: 'caci', name: 'Voja', index: 13 }]);
  assert.equal(remarks(distant).length, 0);
  assert.equal(remarks(speaker).length, 0);
  tick();
  send(speaker, { t: 'remark', index: 14 });
  assert.equal(remarks(nearby).length, 1);
  tick(remarkCooldownMs);
  send(speaker, { t: 'remark', index: 14 });
  assert.equal(remarks(nearby).length, 2);
});

const meleeTestMap = collide => ({
  manifest:{locations:[]}, prewarm(){}, roadsAt(){return [];}, canPlace(){return true;}, collide,
  spawnNear(x,z,foot) { return {x:foot?0:x+100,z,heading:0}; },
});

const impacts = ws => ws.messages.filter(({t})=>t==='impact');

test('an ambient return hit glances off a wall and survives snapshots before and after its input ack', () => {
  const wall = { distance: (x, z) => .39 - (x - z) / Math.SQRT2 };
  const collide = (x, z, radius) => wall.distance(x, z) < radius ? wall : undefined;
  const { setup, send, tick } = simulation(2, meleeTestMap(collide));
  const { ws } = setup('Ana');
  const { ws: other } = setup('Bojan');
  Object.assign(ws.player, { x: 0, z: 0 });
  Object.assign(other.player, { x: -4, z: 0 });
  const npcHit = { heading: Math.PI / 2, kind: 'quick' };
  const pending = Array.from({ length: 12 }, (_, i) => ({
    command: [i + 1, 0, 0, 0, 0, 0],
    npcHit: i === 0 ? npcHit : undefined,
  }));
  function predict(body, ack) {
    replayPendingInputs(pending, ack, ({ command, npcHit }) => {
      simulateWalk(body, command, collide, false, undefined, undefined, undefined, npcHit);
    });
    return body;
  }
  const predicted = predict({ x: 0, z: 0, vx: 0, vz: 0, heading: 0 }, 0);
  let mid;
  for (const { command, npcHit } of pending) {
    send(ws, { t: 'input', input: command, npcHit: npcHit && { ...npcHit, force: 500, down: true, target: other.player.id } });
    tick(1000 / 30);
    assert(!collide(ws.player.x, ws.player.z, .34));
    if (command[0] === 2) mid = ws.messages.findLast(({ t }) => t === 'state').own;
  }
  assert.equal(mid.ack, 2);
  const rebased = predict({ ...mid, heading: mid.h, kickX: mid.kick[0], kickZ: mid.kick[1] }, mid.ack);
  assert(Math.hypot(rebased.x - predicted.x, rebased.z - predicted.z) < .001);
  assert(Math.hypot(ws.player.x - predicted.x, ws.player.z - predicted.z) < 1e-8);
  assert(predicted.x > .10 && predicted.z > .075);
  assert.equal(ws.player.npcDamage.hits, 1);
  assert.equal(other.player.x, -4);
  assert.equal(impacts(ws).length, 0);
});

test('ambient recoil needs an idle foot input and uses room-owned heavy and knockdown weights', () => {
  const { setup, send, tick } = simulation(1, meleeTestMap(() => false));
  const { ws } = setup('Ana');
  const contact = (seq, kind, heading, x = 0, time = 1000 / 30) => {
    send(ws, { t: 'input', input: [seq, 0, 0, 0, x, 0], npcHit: { kind, heading } });
    tick(time);
  };
  contact(1, 'down', 0);
  contact(2, 'heavy', '0');
  contact(3, 'heavy', 0, 1);
  assert.equal(ws.player.npcDamage, undefined);
  contact(4, 'heavy', 0);
  const clean = ws.player.kickZ;
  contact(5, 'heavy', 0);
  assert.equal(ws.player.npcDamage.hits, 2);
  contact(6, 'heavy', 0, 0, 1000);
  assert.equal(ws.player.npcDamage.hits, 0);
  assert(Math.abs(ws.player.kickZ - clean * 1.5) < 1e-8);
});

test('a windup can miss, hits push the target, and a knockdown denies movement and punches', () => {
  let wall = false;
  const map = meleeTestMap((x,z,radius) => wall && Math.abs(x-.58)<radius && z===0);
  const { setup, send, tick } = simulation(4, map);
  const { ws:a } = setup('Ana');
  const { ws:b } = setup('Bojan');
  const { ws:observer } = setup('Ceca');
  const { ws:distant } = setup('Dragan');
  Object.assign(a.player,{x:0,z:0});
  Object.assign(b.player,{x:1.2,z:0});
  Object.assign(observer.player,{x:8,z:0});
  Object.assign(distant.player,{x:50,z:0});
  const style=meleeStyle('miki');
  const {windup}=style;
  const swing = heading => send(a,{t:'punch',target:b.player.id,heading});
  const rest = () => tick(punchDuration(style,false));

  assert.equal(swing(Math.PI/2).t,'punch');
  assert.equal(impacts(b).length,0);
  b.player.x=3;
  tick(windup);
  assert.equal(impacts(b).length,0);
  b.player.x=1.2;
  rest();
  wall=true;
  swing(Math.PI/2);
  tick(windup);
  assert.equal(impacts(b).length,0);
  wall=false;
  rest();
  swing(-Math.PI/2);
  tick(windup);
  assert.equal(impacts(b).length,0);
  rest();
  swing(Math.PI/2);
  tick(windup);
  assert.equal(impacts(b).at(-1).target,b.player.id);
  assert.deepEqual(impacts(b).at(-1),impacts(observer).at(-1));
  assert.equal(impacts(distant).length,0);
  send(b,{t:'input',input:[1,0,0,0,0,0],npcHit:{kind:'heavy',heading:Math.PI}});
  tick(1000/30);
  assert(b.player.x>1.2);
  assert.equal(b.player.npcDamage,undefined);
  assert(b.player.kickX>0 && Math.abs(b.player.kickZ)<1e-8);
  const swings = () => observer.messages.filter(({t})=>t==='punch').length;
  const count = swings();
  swing(Math.PI/2);
  assert.equal(swings(),count);

  for (let i=0; i<3; i++) {
    rest();
    Object.assign(b.player,{x:1.2,kickX:0,kickZ:0});
    swing(Math.PI/2);
    tick(windup);
    assert.equal(impacts(b).at(-1).down,i===2);
  }
  b.player.kickX=b.player.kickZ=0;
  send(b,{t:'input',input:[2,1,0,0,1,0]});
  tick();
  assert.equal(b.player.x,1.2);
  assert(send(b,{t:'seat'}).own?.down>0);
  const before = swings();
  send(b,{t:'punch',target:a.player.id,heading:-Math.PI/2});
  assert.equal(swings(),before);
  send(b,{t:'input',input:[3,1,0,0,1,0]});
  tick(knockdownTime);
  assert(b.player.x>1.2);
});

test('a swing commits the attacker and can connect once during its active frames', () => {
  const { setup,send,tick }=simulation(2,meleeTestMap(()=>false));
  const {ws:a}=setup('Ana',{character:'student'});
  const {ws:b}=setup('Bojan');
  const {windup}=meleeStyle('student');
  Object.assign(a.player,{x:0,z:0});
  Object.assign(b.player,{x:1.7,z:0});
  const swing = () => send(a,{t:'punch',target:b.player.id,heading:Math.PI/2});
  swing();
  for (let i=1;i<=9;i++) {
    send(a,{t:'input',input:[i,1,0,1,0,1]});
    tick(1000/30);
    assert.equal(a.player.heading,Math.PI/2);
    assert(a.player.speed<=1);
  }
  tick(windup-300);
  assert.equal(impacts(b).length,0);
  Object.assign(b.player,{x:1.3,z:a.player.z});
  tick(33);
  assert.equal(impacts(b).length,1);
  tick(33);
  assert.equal(impacts(b).length,1);

  tick(1100);
  Object.assign(b.player,{x:3,z:3});
  swing();
  tick(windup);
  assert.equal(a.messages.filter(({t})=>t==='miss').length,0);
  tick(meleeActiveTime);
  assert.equal(a.messages.filter(({t})=>t==='miss').length,1);
  Object.assign(b.player,{x:1.2,z:a.player.z});
  tick(33);
  assert.equal(impacts(b).length,1);
});

test('heavy contact depends on the committed lane and reach, even without a windup target', () => {
  const { windup } = meleeStyle('miki', true);
  for (const { start, x, z = 0, wall = false, hit } of [
    { start:1.7, x:1.2, hit:true },
    { start:1.9, x:1.2, hit:true },
    { start:1.9, x:1.5, hit:false },
    { start:1.9, x:0, z:1.2, hit:false },
    { start:1.9, x:1.2, wall:true, hit:false },
  ]) {
    const blocked = (x,z,radius) => wall && Math.abs(x-.58)<radius;
    const { setup, send, tick } = simulation(2, meleeTestMap(blocked));
    const { ws:a } = setup('Ana');
    const { ws:b } = setup('Bojan');
    Object.assign(a.player,{x:0,z:0});
    Object.assign(b.player,{x:start,z:0});
    const heading = Math.PI/2;
    const hint = meleeTarget(a.player,heading,[{ position:b.player }],blocked);
    send(a,{t:'punch',target:hint && b.player.id,heading,heavy:true,action:1});
    Object.assign(b.player,{x,z});
    tick(windup - 5);
    // A current movement heading cannot redirect the committed strike.
    send(a,{t:'input',input:[1,0,0,0,0,1]});
    tick(106);
    tick(33);
    assert.equal(impacts(a).length,Number(hit),JSON.stringify({ start,x,z,wall }));
    assert.deepEqual(impacts(a),impacts(b));
    assert.equal(a.messages.filter(({t})=>t==='miss').length,Number(!hit));
    if (hit) assert.equal(impacts(a)[0].age,101);
  }
});

test('a departing windup target can be replaced by one guarded contact across a tick gap', () => {
  const { setup, send, tick } = simulation(4, meleeTestMap(() => false));
  const { ws:a } = setup('Ana');
  const { ws:b } = setup('Bojan');
  const { ws:c } = setup('Ceca');
  const { ws:d } = setup('Dragan');
  for (const [ws,x] of [[a,0],[b,1.1],[c,1.42],[d,1.42]]) Object.assign(ws.player,{x,z:0});
  const { windup } = meleeStyle('miki', true);
  send(a,{t:'punch',target:b.player.id,heading:Math.PI/2,heavy:true,action:1});
  b.player.x=2;
  send(c,{t:'input',input:[1,0,0,0,0,0,-Math.PI/2]});
  tick(windup-5);
  c.player.x=d.player.x=1.31;
  send(c,{t:'input',input:[2,0,0,0,0,0]});
  tick(106);
  tick(33);
  const [impact] = impacts(a);
  assert.equal(impacts(a).length,1);
  assert.equal(impact.target,c.player.id);
  assert.equal(impact.guardBroken,true);
  assert(impact.age > 6 && impact.age <= 101);
  assert.equal(c.player.hits,1);
  assert.equal(d.player.hits,undefined);
});

test('an NPC swing broadcast cannot also hit a player', () => {
  const { setup, send, tick } = simulation(2, meleeTestMap(() => false));
  const { ws:a } = setup('Ana');
  const { ws:b } = setup('Bojan');
  Object.assign(a.player,{x:0,z:0});
  Object.assign(b.player,{x:1.2,z:0});
  const style = meleeStyle('miki', true);
  send(a,{t:'punch',heading:Math.PI/2,npcOnly:true,heavy:true,action:1});
  assert.equal(b.messages.at(-1).t,'punch');
  tick(style.windup + meleeActiveTime);
  assert.equal(impacts(b).length,0);
  assert.equal(a.messages.filter(({t})=>t==='miss').length,0);
  assert(a.player.punchAt > a.player.lastActions.get('punch') + style.windup + meleeActiveTime);
});

test('a skipped server strike window uses contact time and the guard sampled before the gap', () => {
  const { setup, send, tick } = simulation(2, meleeTestMap(() => false));
  const {ws:a} = setup('Ana');
  const {ws:b} = setup('Bojan');
  Object.assign(a.player, {x:0, z:0});
  Object.assign(b.player, {x:1.1, z:0});
  const swing = action => send(a, {t:'punch', target:b.player.id, heading:Math.PI/2, action});
  swing(1);
  send(b, {t:'input', input:[1,0,0,0,0,0,-Math.PI/2]});
  tick(meleeStyle('miki').windup - 5);
  send(b, {t:'input', input:[2,0,0,0,0,0]});
  tick(106);
  const [contact] = impacts(b);
  assert.equal(contact.action, 1);
  assert.equal(contact.blocked, true);
  assert.equal(contact.age, 101);
  assert.equal(b.player.hits, undefined);
  tick(1200);
  swing(2);
  tick(meleeStyle('miki').windup - 5);
  tick(600);
  assert.equal(impacts(b).length, 1);
  assert.equal(a.messages.findLast(({t}) => t === 'miss').action, 2);
});

test('a delayed movement command queued before the punch keeps its original pace on the server', () => {
  const { setup, send, tick } = simulation(2, meleeTestMap(() => false));
  const {ws:a} = setup('Ana');
  const {ws:b} = setup('Bojan');
  Object.assign(a.player, {x:0, z:0});
  Object.assign(b.player, {x:1.1, z:0});
  send(a, {t:'input', input:[1,1,0,1,0,1]});
  send(a, {t:'punch', target:b.player.id, heading:Math.PI/2});
  send(a, {t:'input', input:[2,1,0,1,0,1]});
  tick(33);
  assert.equal(a.player.seq, 1);
  assert(a.player.speed > .95);
  assert.notEqual(a.player.heading, Math.PI/2);
  const sprint = a.player.speed;
  tick(33);
  assert.equal(a.player.seq, 2);
  assert(a.player.speed < sprint);
  assert.equal(a.player.heading, Math.PI/2);
});

test('same-tick punches trade and collision stops recoil against a curb', () => {
  const map = meleeTestMap((x,z,radius) => x + radius > 1.57 && x < 6);
  const { setup, send, tick } = simulation(2, map);
  const { ws:a } = setup('Ana');
  const { ws:b } = setup('Bojan');
  Object.assign(a.player,{x:0,z:0});
  Object.assign(b.player,{x:1.2,z:0});
  send(a,{t:'punch',target:b.player.id,heading:Math.PI/2});
  send(b,{t:'punch',target:a.player.id,heading:-Math.PI/2});
  tick(meleeStyle('miki').windup);
  assert.deepEqual(impacts(a).map(event=>event.target),[b.player.id,a.player.id]);
  for (let i=0;i<10;i++) tick(1000/30);
  assert(a.player.x<-.15);
  assert.equal(b.player.x,1.2);
  assert.equal(b.player.kickX,0);
});

test('a front-facing guard stops damage while turning away or releasing it exposes the player', () => {
  const { setup,send,tick }=simulation(2,meleeTestMap(()=>false));
  const {ws:a}=setup('Ana');
  const {ws:b}=setup('Bojan');
  Object.assign(a.player,{x:0,z:0});
  Object.assign(b.player,{x:1.1,z:0});
  const style=meleeStyle('miki');
  const {windup}=style;
  let seq=0;
  function swing(guard) {
    send(a,{t:'punch',target:b.player.id,heading:Math.PI/2});
    tick(90);
    send(b,{t:'input',input:[++seq,0,0,0,0,0,...guard]});
    tick(windup-90);
    const event=impacts(b).at(-1);
    tick(punchDuration(style,false));
    Object.assign(b.player,{x:1.1,kickX:0,kickZ:0});
    return event;
  }
  const blocked=swing([-Math.PI/2]);
  assert.equal(blocked.blocked,true);
  assert.equal(b.player.hits,undefined);
  assert.equal(blocked.down,false);
  assert.equal(swing([Math.PI/2]).blocked,undefined);
  assert.equal(swing([]).blocked,undefined);
  assert.equal(b.player.hits,2);
});

test('a quick counter gets its own windup and impulse while police respond to the instigator', () => {
  const { setup,send,tick }=simulation(2,meleeTestMap(()=>false));
  const {ws:a}=setup('Ana');
  const {ws:b}=setup('Bojan',{character:'student'});
  Object.assign(a.player,{x:0,z:0});
  Object.assign(b.player,{x:1.1,z:0});
  const style=meleeStyle('student');

  send(a,{t:'punch',target:b.player.id,heading:Math.PI/2});
  tick(100);
  send(b,{t:'input',input:[1,0,0,0,0,0,-Math.PI/2]});
  tick(meleeStyle('miki').windup-100);
  assert.equal(impacts(b).at(-1).blocked,true);
  assert.equal(a.player.police,undefined);
  send(b,{t:'input',input:[2,0,0,0,0,0]});
  const counter=send(b,{t:'punch',target:a.player.id,heading:-Math.PI/2});
  assert.equal(counter.counter,true);
  tick(punchWindup(style,true));
  const contact=impacts(a).at(-1);
  assert.equal(contact.target,a.player.id);
  assert.equal(contact.counter,true);
  assert(contact.force>style.force);
  assert(a.player.police);
  assert.equal(b.player.police,undefined);
});

test('a defender can react after wind-up begins, and the attacker regains guard after recovery', () => {
  const { setup,send,tick }=simulation(2,meleeTestMap(()=>false));
  const {ws:a}=setup('Ana',{character:'student'});
  const {ws:b}=setup('Bojan');
  Object.assign(a.player,{x:0,z:0});
  Object.assign(b.player,{x:1.1,z:0});
  const {windup,recovery}=meleeStyle('student');
  const guarding = (observer, target) => Boolean(observer.messages.findLast(({t})=>t==='state')
    .players.find(row=>row[0]===target.player.id)[8]);
  send(a,{t:'punch',target:b.player.id,heading:Math.PI/2});
  tick(windup-110);
  assert.equal(impacts(b).length,0);
  send(b,{t:'input',input:[1,0,0,0,0,0,-Math.PI/2]});
  send(a,{t:'input',input:[1,0,0,0,0,0,Math.PI/2]});
  tick(110);
  assert.equal(impacts(b).at(-1).blocked,true);
  assert.equal(guarding(a,b),true);
  assert.equal(guarding(b,a),false);
  tick(recovery+blockedRecovery-1);
  send(a,{t:'input',input:[2,0,0,0,0,0,Math.PI/2]});
  tick(1);
  assert.equal(guarding(b,a),true);
});

test('a committed heavy breaks a guard once, ignores claimed bonuses, and locks out repeated attacks', () => {
  const { setup, send, tick } = simulation(2, meleeTestMap(() => false));
  const { ws:a } = setup('Ana', { character:'student' });
  const { ws:b } = setup('Bojan');
  Object.assign(a.player, { x:0, z:0, counterAgainst:b.player.id, counterUntil:Infinity });
  Object.assign(b.player, { x:1.1, z:0 });
  const style = meleeStyle('student', true);
  const strike = (heavy, action) => send(a, { t:'punch', target:b.player.id, heading:Math.PI/2, heavy, action,
    force:1000, windup:0, counter:true });
  const tell = strike(true, 1);
  assert.equal(tell.heavy, true);
  assert.equal(tell.counter, undefined);
  assert.equal(tell.target, b.player.id);
  tick(220);
  assert.equal(strike(true, 2).t, 'punch-denied');
  tick(style.windup - 221);
  assert.equal(impacts(b).length, 0);
  send(b, { t:'input', input:[1,0,0,0,0,0,-Math.PI/2] });
  tick(1);
  const [impact] = impacts(b);
  assert.equal(impact.guardBroken, true);
  assert.equal(impact.blocked, undefined);
  assert.equal(impact.force, style.force);
  assert.deepEqual(impacts(a), [impact]);
  assert.equal(b.player.hits, 1);
  assert.equal(b.player.counterUntil, 0);
  assert.equal(b.player.staggerUntil - b.player.lastHit, hitStagger(true, true));
  assert.equal(impact.recovery, guardBreakRecovery);
  strike(false, 3);
  send(a, { t:'input', input:[1,1,0,1,0,1] });
  tick(220);
  assert.equal(a.player.heading, Math.PI/2);
  assert(a.player.speed > 0 && a.player.speed <= heavyPace);
  assert.equal(a.messages.filter(({ t }) => t === 'punch').length, 1);
  tick(guardBreakRecovery - 220);
  assert.equal(strike('true', 4).heavy, undefined);
  assert.equal(a.player.strike.at, a.player.lastActions.get('punch') + meleeStyle('student').windup);
});

test('either heavy contact leaves time to guard the fastest stationary retaliation', () => {
  for (const breakGuard of [false, true]) {
    const { setup, send, tick } = simulation(2, meleeTestMap(() => false));
    const { ws:a } = setup('Ana');
    const { ws:b } = setup('Bojan', { character:'student' });
    Object.assign(a.player, { x:0, z:0 });
    Object.assign(b.player, { x:.95, z:0 });
    const heavy = meleeStyle('miki', true);
    send(a, { t:'punch', target:b.player.id, heading:Math.PI/2, heavy:true, action:1 });
    if (breakGuard) send(b, { t:'input', input:[1,0,0,0,0,0,-Math.PI/2] });
    tick(heavy.windup);
    assert.equal(b.player.hits, breakGuard ? 1 : 2);
    assert.equal(a.player.punchAt - b.player.lastHit, breakGuard ? guardBreakRecovery : heavy.recovery);
    const stagger = hitStagger(true, breakGuard);
    tick(stagger);
    const jab = send(b, { t:'punch', target:a.player.id, heading:-Math.PI/2, action:2 });
    assert.equal(jab.t, 'punch');
    assert.equal(jab.counter, undefined);
    for (let seq = 1; seq <= 10; seq++) {
      send(a, { t:'input', input:[seq,0,0,0,0,0,Math.PI/2] });
      tick(34);
    }
    assert.equal(impacts(a).length, 2);
    const retaliation = impacts(a).at(-1);
    assert.equal(retaliation.action, 2);
    assert.equal(retaliation.blocked, true);
    assert.deepEqual(impacts(b), impacts(a));
  }
});

test('a heavy can be interrupted or evaded and punished without a guard counter', () => {
  for (const evade of [false, true]) {
    const { setup, send, tick } = simulation(2, meleeTestMap(() => false));
    const { ws:a } = setup('Ana');
    const { ws:b } = setup('Bojan', { character:'student' });
    Object.assign(a.player, { x:0, z:0 });
    Object.assign(b.player, { x:1.18, z:0 });
    const { windup, recovery } = meleeStyle('miki', true);
    const quick = meleeStyle('student').windup;
    send(a, { t:'punch', target:b.player.id, heading:Math.PI/2, heavy:true, action:1 });
    if (evade) {
      tick(windup - 165);
      for (let seq = 1; seq <= 5; seq++) {
        send(b, { t:'input', input:[seq,1,0,1,1,0] });
        tick(33);
      }
      assert(b.player.x > 1.4);
      tick(meleeActiveTime);
      assert.equal(a.messages.findLast(({ t }) => t === 'miss').action, 1);
      // Close the gap and punish before the heavy attacker can guard.
      for (let seq = 6; seq <= 10; seq++) {
        send(b, { t:'input', input:[seq,-1,0,1,-1,0] });
        tick(33);
      }
      assert(b.player.x < 1.55);
    } else {
      tick(windup - quick - 60);
    }
    const retaliation = send(b, { t:'punch', target:a.player.id, heading:-Math.PI/2 });
    assert.equal(retaliation.counter, undefined);
    send(a, { t:'input', input:[1,0,0,0,0,0,Math.PI/2] });
    tick(quick);
    const [punish] = impacts(a);
    assert.equal(punish.target, a.player.id);
    assert.equal(punish.blocked, undefined);
    assert(a.player.punchAt > a.player.lastHit);
    tick(recovery);
    assert.equal(a.player.strike, undefined);
    assert.deepEqual(impacts(b), [punish]);
  }
});

test('nearby players see the same police response and can fight again after the warning', () => {
  const { setup, send, tick } = simulation(3,meleeTestMap(()=>false));
  const { ws:a } = setup('Ana');
  const { ws:b } = setup('Bojan');
  const { ws:far } = setup('Milica');
  Object.assign(a.player,{x:0,z:0});
  Object.assign(b.player,{x:1.15,z:0});
  Object.assign(far.player,{x:0,z:50});
  const snapshot = ws => ws.messages.findLast(({t})=>t==='state');
  const swing = (attacker,target) => send(attacker,{t:'punch',target:target.player.id,
    heading:target===far?0:attacker===a?Math.PI/2:-Math.PI/2});
  const style=meleeStyle('miki');
  const {windup}=style;

  swing(a,far);
  tick(windup);
  tick(punchDuration(style,false));
  assert.equal(snapshot(a).police,undefined);
  swing(a,b);
  tick(windup);
  assert.equal(impacts(b).at(-1).target,b.player.id);
  for (let i=0;i<80;i++) tick(1000/30);
  assert.equal(snapshot(a).own.police,'warning');
  const [officer] = snapshot(a).police;
  assert.equal(officer[0],a.player.id);
  assert.equal(officer[5],true);
  assert(Math.hypot(officer[1],officer[2])<1.95);
  assert.deepEqual(snapshot(b).police,[officer]);
  assert.equal(snapshot(far).police,undefined);
  swing(a,b);
  assert.equal(snapshot(a),a.messages.at(-1));
  swing(b,a);
  tick(windup);
  assert.equal(impacts(a).length,1);
  tick(4000);
  tick();
  assert.equal(snapshot(b).police,undefined);
  swing(a,b);
  tick(windup);
  assert.equal(impacts(a).length,2);
});

test('moving invitation follows the sender and offline invitation uses the original meeting point', () => {
  const { send,setup,socket,tick }=simulation();
  const {ws:host}=setup('Voja');
  const original={x:host.player.x,z:host.player.z};
  const invite=send(host,{t:'invite'});
  assert.match(invite.key,/^[A-Za-z0-9_-]{32}$/);
  assert.equal(invite.expires,1_000_000+30*60_000);
  assert.equal(send(socket(),{t:'invite-peek',invite:invite.key}).offline,false);

  Object.assign(host.player,{x:courierPickup.x,z:courierPickup.z});
  const moved=setup('Mile',{invite:invite.key,model:'fica'}).result;
  assert.equal(moved.t,'welcome');
  assert.deepEqual(moved.meeting,{name:'Voja',player:host.player.id});
  assert.equal(host.messages.at(-1).message,'Mile joined your invite and is nearby.');
  assert.equal(moved.own.owned,0);
  assert.equal(moved.own.model,'fica');
  assert(Math.hypot(moved.own.x-courierPickup.x,moved.own.z-courierPickup.z)<8);
  host.close();
  assert.equal(setup('Ana',{invite:invite.key}).result.offline,true);
  const fallback=setup('Ana',{invite:invite.key,offline:true}).result;
  assert(Math.hypot(fallback.own.x-original.x,fallback.own.z-original.z)<8);
  assert.deepEqual(fallback.meeting,{name:'Voja',player:null});
  tick(30*60_000);
  assert.equal(send(socket(),{t:'invite-peek',invite:invite.key}).code,'invite-expired');
});

test('automatic boarding prefers the invited driver and skips a closer occupied passenger seat', () => {
  let parked = 0;
  const map = { ...meleeTestMap(()=>undefined), spawnNear(x,z,foot) {
    return {x:foot ? 0 : parked++ * 3,z:0,heading:0};
  }};
  const {setup,send,tick}=simulation(10,map);
  const {ws:neighbor,result:first}=setup('Neighbor');
  const {ws:host,result:second}=setup('Host');
  send(neighbor,{t:'seat',car:first.own.owned});
  send(host,{t:'seat',car:second.own.owned});
  const invite=send(host,{t:'invite'});
  const {ws:guest}=setup('Guest',{invite:invite.key});
  Object.assign(guest.player,{x:1,z:0});
  assert.equal(send(guest,{t:'seat'}).own.car,second.own.owned);
  const {ws:other}=setup('Other');
  Object.assign(other.player,{x:2.5,z:0});
  assert.equal(send(other,{t:'seat',car:second.own.owned}).message,'That seat is taken.');
  tick();
  assert.equal(send(other,{t:'seat'}).own.car,first.own.owned);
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

test('a parked driver can switch models in place and observers see the same car', () => {
  let space=true, next=0;
  const map={...meleeTestMap(()=>undefined),canPlace:()=>space,
    spawnNear(x,z,foot) { return foot ? {x:2,z:next++*12,heading:0} : {x:0,z,heading:0}; }};
  const {setup,send,tick}=simulation(2,map);
  const {ws,result}=setup('Vera');
  const {ws:other}=setup('Iva');
  const car=result.own.owned;
  const seated=send(ws,{t:'seat',car}).own;
  space=false;
  assert.match(send(ws,{t:'car',model:'florida'}).message,/clear space/);
  space=true;
  tick();
  Object.assign(other.player,{x:2,z:0});
  assert.equal(send(other,{t:'seat',car}).own.role,'passenger');
  assert.match(send(other,{t:'car',model:'fica'}).message,/own car/);
  assert.equal(send(ws,{t:'car',model:'florida'}).action,'car');
  const changed=ws.messages.findLast(m=>m.t==='position').own;
  assert.deepEqual([changed.car,changed.role,changed.x,changed.z],[car,'driver',seated.x,seated.z]);
  assert.equal(changed.model, 'florida');
  for(let i=1;i<=35;i++) {
    send(ws,{t:'input',input:[i,1,0,0,0,0]});
    tick(1000/30);
  }
  assert.match(send(ws,{t:'car',model:'fica'}).message,/Stop your car/);
  const observed=other.messages.findLast(m=>m.t==='state');
  assert.equal(observed.cars.find(row=>row[0]===car)[5],'florida');
  assert.deepEqual([observed.own.role,observed.own.car,observed.own.model],['passenger',car,'florida']);
});

test('the city publishes grade and holds the brake across input gaps until release', () => {
  const map = {
    manifest:{locations:[]}, prewarm(){}, roadsAt(){return [];}, collide(){}, canPlace(){return true;},
    spawnNear(x,z,foot){return {x:foot ? 0 : 2,z:0,heading:0};},
    gradeAt(){return .081;},
  };
  const {setup,send,tick}=simulation(100,map);
  const {ws,result}=setup('Driver');
  const car=result.own.owned;
  assert.equal(send(ws,{t:'seat',car}).own.grade,.081);
  for (let i=1;i<=40;i++) {
    send(ws,{t:'input',input:[i,1,0,0,0,0]});
    tick();
  }
  for (let i=41;i<=100;i++) {
    if (i % 3 !== 0) send(ws,{t:'input',input:[i,-1,0,0,0,0]});
    tick();
  }
  const snapshot=ws.messages.at(-1);
  assert.equal(snapshot.own.grade,.081);
  assert.equal(snapshot.own.drive[0],0);
  assert.equal(snapshot.cars.find(row=>row[0]===car)[10][1],1);
  send(ws,{t:'input',input:[101,0,0,0,0,0]});
  tick();
  for (let i=102;i<=112;i++) {
    send(ws,{t:'input',input:[i,-1,0,0,0,0]});
    tick();
  }
  assert.ok(ws.messages.at(-1).own.drive[0]<-.5);
  assert.equal(ws.messages.at(-1).cars.find(row=>row[0]===car)[10][1],0);
});

const horns = ws => ws.messages.filter(message => message.t === 'horn');

test('a horn carries short and sustained holds to the original nearby listeners', () => {
  const {setup,send,tick}=simulation();
  const {ws:driver,result}=setup('Driver',{model:'stojadin'});
  const {ws:nearby}=setup('Nearby');
  const {ws:distant}=setup('Distant',{district:'Ušće'});
  Object.assign(driver.player,{x:result.own.x,z:result.own.z});
  const seat=send(driver,{t:'seat',car:result.own.owned}).own;
  Object.assign(nearby.player,{x:seat.x+2,z:seat.z});
  const edge = {t:'horn',car:seat.car};
  const press = {...edge,held:true};
  const release = {...edge,held:false};

  send(nearby,press);
  send(driver,{...press,car:seat.car+1});
  assert.deepEqual(horns(nearby),[]);
  send(driver,{...press,model:'florida'});
  send(driver,press);
  send(driver,release);
  send(driver,release);
  const [{x,z,...heard}, stopped]=horns(nearby);
  assert.deepEqual(heard,{...press,model:'stojadin',inside:false});
  assert(Math.hypot(x-seat.x,z-seat.z)<.001);
  assert.deepEqual(stopped,release);
  assert.equal(horns(nearby).length,2);

  assert.equal(send(nearby,{t:'seat',car:seat.car}).own.role,'passenger');
  send(nearby,press);
  send(driver,press);
  for (let seq=1;seq<=6;seq++) {
    send(driver,{t:'input',input:[seq,0,0,0,0,0],horn:seat.car});
    tick(750);
  }
  assert.equal(horns(nearby).length,3);
  assert.equal(horns(nearby).at(-1).inside,true);
  assert.equal(send(nearby,{t:'seat'}).own.role,'foot');
  nearby.player.x += 80;
  send(driver,release);
  assert.equal(horns(nearby).length,4);
  assert.deepEqual(horns(nearby).at(-1),release);
  assert.deepEqual(horns(distant),[]);
  assert.deepEqual(horns(driver),[]);
});

test('a moving listener hears only the part of a held horn spent within earshot', () => {
  const {setup,send,tick}=simulation();
  const {ws:driver,result}=setup('Driver');
  const {ws:walker}=setup('Walker');
  const seat=send(driver,{t:'seat',car:result.own.owned}).own;
  const edge={t:'horn',car:seat.car};
  Object.assign(walker.player,{x:seat.x+65,z:seat.z});
  send(driver,{...edge,held:true});
  assert.deepEqual(horns(walker),[]);
  for (const offset of [40,39,70,68,5]) {
    walker.player.x=seat.x+offset;
    tick(34); tick(34);
  }
  send(driver,{...edge,held:false});
  assert.deepEqual(horns(walker).map(message=>message.held),[true,false,true,false]);
});

test('a horn releases when a driver leaves, swaps seats, disconnects or loses input', () => {
  const {setup,send,tick,socket}=simulation();
  const {ws:driver,result}=setup('Ana');
  const {ws:passenger}=setup('Mile');
  const car=result.own.owned;
  const press={t:'horn',car,held:true};
  const release={t:'horn',car,held:false};
  const seat=send(driver,{t:'seat',car}).own;
  Object.assign(passenger.player,{x:seat.x+1.3,z:seat.z});
  assert.equal(send(passenger,{t:'seat',car,role:'passenger'}).own.role,'passenger');

  send(driver,press);
  tick(100);
  send(driver,{t:'seat'});
  assert.deepEqual(horns(passenger).map(horn=>horn.held),[true,false]);
  tick(100);
  send(driver,{t:'seat',car});
  send(driver,press);
  send(passenger,{t:'swap-seats'});
  send(driver,{t:'swap-seats'});
  assert.deepEqual(horns(passenger).at(-1),release);

  send(passenger,press);
  const resumed=socket();
  const resumedAs=send(resumed,{t:'hello',resume:passenger.player.secret});
  assert.equal(resumedAs.own.role,'driver');
  assert.deepEqual(horns(driver).map(horn=>horn.held),[true,false]);
  send(resumed,press);
  resumed.close();
  assert.deepEqual(horns(driver).map(horn=>horn.held),[true,false,true,false]);

  const reconnected=socket();
  send(reconnected,{t:'hello',resume:passenger.player.secret});
  assert.equal(horns(driver).length,4);
  send(reconnected,press);
  tick(10_000);
  assert.deepEqual(horns(driver).map(horn=>horn.held),[true,false,true,false,true,false]);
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

test('checkpoint order authorizes cosmetic', () => {
  let now=1_800_000;
  const p={id:1,name:'Vera',role:'driver',car:1,ws:{}};
  const car={...usceMeet,id:1,owner:1,driver:1,passenger:0,dynamics:{speed:0}};
  const activity=createActivities({players:new Map([[1,p]]),vehicles:new Map([[1,car]]),send(){},fail(){},clock:()=>now});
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
});

test('weather bulletin marks an old observation stale', async () => {
  let now=1_800_000;
  const request=async () => ({ok:true,json:async () => ({current:{time:1800,rain:2,showers:1,temperature_2m:8}})});
  const bulletin=createBulletin({clock:()=>now,request});
  assert.equal(bulletin.current().status,'offline');
  assert.equal((await bulletin.refresh()).rain,3);
  assert.equal(bulletin.current().status,'live');
  now+=20*60_000;
  assert.equal(bulletin.current().status,'stale');
});

test('seat swaps still work without a job and retired messages create no activity', () => {
  const {setup,send,tick}=simulation();
  const {ws:driver,result}=setup('Ana',{character:'student'});
  const {ws:passenger}=setup('Mile',{character:'caci'});
  const car=result.own.owned;
  assert.equal(send(driver,{t:'seat',car}).own.role,'driver');
  Object.assign(passenger.player,{x:driver.player.x+1.3,z:driver.player.z});
  assert.equal(send(passenger,{t:'seat',car,role:'passenger'}).own.role,'passenger');
  send(passenger,{t:'swap-seats'});
  assert.equal(passenger.player.role,'passenger');
  send(driver,{t:'swap-seats'});
  assert.equal(driver.player.role,'passenger');
  assert.equal(passenger.player.role,'driver');

  for (const t of ['mission-start','courier-start','boiler-start','rain-start']) {
    tick();
    send(driver,{t,key:'photo'});
  }
  tick();
  tick();
  const own=driver.messages.findLast(message=>message.t==='state').own;
  for (const key of ['job','mission','boiler','rain']) assert.equal(Object.hasOwn(own,key),false);
});
