import { randomBytes, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { createCityCollision, meters, roadDistance } from './map.js';
import { createActivities } from './activities.js';
import { createTraffic } from './traffic.js';
import { sweepVehicle } from './vehicle-sweep.js';
import { impactFromTransit } from '../../src/driving.js';
import { vehicleBodyCollider, vehicleContact, vehicleSeparation } from '../../src/collision-shapes.js';
import { courierPickup, usceMeet, meetPaint } from '../../src/shared-places.js';
import { getPlayerRemark, remarkCooldownMs, remarkRadius } from '../../src/player-remarks.js';
import { blockedRecovery, blocksMelee, counterWindow, guardBreakRecovery, hitStagger, meleeActiveTime, meleeStyle, punchDuration, punchForce, punchWindup, pushMelee, sampleMeleeTargets, takeMeleeHit } from '../../src/melee.js';
import { initialHeading, spawn } from '../../src/route.js';
import { playerName, validCharacter } from '../../src/player-identity.js';
import { boardingDistance, canStepOutOfCar, garage, vehicleSpecs } from '../../src/vehicles.js';
import { idleInput, makeDriveState, motionStep, packDrive, simulateDrive, simulateWalk } from '../../src/multiplayer-motion.js';
import { advancePolice, dispatchPolice, policeWarning } from '../../src/police-response.js';

const resumeGrace = 120_000;
const inviteTime = 30 * 60_000;
const fightTimeout = 6000;
const hornLease = 2000;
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

export function createSharedCity({ capacity = 100, clock = Date.now, map = createCityCollision(), trafficEnabled = true, transit } = {}) {
  const players = new Map();
  const traffic=trafficEnabled?createTraffic(map):{cars:[],update(){}};
  const vehicles = new Map(traffic.cars.map(car=>[car.id,car]));
  const sessions = new Map();
  const invites = new Map();
  const ticks = [];
  const tickSamples = [];
  const stats = { received:0, sent:0, snapshots:0, peak:0, joins:0, reconnects:0, disconnects:0, droppedSnapshots:0 };
  const buckets = new Map();
  const activities=createActivities({players,vehicles,send,fail,clock,stopHorn});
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
  const vehicleY = ({x,z,heading,y,deck},onFoot = false) => map.vehicleHeight?.(x,z,heading,y,deck,onFoot) ?? 0;
  const gradeAtCar = car => q(map.gradeAt?.(car.x,car.z,car.heading,car.deck,car.y) ?? 0,1000);

  function placement(body,onFoot = false) {
    const {x,z,heading,y} = body;
    const deck = map.bridgeLevel?.(x,z,heading,body.deck,onFoot);
    return { deck, y:vehicleY({x,z,heading,y,deck},onFoot) };
  }

  const streetBlocked = (x,z,r) => map.collide(x,z,r) || carCollision(x,z,r);

  function sayRemark(player,index) {
    if (!getPlayerRemark(player.character,index) || (player.remarkAt??0)>clock()) return;
    player.remarkAt=clock()+remarkCooldownMs;
    const origin=point(player);
    for (const listener of players.values()) {
      if (listener===player || !listener.ws || meters(origin,point(listener))>remarkRadius) continue;
      send(listener.ws,{t:'remark',id:player.id,character:player.character,name:player.name,index});
    }
  }

  function canPunch(player,now) {
    return player?.ws && !player.car && !player.police?.warned &&
      now>=(player.downUntil??0) && now>=(player.staggerUntil??0);
  }

  function broadcastCombat(player,message) {
    for (const observer of players.values()) {
      if (meters(player,point(observer))<=30) send(observer.ws,message);
    }
  }

  function guardHeading(player,now) {
    if (now<player.guardUntil && now>=(player.punchAt??0) && canPunch(player,now)) return player.guardAim;
  }

  function* meleeDefenders(attacker,now) {
    for (const target of players.values()) {
      if (target===attacker || !target.ws || target.car || target.police?.warned || now<(target.downUntil??0)) continue;
      yield {target,position:target,guard:guardHeading(target,now),guardUntil:target.guardUntil};
    }
  }

  function punch(player, targetId, aim, left, action, heavy, npcOnly) {
    const now=clock();
    if (!canPunch(player,now) || now<(player.punchAt??0)) {
      if (heavy) send(player.ws,{t:'punch-denied',action,recovery:Math.max(0,(player.punchAt??0)-now)});
      return;
    }
    const style=meleeStyle(player.character,heavy);
    const counter=!npcOnly && !heavy && targetId===player.counterAgainst && now<player.counterUntil;
    player.counterUntil=0;
    const windup=punchWindup(style,counter);
    const heading=Number.isFinite(aim) ? aim%(2*Math.PI) : player.heading;
    player.punchAt=now+punchDuration(style,counter);
    if (player.seq===player.receivedSeq) player.heading=heading;
    player.strike={heading,at:now+windup,counter,after:player.receivedSeq,action,heavy,npcOnly};
    player.heavyCommit=heavy ? {heading,after:player.receivedSeq,heavy} : undefined;
    broadcastCombat(player,{t:'punch',attacker:player.id,heading,left:left===true,character:player.character,
      counter:counter||undefined,action,heavy:heavy||undefined,target:heavy ? targetId : undefined});
  }

  function landPunch(player,target,{at:now,heading,guard},{counter,action,heavy}) {
    const style=meleeStyle(player.character,heavy);
    const guarded=blocksMelee(guard,heading);
    const blocked=guarded && !heavy;
    const guardBroken=guarded && heavy;
    const down=!blocked && takeMeleeHit(target,now,heavy,guardBroken);
    const force=blocked ? style.force*.24 : punchForce(style,counter);
    const retaliation=player.provokedBy===target.id && now<player.provokedUntil;
    const instigator=retaliation ? target : player;
    const defender=retaliation ? player : target;
    defender.provokedBy=instigator.id;
    defender.provokedUntil=now+fightTimeout;
    if (blocked) {
      player.punchAt+=blockedRecovery;
      target.counterAgainst=player.id;
      target.counterUntil=now+counterWindow;
    } else {
      target.strike=undefined;
      target.counterUntil=0;
      if (guardBroken) player.punchAt=now+guardBreakRecovery;
      target.staggerUntil=now+hitStagger(heavy,guardBroken);
      target.vx=target.vz=target.speed=0;
    }
    pushMelee(target,heading,force,down);
    if (!blocked && !player.police && !target.police) {
      instigator.police=dispatchPolice(instigator,now,streetBlocked);
      if (instigator.police) send(instigator.ws,{t:'notice',message:'Police are responding.'});
    }
    const sentAt=clock();
    broadcastCombat(player,{t:'impact',attacker:player.id,target:target.id,down,heading,force,action,
      age:Math.max(0,sentAt-now)||undefined,recovery:blocked||guardBroken ? Math.max(0,player.punchAt-sentAt) : undefined,
      blocked:blocked||undefined,counter:!blocked&&counter||undefined,heavy:heavy||undefined,guardBroken:guardBroken||undefined});
  }

  function addBody(body) {
    const key = keyFor(body.x,body.z);
    if (!buckets.has(key)) buckets.set(key,new Set());
    buckets.get(key).add(body);
  }

  function rebuild() {
    buckets.clear();
    for (const car of vehicles.values()) addBody(car);
    if (transit) for (const body of transit.bodies.values()) addBody(body);
  }

  function* nearbyBodies(x,z,except) {
    const ix = Math.floor(x/50), iz = Math.floor(z/50);
    for (let a=ix-1;a<=ix+1;a++) for (let b=iz-1;b<=iz+1;b++) {
      for (const body of buckets.get(`${a},${b}`) ?? []) {
        if (body !== except && body.active !== false) yield body.collider;
      }
    }
  }

  function carCollision(x,z,radius,except,pose = except,onFoot = false) {
    let y;
    for (const collider of nearbyBodies(x,z,except)) {
      if (collider.distance(x,z)>=radius) continue;
      if (!pose) return collider;
      y ??= vehicleY({...pose,x,z},onFoot);
      const other=collider.body;
      if (y<other.y+other.height && other.y<y+(pose.height ?? (onFoot ? 1.8 : 1.5))) return collider;
    }
  }

  function bodyContact(car, pose) {
    return vehicleContact({ ...car, ...pose }, nearbyBodies(pose.x,pose.z,car), vehicleY);
  }

  function drive(car,input) {
    simulateDrive(car,car.dynamics,input,(x,z,r)=>map.collide(x,z,r,car.deck),vehicleSpecs(car.model).drive,car.grade,
      (x,z,heading)=>bodyContact(car,{x,z,heading}));
    Object.assign(car,placement(car));
    car.grade=gradeAtCar(car);
  }

  function moveTraffic(car, to, teleport) {
    const destination=teleport ? {...to,...placement(to)} : to;
    if (teleport ? bodyContact(car,destination) :
        sweepVehicle(car,to,pose=>bodyContact(car,pose)).contact) return false;
    Object.assign(car,destination);
    if (teleport) {
      car.epoch=(car.epoch ?? 0)+1;
      addBody(car);
    } else Object.assign(car,placement(car));
    return true;
  }

  function updateTransit(now, walkers) {
    const place=map.transitSurface ?? (pose=>placement(pose));
    const observers = walkers.filter(player=>player.ws).map(point);
    const feet = walkers.filter(player=>!player.car && player.ws).map(player=>({
      x:player.x,z:player.z,heading:player.heading,y:player.y,width:.62,length:.62,height:1.8,
    }));
    const overlaps = (pose,body) => vehicleContact(pose,nearbyBodies(pose.x,pose.z,body),()=>pose.y) ||
      feet.find(foot=>Math.hypot(foot.x-pose.x,foot.z-pose.z)<pose.length/2+1 && vehicleSeparation(pose,foot).gap<0);
    transit.update(now,observers,place,overlaps,(body,to)=>{
      const result=sweepVehicle(body,to,pose=>{
        const candidate={...body,...pose};
        return overlaps(Object.assign(candidate,place(candidate)),body);
      });
      const collider=result.contact?.collider;
      const car=collider?.body;
      Object.assign(body,result.pose);
      Object.assign(body,place(body));
      if (car && body.contact!==collider) {
        if (car.owner) {
          // Query from the car's side to put torque on the face the bus actually touched.
          const contact=vehicleSeparation(car,body);
          if (Number.isFinite(contact.gap)) impactFromTransit(car,body.collider,contact);
        } else collider.push?.();
      }
      body.contact=collider;
      return result;
    },addBody);
  }

  function occupied(x,z,radius,pose,except,onFoot = false) {
    if (carCollision(x,z,radius,except,pose,onFoot)) return true;
    for (const player of players.values()) {
      if (player !== except && !player.car && (player.deck===true)===(pose?.deck===true) &&
          Math.hypot(player.x-x,player.z-z)<radius+.42) return true;
    }
    return false;
  }

  function createCar(player, location) {
    const model = player.model;
    const spec = vehicleSpecs(model);
    const car = { ...location, width:spec.width,length:spec.length,height:spec.height,id:id++, owner:player.id, model, driver:0, passenger:0, dynamics:makeDriveState() };
    Object.assign(car,placement(car));
    car.grade = gradeAtCar(car);
    car.collider = vehicleBodyCollider('vehicle',car);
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
    const car = vehicles.get(player.ownedCar);
    const model=garage.includes(requestedModel)?requestedModel:player.model;
    if (player.car) {
      if (car?.id!==player.car || car.driver!==player.id) return fail(player.ws,'Step out to call your own car.');
      if (!canStepOutOfCar(car.dynamics)) return fail(player.ws,'Stop your car before switching models.');
      if (car.model===model) return fail(player.ws,'You are already driving this car.');
      const {width,length,height}=vehicleSpecs(model);
      if (!map.canPlace(car,false,(x,z,r,pose)=>occupied(x,z,r,pose,car)) || bodyContact(car,{...car,width,length,height})) {
        return fail(player.ws,'Park in a clear space to change cars.');
      }
      stopHorn(player);
      Object.assign(car,{model,width,length,height,dynamics:makeDriveState()});
      Object.assign(player,{model,speed:0,vx:0,vz:0,seq:player.receivedSeq});
      player.inputs.length=0;
      send(player.ws,{t:'position',own:own(player)});
      send(player.ws,{t:'notice',action:'car',message:`Now driving ${vehicleSpecs(model).name}.`});
      return;
    }
    if (car?.driver || car?.passenger) return fail(player.ws,'Someone is using your car.');
    if (car && car.model===model && (car.deck===true)===(player.deck===true) && meters(car,player)<9) {
      return fail(player.ws,'Your car is already nearby.');
    }
    const location = map.spawnNear(player.x,player.z,false,(x,z,r,pose)=>occupied(x,z,r,pose,car),45,player.deck);
    if (!location) return fail(player.ws,'Walk closer to a clear curb.');
    if (car) vehicles.delete(car.id);
    player.model=model;
    const newCar = createCar(player,location);
    send(player.ws,{t:'position',own:own(player)});
    send(player.ws,{t:'notice',action:'car',message:`${vehicleSpecs(newCar.model).name} is at the curb.`});
  }

  function stopHorn(player) {
    const horn = player.horn;
    if (!horn) return;
    player.horn = undefined;
    for (const ws of horn.listeners) send(ws, { t:'horn', car:horn.car, held:false });
  }

  function hearHorn(horn,car,listener,distance) {
    if (distance < 55) {
      if (horn.listeners.has(listener.ws)) return;
      horn.listeners.add(listener.ws);
      send(listener.ws, { t:'horn', car:car.id, held:true, model:car.model, x:car.x, z:car.z, inside:listener.car===car.id });
    } else if (horn.listeners.delete(listener.ws)) {
      send(listener.ws, {t:'horn', car:car.id, held:false});
    }
  }

  function setHorn(player, message) {
    if (message.held === false) {
      if (player.horn?.car === message.car) stopHorn(player);
      return;
    }
    const car = vehicles.get(player.car);
    if (message.held !== true || car?.driver !== player.id || message.car !== car.id || player.horn) return;
    player.horn = { car:car.id, listeners:new Set(), until:clock()+hornLease };
    for (const listener of players.values()) {
      if (listener !== player && listener.ws) hearHorn(player.horn,car,listener,meters(car,point(listener)));
    }
  }

  function welcome(player,ws,meeting) {
    stopHorn(player);
    if (player.ws && player.ws !== ws) player.ws.close(4001,'Session resumed');
    player.ws = ws;
    player.until = Infinity;
    player.inputs.length = 0;
    player.guardUntil=0;
    player.counterUntil=0;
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
    invites.set(key,{ sender:player.id,name:player.name, point:{x:body.x,z:body.z,deck:body.deck},expires });
    player.invite=key;
    send(player.ws,{t:'invite-created',key,expires});
  }

  function revokeInvite(player) {
    if (player.invite) invites.delete(player.invite);
    player.invite=undefined;
    send(player.ws,{ t:'invite-revoked' });
  }

  function footPlace(anchor,nearSender) {
    const reserved=(x,z,r,pose)=>occupied(x,z,r,pose,undefined,true);
    if (nearSender) {
      for (const radius of [1.7,2.5,3.3,4.8]) {
        for (let angle=0;angle<Math.PI*2;angle+=Math.PI/4) {
          const x=anchor.x+Math.sin(angle)*radius,z=anchor.z+Math.cos(angle)*radius;
          const activeLane=map.roadsAt(x,z).some(road=>!road.foot&&roadDistance(road,x,z)<road.width/2+.45);
          const foot={x,z,heading:Math.atan2(anchor.x-x,anchor.z-z),deck:anchor.deck};
          if (!activeLane && map.canPlace(foot,true,reserved)) return foot;
        }
      }
    }
    return map.spawnNear(anchor.x,anchor.z,true,reserved,80,anchor.deck);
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
      foot=footPlace(anchor,false)??map.spawnNear(anchor.x,anchor.z,true,(x,z,r,pose)=>occupied(x,z,r,pose,undefined,true),210);
      if (!foot && anchor===start) {
        for (const other of districts.values()) {
          foot=footPlace(other,false);
          if (foot) break;
        }
      }
    }
    if (!foot) return fail(ws,'The meeting point is crowded. Try again shortly.','spawn');
    const character = validCharacter(message.character) ? message.character : undefined;
    const player = { ...foot,id:id++,name,character,model,invitedBy:meeting?.player,ownedCar:0,car:0,role:'foot',vx:0,vz:0,speed:0,
      inputs:[],seq:0,receivedSeq:0,until:Infinity,secret:token() };
    Object.assign(player,placement(player,true));
    players.set(player.id,player);
    sessions.set(player.secret,player);
    if (!invited) {
      const parking = map.spawnNear(foot.x,foot.z,false,occupied,45);
      if (parking) createCar(player,parking);
    }
    stats.joins++;
    welcome(player,ws,meeting);
    if (host) send(host,{t:'notice',message:`${player.name} joined your invite and is nearby.`});
  }

  function seat(player,message) {
    const now=clock();
    if (now<(player.downUntil??0) || (player.heavyCommit && now<player.punchAt)) return;
    const current = vehicles.get(player.car);
    if (current) {
      if (!canStepOutOfCar(current.dynamics)) {
        return fail(player.ws,'Stop the car to get out.');
      }
      let stop;
      const side = player.role === 'driver' ? 1 : -1;
      for (const [lateral,along] of [[side*1.43,0],[-side*1.43,0],[side*1.9,0],[-side*1.9,0],[0,-2.28],[0,2.28]]) {
        const { x,z,heading } = current;
        const point = {x:x+Math.cos(heading)*lateral+Math.sin(heading)*along,
          z:z-Math.sin(heading)*lateral+Math.cos(heading)*along,heading,deck:current.deck};
        if (map.canPlace(point,true,(a,b,r,pose)=>occupied(a,b,r,pose,player,true))) { stop=point; break; }
      }
      if (!stop) return fail(player.ws,'Leave more room beside the car.');
      stopHorn(player);
      current[player.role] = 0;
      Object.assign(player,stop,placement(stop,true),{car:0,role:'foot',vx:0,vz:0,speed:0});
    } else {
      const inReach = car => car?.owner && (car.deck===true)===(player.deck===true) && meters(car,player)<=boardingDistance;
      const seatRole = car => message.role === 'passenger' || car.owner!==player.id || car.driver ? 'passenger' : 'driver';
      let car = vehicles.get(message.car);
      if (!message.car) {
        const nearby = [...vehicles.values()].filter(inReach).sort((a,b)=>meters(a,player)-meters(b,player));
        const available = nearby.filter(candidate=>Math.abs(candidate.dynamics.speed)<=.75 && !candidate[seatRole(candidate)]);
        const hostCar = players.get(player.invitedBy)?.car;
        car = available.find(candidate=>candidate.id===hostCar) ??
          (message.preferOwned ? available.find(candidate=>candidate.id===player.ownedCar) : undefined) ??
          available[0] ?? nearby[0];
      }
      if (!inReach(car)) return fail(player.ws,'Move closer to a car.');
      if (Math.abs(car.dynamics.speed)>.75) return fail(player.ws,'Wait for the car to stop.');
      const role = seatRole(car);
      if (car[role]) return fail(player.ws,'That seat is taken.');
      car[role] = player.id;
      Object.assign(player,{car:car.id,role,vx:0,vz:0,speed:0,kickX:0,kickZ:0,strike:undefined,heavyCommit:undefined});
    }
    player.inputs.length = 0;
    player.seq = player.receivedSeq;
    send(player.ws,{t:'position',own:own(player)});
  }

  function copyInput(player,input,npcHit) {
    if (!Array.isArray(input) || (input.length!==6 && input.length!==7) || !input.every(Number.isFinite)) return;
    const [seq,throttle,steering,brake,x,z,aim] = input;
    if (!Number.isSafeInteger(seq) || seq<=player.receivedSeq || seq>player.receivedSeq+200) return;
    const {heading,kind}=npcHit ?? {};
    // Ambient NPCs exist on the client. A contact can only spend this player's idle foot step.
    const contact=!player.car && !throttle && !steering && !brake && !x && !z && aim===undefined &&
      Number.isFinite(heading) && (kind==='quick' || kind==='heavy' || kind==='break')
      ? {heading:heading%(2*Math.PI),kind} : undefined;
    if (player.inputs.length>=12) return;
    const n = Math.max(1,Math.hypot(x,z));
    const clamp = value => Math.max(-1,Math.min(1,value));
    player.receivedSeq = seq;
    const command=[seq,clamp(throttle),clamp(steering),brake>0?1:0,x/n,z/n];
    if (aim!==undefined) command.push(aim%(2*Math.PI));
    player.inputs.push({command,npcHit:contact});
    return true;
  }

  function own(player) {
    const car=vehicles.get(player.car);
    const body=car??player;
    const now=clock();
    return { x:q(body.x,1000),z:q(body.z,1000),h:q(body.heading,10000),car:player.car,owned:player.ownedCar,
      role:player.role,model:car?.model??player.model,garageModel:player.model,ack:player.seq,speed:q(player.speed,100),vx:q(player.vx,1000),vz:q(player.vz,1000),
      drive: car ? packDrive(car.dynamics) : null,y:q(body.y,1000),grade: car?.grade || undefined,deck: body.deck,...activities.extras(player),
      down:downRemaining(player,now),stagger:player.staggerUntil>now || undefined,
      kick:player.kickX || player.kickZ ? [q(player.kickX,1000),q(player.kickZ,1000)] : undefined,
      police:player.police && (player.police.warned ? 'warning' : 'responding') };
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
    if (message.t==='input') {
      if (copyInput(player,message.input,message.npcHit) && player.horn && message.horn===player.horn.car) {
        player.horn.until=clock()+hornLease;
      }
    }
    else if (message.t==='horn') setHorn(player,message);
    else if (message.t==='ping' && Number.isFinite(message.at)) send(ws,{t:'pong',at:message.at});
    else if (message.t==='leave') {
      release(player);
      ws.close(1000,'Left city');
    } else if (typeof message.t==='string' && message.t.length<32) {
      player.lastActions ??= new Map();
      const cooldown = message.t==='seat' ? 50 : 180;
      if (clock()-(player.lastActions.get(message.t)??-Infinity)<cooldown) return;
      if (player.lastActions.size>45) player.lastActions.clear();
      player.lastActions.set(message.t,clock());
      if (message.t==='seat') seat(player,message);
      else if (message.t==='car') callCar(player,message.model);
      else if (message.t==='invite') issueInvite(player);
      else if (message.t==='invite-revoke') revokeInvite(player);
      else if (message.t==='remark') sayRemark(player,message.index);
      else if (message.t==='punch') punch(player,message.target,message.heading,message.left,
        Number.isSafeInteger(message.action) ? message.action : undefined,message.heavy===true,message.npcOnly===true);
      else activities.handle(player,message);
    }
  }

  function release(player) {
    stopHorn(player);
    const car=vehicles.get(player.car);
    if (car) car[player.role]=0;
    const owned=vehicles.get(player.ownedCar);
    if (owned && !owned.driver && !owned.passenger) vehicles.delete(owned.id);
    players.delete(player.id);
    sessions.delete(player.secret);
    rebuild();
  }

  function close(ws) {
    for (const p of players.values()) p.horn?.listeners.delete(ws);
    const player=ws.player;
    if (!player || player.ws!==ws || !players.has(player.id)) return;
    stats.disconnects++;
    stopHorn(player);
    player.ws=null;
    player.strike=undefined;
    player.heavyCommit=undefined;
    player.guardUntil=0;
    player.counterUntil=0;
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
    const cityBlocked=(x,z,r,car)=>map.collide(x,z,r,car?.deck)??carCollision(x,z,r,car);
    const walkers=[...players.values()];
    if (transit && (walkers.length || transit.bodies.size)) updateTransit(now,walkers);
    traffic.update(cityBlocked,walkers,moveTraffic);
    if (traffic.outer) {
      const feet=walkers.filter(p=>!p.car);
      const outerBlocked=(x,z,r,car)=>cityBlocked(x,z,r,car) ||
        feet.some(p=>(p.deck===true)===(car?.deck===true) && (p.x-x)**2+(p.z-z)**2<(r+.42)**2);
      if (step%6===0) {
        const anchors=walkers.filter(p=>p.ws).map(p=>{
          const body=point(p);
          return {x:body.x,z:body.z,heading:body.heading,speed:body.dynamics?.speed??0};
        });
        if (traffic.outer.refresh(anchors,outerBlocked,vehicles)) rebuild();
      }
      traffic.outer.update(outerBlocked,moveTraffic);
    }
    for (const p of players.values()) {
      if (p.horn && now >= p.horn.until) stopHorn(p);
      const {command,npcHit}=p.inputs.shift() ?? {};
      if (command) {
        p.seq=command[0];
        p.guardAim=command[6];
        p.guardUntil=p.guardAim===undefined ? 0 : now+180;
      }
      if (p.role==='driver') {
        const car=vehicles.get(p.car);
        // An empty queue while connected does not mean the driver released the brake.
        const input = p.ws ? command : idleInput;
        drive(car,input);
      } else if (!p.car) {
        let recoil;
        if (npcHit && canPunch(p,now) && now>=(p.npcDamage?.downUntil??0) &&
            now-(p.npcDamage?.lastHit??-Infinity)>=180) {
          p.npcDamage ??= {};
          const down=takeMeleeHit(p.npcDamage,now,npcHit.kind!=='quick',npcHit.kind==='break');
          recoil={...npcHit,down};
        }
        const commit=p.heavyCommit ?? p.strike;
        const movesCommitted=commit && now<(commit.heavy ? p.punchAt : commit.at) &&
          (!command || command[0]>commit.after) && canPunch(p,now);
        const walkBlocked=(x,z,r)=>map.collide(x,z,r,p.deck,true)??carCollision(x,z,r,undefined,p,true);
        simulateWalk(p,command??idleInput,walkBlocked,now<(p.downUntil??0) || now<(p.staggerUntil??0),
          guardHeading(p,now),movesCommitted ? commit.heading : undefined,commit?.heavy,recoil);
        Object.assign(p,placement(p,true));
      }
      if (p.police) {
        const wasWarned=p.police.warned;
        if (!p.ws || !advancePolice(p.police,!p.car && p,now,motionStep,streetBlocked)) p.police=undefined;
        else if (!wasWarned && p.police.warned) send(p.ws,{t:'notice',message:policeWarning});
      }
    }
    let contacts;
    for (const p of players.values()) {
      if (!p.strike) continue;
      const {at,action,npcOnly}=p.strike;
      const active=canPunch(p,now);
      const contact=active && !npcOnly && sampleMeleeTargets(p.strike,now,p,meleeDefenders(p,now),streetBlocked);
      if (contact) {
        (contacts??=[]).push([p,contact.target,contact.impact,p.strike]);
        p.strike=undefined;
      } else if (!active || now>=at+(npcOnly ? 0 : meleeActiveTime)) {
        p.strike=undefined;
        if (active && !npcOnly) send(p.ws,{t:'miss',action});
      }
    }
    // Contacts at the same time can trade, even if an earlier contact was reconstructed this tick.
    contacts?.sort(([, , a],[, , b])=>a.at-b.at);
    if (contacts) for (const [attacker,target,impact,strike] of contacts) {
      if (impact.at>=(target.downUntil??0) &&
          (impact.at>=(attacker.staggerUntil??0) || impact.at===attacker.lastHit)) landPunch(attacker,target,impact,strike);
    }
    for (const car of vehicles.values()) {
      if (car.owner && !car.driver && (car.dynamics.speed || car.dynamics.brakeLights ||
        Math.hypot(car.dynamics.kickX,car.dynamics.kickZ)>.03)) {
        drive(car,idleInput);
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
      const nearP=[],nearV=[],nearPolice=[],far=new Map();
      // The city has one population. Each client gets a bounded street view and a low-rate city overview.
      for (const row of playersRows) {
        const officer=row.p.police;
        if (officer && meters(anchor,officer)<32) nearPolice.push([row.p.id,officer]);
        if (row.p===p) continue;
        const d=meters(anchor,row.body);
        if (row.p.horn) hearHorn(row.p.horn,row.body,p,d);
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
        const guarding=guardHeading(p,now)!==undefined;
        if (down || guarding) row.push(down);
        if (guarding) row.push(true);
        if (body.deck !== undefined) row[9]=body.deck;
        return row;
      };
      const encodeCar=( [, car])=>{
        const { steer, brakeLights, pitch, roll } = car.dynamics;
        const row = [car.id,q(car.x,10),q(car.z,10),q(car.heading),q(car.dynamics.speed,10),car.model,
          car.driver,car.passenger,car.owner,players.get(car.owner)?.paint?meetPaint:null];
        row.push(car.owner ? [q(steer,1000),brakeLights,q(pitch,1000),q(roll,1000)] : null,q(car.y,1000),car.epoch);
        if (car.deck !== undefined) row[13]=car.deck;
        return row;
      };
      nearPolice.sort(([a,first],[b,second])=>(a===p.id?-1:meters(anchor,first))-(b===p.id?-1:meters(anchor,second)));
      const officers=nearPolice.length ? nearPolice.slice(0,6).map(([pid,officer])=>
        [pid,q(officer.x,10),q(officer.z,10),q(officer.heading),officer.speed,officer.warned]) : undefined;
      const publicTransport=transit?.snapshot(anchor);
      if (publicTransport) publicTransport.vehicles=publicTransport.vehicles.map(body=>{
        const row=[body.id,q(body.x,1000),q(body.z,1000),q(body.heading,10000),q(body.speed,100),body.type,body.line,body.destination,q(body.y,1000),body.epoch];
        if (body.model !== undefined) row.push(body.model,q(body.bend ?? 0,10000));
        return row;
      });
      send(p.ws,{ t:'state',tick:step,own:own(p),players:focusP.map(encodePlayer),cars:focusV.map(encodeCar),transit:publicTransport,
        distant:overview?[distantP.map(encodePlayer),distantV.map(encodeCar)]:undefined,
        far:overview?[...far.values()]:undefined,names,police:officers });
      stats.snapshots++;
    }
  }

  return { receive,close,tick,capacity,setRoadworks:roadworks=>traffic.setRoadworks?.(roadworks),
    stats:()=>({ ...stats,tick:step,active:[...players.values()].filter(p=>p.ws).length,
    reserved:players.size,vehicles:vehicles.size,rssMb:Math.round(process.memoryUsage.rss()/1e6),tickMs:summary(ticks),samples:tickSamples.slice(-360) }) };
}

export function metricsAllowed(request,secret,dev) {
  if (!secret) return dev;
  const expected=Buffer.from(`Bearer ${secret}`);
  const supplied=Buffer.from(request.headers.authorization??'');
  return expected.length===supplied.length && timingSafeEqual(expected,supplied);
}
