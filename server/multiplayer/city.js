import { randomBytes, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { bodyCollider, createCityCollision, meters, roadDistance } from './map.js';
import { createActivities } from './activities.js';
import { createTraffic } from './traffic.js';
import { courierPickup, usceMeet, meetPaint } from '../../src/shared-places.js';
import { getPlayerRemark, remarkCooldownMs, remarkRadius } from '../../src/player-remarks.js';
import { clearMeleePath, meleeCooldown, meleeRange, takeMeleeHit } from '../../src/melee.js';
import { initialHeading, spawn } from '../../src/route.js';
import { playerName, validCharacter } from '../../src/player-identity.js';
import { garage, vehicleSpecs } from '../../src/vehicles.js';
import { idleInput, makeDriveState, packDrive, simulateDrive, simulateWalk } from '../../src/multiplayer-motion.js';

const resumeGrace = 120_000;
const inviteTime = 30 * 60_000;
const token = () => randomBytes(24).toString('base64url');
const start = { x:spawn[0], z:spawn[1], heading:initialHeading };
const q = (value, precision = 100) => Math.round(value * precision) / precision;
const keyFor = (x,z) => `${Math.floor(x/50)},${Math.floor(z/50)}`;

function summary(values) {
  if (!values.length) return {};
  const ordered = [...values].sort((a,b)=>a-b);
  return { n:values.length, mean:q(values.reduce((a,b)=>a+b,0)/values.length,1000),
    p95:q(ordered[Math.floor((ordered.length-1)*.95)],1000), max:q(ordered.at(-1),1000) };
}

export function createSharedCity({ capacity = 100, clock = Date.now, map = createCityCollision(), trafficEnabled = true } = {}) {
  const players = new Map();
  const traffic=trafficEnabled?createTraffic(map):{cars:[],update(){}};
  const vehicles = new Map(traffic.cars.map(car=>[car.id,car]));
  const sessions = new Map();
  const invites = new Map();
  const ticks = [];
  const tickSamples = [];
  const stats = { received:0, sent:0, snapshots:0, peak:0, joins:0, reconnects:0, disconnects:0, droppedSnapshots:0 };
  const buckets = new Map();
  const activities=createActivities({players,vehicles,send,fail,clock});
  let id = 1;
  let step = 0;

  map.prewarm(start.x,start.z);
  const districts = new Map(map.manifest.locations.map(([name,x,z])=>[name,{x,z,heading:0}]));
  districts.set('Dorćol',courierPickup);
  districts.set('Ušće',usceMeet);

  function send(ws, value) {
    if (ws?.readyState !== 1) return;
    const data = JSON.stringify(value);
    if (ws.bufferedAmount > 96_000 && value.t === 'state') {
      stats.droppedSnapshots++;
      return;
    }
    stats.sent += Buffer.byteLength(data);
    ws.send(data);
  }

  function fail(ws, message, code) {
    send(ws,{ t:'error', message, code });
  }

  function point(player) { return vehicles.get(player.car) ?? player; }

  function sayRemark(player,index) {
    if (!getPlayerRemark(player.character,index) || (player.remarkAt??0)>clock()) return;
    player.remarkAt=clock()+remarkCooldownMs;
    const origin=point(player);
    for (const listener of players.values()) {
      if (listener===player || !listener.ws || meters(origin,point(listener))>remarkRadius) continue;
      send(listener.ws,{t:'remark',id:player.id,character:player.character,name:player.name,index});
    }
  }

  function punch(player, targetId, aim) {
    const now=clock();
    if (player.car || now<(player.downUntil??0) || now<(player.punchAt??0)) return;
    player.punchAt=now+meleeCooldown;
    const other=players.get(targetId);
    const target=other?.ws && other!==player && !other.car && now>=(other.downUntil??0) &&
      meters(player,other)<=meleeRange && clearMeleePath(player,other,(x,z,r)=>map.collide(x,z,r) || carCollision(x,z,r))
      ? other : undefined;
    const down=target ? takeMeleeHit(target,now) : false;
    if (down) target.vx=target.vz=target.speed=0;
    const heading=target ? Math.atan2(target.x-player.x,target.z-player.z)
      : Number.isFinite(aim) ? aim%(2*Math.PI) : player.heading;
    player.heading=heading;
    for (const observer of players.values()) {
      if (meters(player,point(observer))<=30) {
        send(observer.ws,{t:'punch',attacker:player.id,target:target?.id,down,heading});
      }
    }
  }

  function rebuild() {
    buckets.clear();
    for (const car of vehicles.values()) {
      const key = keyFor(car.x,car.z);
      if (!buckets.has(key)) buckets.set(key,[]);
      buckets.get(key).push(car);
    }
  }

  function carCollision(x,z,radius,except) {
    const ix = Math.floor(x/50), iz = Math.floor(z/50);
    for (let a=ix-1;a<=ix+1;a++) for (let b=iz-1;b<=iz+1;b++) {
      for (const car of buckets.get(`${a},${b}`) ?? []) {
        if (car !== except && car.collider.distance(x,z)<radius) return car.collider;
      }
    }
  }

  function occupied(x,z,radius,except) {
    if (carCollision(x,z,radius,except)) return true;
    for (const player of players.values()) {
      if (player !== except && !player.car && Math.hypot(player.x-x,player.z-z)<radius+.42) return true;
    }
    return false;
  }

  function createCar(player, location) {
    const model = player.model;
    const spec = vehicleSpecs(model);
    const car = { ...location, id:id++, owner:player.id, model, driver:0, passenger:0, dynamics:makeDriveState() };
    car.collider = bodyCollider(car,spec.width,spec.length);
    car.collider.velocity = () => {
      const { speed,kickX,kickZ } = car.dynamics;
      return [Math.sin(car.heading)*speed+kickX,Math.cos(car.heading)*speed+kickZ];
    };
    car.collider.push = (x,z) => {
      const dynamics = car.dynamics;
      dynamics.kickX = Math.max(-8,Math.min(8,dynamics.kickX+x));
      dynamics.kickZ = Math.max(-8,Math.min(8,dynamics.kickZ+z));
    };
    vehicles.set(car.id,car);
    player.ownedCar = car.id;
    rebuild();
    return car;
  }

  function callCar(player, requestedModel) {
    if (player.car) return fail(player.ws,'Step out before calling your car.');
    const car = vehicles.get(player.ownedCar);
    if (car?.driver || car?.passenger) return fail(player.ws,'Someone is using your car.');
    const model=garage.includes(requestedModel)?requestedModel:player.model;
    if (car && car.model===model && meters(car,player)<9) return fail(player.ws,'Your car is already nearby.');
    const location = map.spawnNear(player.x,player.z,false,(x,z,r)=>occupied(x,z,r,car),45);
    if (!location) return fail(player.ws,'Walk closer to a clear curb.');
    if (car) vehicles.delete(car.id);
    player.model=model;
    const newCar = createCar(player,location);
    send(player.ws,{t:'notice',message:`${vehicleSpecs(newCar.model).name} is at the curb.`});
  }

  function welcome(player,ws,meeting) {
    if (player.ws && player.ws !== ws) player.ws.close(4001,'Session resumed');
    player.ws = ws;
    player.until = Infinity;
    player.inputs.length = 0;
    player.receivedSeq = player.seq;
    ws.player = player;
    send(ws,{ t:'welcome', id:player.id, resume:player.secret, own:own(player), names:roster(), capacity, meeting });
    stats.peak = Math.max(stats.peak,[...players.values()].filter(p=>p.ws).length);
  }

  const roster = () => [...players.values()].map(p=>[p.id,p.name,p.model,Boolean(p.ws),p.character]);

  function activeInvite(key) {
    if (typeof key!=='string' || !/^[A-Za-z0-9_-]{32}$/.test(key)) return {code:'invite-invalid',message:'This invitation is invalid.'};
    const invitation=invites.get(key);
    if (!invitation) return {code:'invite-invalid',message:'This invitation is invalid or was revoked.'};
    if (invitation.expires<=clock()) return {code:'invite-expired',message:'This invitation expired after 30 minutes.'};
    return { invitation, sender:players.get(invitation.sender) };
  }

  function peek(ws,key) {
    const {invitation,sender,code,message}=activeInvite(key);
    if (!invitation) return fail(ws,message,code);
    send(ws,{t:'invite-preview', name:invitation.name, offline:!sender?.ws, expires:invitation.expires});
  }

  function issueInvite(player) {
    if (player.invite) invites.delete(player.invite);
    const key=token();
    const body=point(player);
    const expires=clock()+inviteTime;
    invites.set(key,{ sender:player.id,name:player.name, point:{x:body.x,z:body.z},expires });
    player.invite=key;
    send(player.ws,{t:'invite-created',key,expires});
  }

  function revokeInvite(player) {
    if (player.invite) invites.delete(player.invite);
    player.invite=undefined;
    send(player.ws,{ t:'invite-revoked' });
  }

  function footPlace(anchor,nearSender) {
    const reserved=(...args)=>occupied(...args);
    if (nearSender) {
      for (const radius of [1.7,2.5,3.3,4.8]) {
        for (let angle=0;angle<Math.PI*2;angle+=Math.PI/4) {
          const x=anchor.x+Math.sin(angle)*radius,z=anchor.z+Math.cos(angle)*radius;
          const activeLane=map.roadsAt(x,z).some(road=>!road.foot&&roadDistance(road,x,z)<road.width/2+.45);
          const foot={x,z,heading:Math.atan2(anchor.x-x,anchor.z-z)};
          if (!activeLane && map.canPlace(foot,true,reserved)) return foot;
        }
      }
    }
    return map.spawnNear(anchor.x,anchor.z,true,reserved,80);
  }

  function join(ws,message) {
    if (message.resume && typeof message.resume === 'string') {
      const player = sessions.get(message.resume);
      if (player && player.until > clock()) {
        const name = playerName(message.name);
        if (name) player.name = name;
        if (validCharacter(message.character)) player.character = message.character;
        stats.reconnects++;
        welcome(player,ws);
        return;
      }
      return fail(ws,'This session expired. Join the city again.','session');
    }
    if (players.size>=capacity) return fail(ws,'Belgrade is full. Try again shortly.','full');
    const name = playerName(message.name);
    if (!name) return fail(ws,'Choose a nickname first.','name');
    const model=garage.includes(message.model) ? message.model : 'yugo';
    let foot, meeting, host;
    const invited=Boolean(message.invite);
    if (invited) {
      const {invitation,sender,code,message:reason}=activeInvite(message.invite);
      if (!invitation) return fail(ws,reason,code);
      if (!sender?.ws && !message.offline) return peek(ws,message.invite);
      const anchor=sender?.ws?point(sender):invitation.point;
      const stopped=!(anchor.dynamics && Math.abs(anchor.dynamics.speed)>.65);
      foot=footPlace(anchor,Boolean(sender?.ws && stopped));
      host=sender?.ws;
      meeting={ name:sender?.name??invitation.name, player:host?sender.id:null };
    } else {
      const anchor=districts.get(message.district)??start;
      foot=footPlace(anchor,false)??map.spawnNear(anchor.x,anchor.z,true,(...args)=>occupied(...args),210);
      if (!foot && anchor===start) {
        for (const other of districts.values()) {
          foot=footPlace(other,false);
          if (foot) break;
        }
      }
    }
    if (!foot) return fail(ws,'The meeting point is crowded. Try again shortly.','spawn');
    const character = validCharacter(message.character) ? message.character : undefined;
    const player = { ...foot,id:id++,name,character,model,ownedCar:0,car:0,role:'foot',vx:0,vz:0,speed:0,
      inputs:[],seq:0,receivedSeq:0,until:Infinity,secret:token() };
    players.set(player.id,player);
    sessions.set(player.secret,player);
    if (!invited) {
      const parking = map.spawnNear(foot.x,foot.z,false,(...args)=>occupied(...args),45);
      if (parking) createCar(player,parking);
    }
    stats.joins++;
    welcome(player,ws,meeting);
    if (host) send(host,{t:'notice',message:`${player.name} joined your invite and is nearby.`});
  }

  function seat(player,message) {
    if (clock()<(player.downUntil??0)) return;
    const current = vehicles.get(player.car);
    if (current) {
      if (Math.abs(current.dynamics.speed)>.75 || Math.hypot(current.dynamics.kickX,current.dynamics.kickZ)>1) {
        return fail(player.ws,'Stop the car to get out.');
      }
      let stop;
      const side = player.role === 'driver' ? 1 : -1;
      for (const [lateral,along] of [[side*1.43,0],[-side*1.43,0],[side*1.9,0],[-side*1.9,0],[0,-2.28],[0,2.28]]) {
        const { x,z,heading } = current;
        const point = {x:x+Math.cos(heading)*lateral+Math.sin(heading)*along,
          z:z-Math.sin(heading)*lateral+Math.cos(heading)*along,heading};
        if (map.canPlace(point,true,(a,b,r)=>occupied(a,b,r,player))) { stop=point; break; }
      }
      if (!stop) return fail(player.ws,'Leave more room beside the car.');
      current[player.role] = 0;
      Object.assign(player,stop,{car:0,role:'foot',vx:0,vz:0,speed:0});
    } else {
      const nearest = [...vehicles.values()].filter(car=>car.owner&&meters(car,player)<3.4)
        .sort((a,b)=>meters(a,player)-meters(b,player))[0];
      const car = message.car ? vehicles.get(message.car) : nearest;
      if (!car?.owner || meters(car,player)>3.4) return fail(player.ws,'Move closer to a car.');
      if (Math.abs(car.dynamics.speed)>.75) return fail(player.ws,'Wait for the car to stop.');
      const role = message.role === 'passenger' || car.owner!==player.id || car.driver ? 'passenger' : 'driver';
      if (car[role]) return fail(player.ws,'That seat is taken.');
      car[role] = player.id;
      Object.assign(player,{car:car.id,role,vx:0,vz:0,speed:0});
    }
    player.inputs.length = 0;
    player.seq = player.receivedSeq;
    send(player.ws,{t:'position',own:own(player)});
  }

  function copyInput(player,input) {
    if (!Array.isArray(input) || input.length !== 6 || !input.every(Number.isFinite)) return;
    const [seq,throttle,steering,brake,x,z] = input;
    if (!Number.isSafeInteger(seq) || seq<=player.receivedSeq || seq>player.receivedSeq+200) return;
    if (player.inputs.length>=12) return;
    const n = Math.max(1,Math.hypot(x,z));
    const clamp = value => Math.max(-1,Math.min(1,value));
    player.receivedSeq = seq;
    player.inputs.push([seq,clamp(throttle),clamp(steering),brake>0?1:0,x/n,z/n]);
  }

  function own(player) {
    const car=vehicles.get(player.car);
    const body=car??player;
    return { x:q(body.x,1000),z:q(body.z,1000),h:q(body.heading,10000),car:player.car,owned:player.ownedCar,
      role:player.role,model:car?.model??player.model,garageModel:player.model,ack:player.seq,speed:q(player.speed,100),vx:q(player.vx,1000),vz:q(player.vz,1000),
      drive: car ? packDrive(car.dynamics) : null,...activities.extras(player),
      down:downRemaining(player,clock()) };
  }

  function downRemaining(player,now) {
    return player.downUntil>now ? player.downUntil-now : undefined;
  }

  function receive(ws,raw) {
    stats.received += raw.length;
    let message;
    try { message=JSON.parse(raw); } catch { return; }
    if (!message || typeof message!=='object') return;
    const player=ws.player;
    if (!player) {
      if (message.t==='hello') join(ws,message);
      else if (message.t==='invite-peek') peek(ws,message.invite);
      return;
    }
    if (player.ws!==ws) return;
    if (message.t==='input') copyInput(player,message.input);
    else if (message.t==='ping' && Number.isFinite(message.at)) send(ws,{t:'pong',at:message.at});
    else if (message.t==='leave') {
      release(player);
      ws.close(1000,'Left city');
    } else if (typeof message.t==='string' && message.t.length<32) {
      player.lastActions ??= new Map();
      if (clock()-(player.lastActions.get(message.t)??-Infinity)<(message.t==='seat'?50:180)) return;
      if (player.lastActions.size>45) player.lastActions.clear();
      player.lastActions.set(message.t,clock());
      if (message.t==='seat') seat(player,message);
      else if (message.t==='car') callCar(player,message.model);
      else if (message.t==='invite') issueInvite(player);
      else if (message.t==='invite-revoke') revokeInvite(player);
      else if (message.t==='remark') sayRemark(player,message.index);
      else if (message.t==='punch') punch(player,message.target,message.heading);
      else activities.handle(player,message);
    }
  }

  function release(player) {
    const car=vehicles.get(player.car);
    if (car) car[player.role]=0;
    const owned=vehicles.get(player.ownedCar);
    if (owned && !owned.driver && !owned.passenger) vehicles.delete(owned.id);
    players.delete(player.id);
    sessions.delete(player.secret);
    rebuild();
  }

  function close(ws) {
    const player=ws.player;
    if (!player || player.ws!==ws || !players.has(player.id)) return;
    stats.disconnects++;
    player.ws=null;
    player.inputs.length=0;
    player.until=clock()+resumeGrace;
  }

  function tick() {
    const began=performance.now();
    const now=clock();
    step++;
    if (step%30===0) {
      for (const p of players.values()) if (p.until<=now) release(p);
      for (const [key,invite] of invites) if (invite.expires+inviteTime<=now) invites.delete(key);
      for (const car of vehicles.values()) {
        if (car.owner && !players.has(car.owner) && !car.driver && !car.passenger) vehicles.delete(car.id);
      }
    }
    rebuild();
    traffic.update((x,z,r,car)=>map.collide(x,z,r)??carCollision(x,z,r,car),[...players.values()]);
    for (const p of players.values()) {
      const command=p.inputs.shift()??idleInput;
      if (command!==idleInput) p.seq=command[0];
      if (p.role==='driver') {
        const car=vehicles.get(p.car);
        simulateDrive(car,car.dynamics,command,(x,z,r)=>map.collide(x,z,r)??carCollision(x,z,r,car),vehicleSpecs(car.model).drive);
      } else if (!p.car && now>=(p.downUntil??0)) {
        simulateWalk(p,command,(x,z,r)=>map.collide(x,z,r)??carCollision(x,z,r));
      }
    }
    for (const car of vehicles.values()) {
      if (car.owner && !car.driver && (car.dynamics.speed || Math.hypot(car.dynamics.kickX,car.dynamics.kickZ)>.03)) {
        simulateDrive(car,car.dynamics,idleInput,(x,z,r)=>map.collide(x,z,r)??carCollision(x,z,r,car),vehicleSpecs(car.model).drive);
      }
    }
    activities.tick();
    if (step%2===0) dashboards(now);
    const duration=performance.now()-began;
    ticks.push(duration);
    if (ticks.length>3600) ticks.shift();
    if (step%300===0) tickSamples.push([step,summary(ticks)]);
  }

  function dashboards(now) {
    const playersRows=[...players.values()].filter(p=>p.ws || p.car).map(p=>({p,body:point(p)}));
    const cars=[...vehicles.values()];
    const overview=step%14===0;
    const names=step%30===0 ? roster() : undefined;
    for (const p of players.values()) {
      if (!p.ws) continue;
      const anchor=point(p);
      const nearP=[],nearV=[],far=new Map();
      // The city has one population. Each client gets a bounded street view and a low-rate city overview.
      for (const row of playersRows) {
        if (row.p===p) continue;
        const d=meters(anchor,row.body);
        if (d<130) nearP.push([d,row]);
        else if (overview && row.p.ws) {
          const x=Math.floor(row.body.x/320),z=Math.floor(row.body.z/320);
          const key=`${x},${z}`;
          const cell=far.get(key)??[x,z,0];
          cell[2]++;
          far.set(key,cell);
        }
      }
      for (const car of cars) {
        const d=meters(anchor,car);
        if (d<135 || car.id===p.car) nearV.push([car.id===p.car || car.id===p.ownedCar ? -1 : d,car]);
      }
      nearP.sort((a,b)=>a[0]-b[0]);
      nearV.sort((a,b)=>a[0]-b[0]);
      const focusP=nearP.slice(0,18),focusV=nearV.slice(0,20);
      const distantP=nearP.slice(18,48),distantV=nearV.slice(20,50);
      const encodePlayer=([, { p,body }])=>{
        const row=[p.id,q(body.x,10),q(body.z,10),q(body.heading),q(p.speed,10),p.car,p.role==='passenger'?2:p.car?1:0];
        const down=downRemaining(p,now);
        if (down) row.push(down);
        return row;
      };
      const encodeCar=( [, car])=>[car.id,q(car.x,10),q(car.z,10),q(car.heading),q(car.dynamics.speed,10),car.model,
        car.driver,car.passenger,car.owner,players.get(car.owner)?.paint?meetPaint:null];
      send(p.ws,{ t:'state',tick:step,own:own(p),players:focusP.map(encodePlayer),cars:focusV.map(encodeCar),
        distant:overview?[distantP.map(encodePlayer),distantV.map(encodeCar)]:undefined,
        far:overview?[...far.values()]:undefined,names });
      stats.snapshots++;
    }
  }

  return { receive,close,tick,capacity,stats:()=>({ ...stats,tick:step,active:[...players.values()].filter(p=>p.ws).length,
    reserved:players.size,vehicles:vehicles.size,rssMb:Math.round(process.memoryUsage.rss()/1e6),tickMs:summary(ticks),samples:tickSamples.slice(-360) }) };
}

export function metricsAllowed(request,secret,dev) {
  if (!secret) return dev;
  const expected=Buffer.from(`Bearer ${secret}`);
  const supplied=Buffer.from(request.headers.authorization??'');
  return expected.length===supplied.length && timingSafeEqual(expected,supplied);
}
