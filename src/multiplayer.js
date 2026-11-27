import * as THREE from 'three';
import { sourcedCar } from './asset-models.js';
import { buildClassicCar, classicPaint } from './classic-cars.js';
import { addSerbianPlates, trafficRegistration } from './license-plates.js';
import { makePedestrian } from './actors.js';
import { makePlayerAvatar } from './player-avatars.js';
import { validCharacter } from './player-identity.js';
import { fleetVariants } from './traffic-routes.js';
import { vehicleCollider } from './collision-shapes.js';
import { angleDelta } from './driving.js';
import { makeDriveState, motionStep, simulateDrive, simulateWalk } from './multiplayer-motion.js';
import { garage, vehicleSpecs } from './vehicles.js';
import { courierPickup, courierHandoff, usceMeet, checkpointRun, zemunCafe, rainStop } from './shared-places.js';

const resumeKey = 'belgrade-multiplayer-session';
const resumeProfileKey = 'belgrade-multiplayer-profile-name';
const interpolation = .12;
const lerp = THREE.MathUtils.lerp;
const get = id => document.getElementById(id);
function saved(key, value) {
  try {
    if (value === undefined) return sessionStorage.getItem(key);
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch { /* Private browsing can block persistence. */ }
}

function endpoint() {
  const configured = import.meta.env.VITE_CITY_WS_URL;
  if (configured) return configured;
  if (!import.meta.env.DEV) return null;
  return new URL('/city-ws', location.href.replace(/^http/,'ws')).href;
}

const fromOwn = own => ({ x:own.x, z:own.z, heading:own.h, vx:own.vx, vz:own.vz, speed:own.speed??0 });

export function createMultiplayer({ scene, assets, profile, terrain, ground, staticCollision, arrive, facePlayer, solo, pauseInput, notice, routeTo }) {
  const dialog = get('multiplayer');
  const form = get('mp-join');
  const status = get('mp-status');
  const member = get('mp-member');
  const badge = get('mp-network');
  const names = new Map();
  const characters = new Map();
  const cars = new Map();
  const people = new Map();
  const farCars = new Map(), farPeople = new Map();
  const labels = get('mp-labels');
  const sharedActors=new Map();
  const invite = new URL(location.href).searchParams.get('invite');
  const sharing = get('mp-sharing');
  const original = get('mp-original');
  const inviter = get('mp-inviter');
  get('mp-name').value = profile.name;
  get('mp-district').hidden=get('mp-district-label').hidden=Boolean(invite);
  for(const model of garage) get('mp-model').add(new Option(vehicleSpecs(model).name,model));
  const riderAssets = [assets.walker,assets.neighbor,assets.local,assets.commuter,assets.rade];
  const telemetry = { frames:0,frameMs:[],corrections:[],rtt:[],bytes:0,reconnects:0 };
  let socket, retry, session, id, own, predicted, driving;
  let shareMode=false, inviteKey, joined=false, loading=false, online=false;
  let faceOnArrival=false;
  let epoch=0;
  let seq=0, elapsed=0, retries=0, lastPing=0;
  let pending=[];
  const bias={ x:0,z:0 };
  let far=[];
  let lastFrame, bulletinAt=0, bulletinPending;
  let size=0;
  let capacity=100;

  function report(text) { status.textContent=text; }
  function renderJob() {
    const job=own?.job;
    const run=own?.run;
    get('mp-paint').hidden=!own?.reward;
    get('mp-meet-route').textContent=run && !run.done?'Route to next checkpoint':'Route to Ušće';
    get('mp-meet-status').textContent=run?.done?'You can now paint your car Ušće steel blue.':
      run? `Checkpoint ${Math.min(run.leg+1,checkpointRun.length)}/${checkpointRun.length}`
      : 'Finish the riverside checkpoint run to earn Ušće steel blue for your car.';
    get('mp-swap').hidden=own?.role==='foot';
    get('mp-job-start').hidden=Boolean(job && job.stage!=='done');
    get('mp-job-route').textContent=job?.stage==='delivery'?(job.runner?'Share route to Zemun':'Route to Zemun'):'Route to pickup';
    get('mp-job-status').textContent=job?.stage==='done'?'Mile got his thermos.':
      job? `${job.runner?'Navigator':'Driver'} with ${job.partner} · ${job.stage==='delivery'?'Deliver to Mile':'Collect from Vera'}`
      : 'Bring Mile his coffee on the Zemun quay. Pick up Vera’s thermos in Dorćol and travel with a friend.';
  }
  function renderStatus() {
    renderJob();
    form.hidden=joined;
    member.hidden=!joined || shareMode;
    sharing.hidden=!joined || !shareMode;
    get('mp-car-call').hidden=own?.role!=='foot';
    badge.hidden=!joined;
    badge.textContent=online ? `Together · ${size}/${capacity}` : 'Reconnecting…';
    get('mp-count').textContent=online ? `${size} of ${capacity} in Belgrade` : 'Reconnecting to Belgrade';
  }
  function send(value) {
    if (socket?.readyState!==WebSocket.OPEN) return false;
    socket.send(JSON.stringify(value));
    return true;
  }
  function open(share=false) {
    shareMode=share && joined;
    renderStatus();
    if (shareMode && !inviteKey) send({t:'invite'});
    if (joined && !shareMode) void refreshBulletin();
    if (get('phone').open) get('phone').close();
    pauseInput();
    if (!dialog.open) dialog.showModal();
  }
  get('phone-multiplayer').addEventListener('click',()=>open());
  get('phone-share-location').addEventListener('click',()=>{
    open(true);
    if (!joined) report('Join the shared city to share your location.');
  });
  get('mp-copy').addEventListener('click',async()=>{
    if (!inviteKey) return send({t:'invite'});
    const field=get('mp-link');
    try {
      await navigator.clipboard.writeText(field.value);
      report('Invite copied. Send it to a friend so they can join you.');
    } catch {
      field.focus();
      field.select();
      report('Select and copy this invite link.');
    }
  });
  get('mp-revoke').addEventListener('click',()=>send({t:'invite-revoke'}));
  get('close-multiplayer').addEventListener('click',()=>dialog.close());
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if (loading || socket?.readyState===WebSocket.CONNECTING) return;
    connect({ t:'hello',name:get('mp-name').value,character:profile.character,model:get('mp-model').value,district:get('mp-district').value,invite,offline:original.checked });
  });
  get('mp-swap').addEventListener('click',()=>{if(send({t:'swap-seats'})) dialog.close();});
  get('mp-job-start').addEventListener('click',()=>{if(send({t:'courier-start'})) dialog.close();});
  get('mp-job-route').addEventListener('click',()=>{
    const job=own?.job;
    if(job?.runner && job.stage!=='done') send({t:'courier-guide'});
    void pinRoute(job?.stage==='delivery'?courierHandoff:courierPickup);
  });
  async function pinRoute(place) {
    report(`Finding your route to ${place.name}…`);
    try {
      await routeTo(place);
      dialog.close();
      report('');
    } catch (error) { report(error.message); }
  }
  for(const [button,type] of [
    ['mp-inspect','meet-inspect'],['mp-convoy','convoy'],['mp-paint','meet-paint'],
    ['mp-coffee','cafe-meet'],['mp-rain','rain-start'],
  ]) get(button).addEventListener('click',()=>{if(send({t:type})) dialog.close();});
  get('mp-meet-route').addEventListener('click',()=>pinRoute(own?.run && !own.run.done?checkpointRun[own.run.leg]:usceMeet));
  get('mp-cafe-route').addEventListener('click',()=>pinRoute(zemunCafe));

  async function refreshBulletin() {
    const bulletin=get('mp-bulletin');
    if(bulletinPending || Date.now()<bulletinAt) return;
    bulletin.textContent='Checking current conditions for jobs near you…';
    bulletinAt=Date.now()+45_000;
    const request=async path=>{
      try {
        const response=await fetch(path,{signal:AbortSignal.timeout(8000)});
        if(response.ok) return response.json();
      } catch { /* Show the feed as unavailable. */ }
    };
    bulletinPending=Promise.all([request('/api/weather-bulletin'),request('/api/city-events')]);
    const [weather,events]=await bulletinPending;
    bulletinPending=undefined;
    bulletin.replaceChildren();
    const line=text=>{
      const row=document.createElement('p');
      row.textContent=text;
      bulletin.append(row);
      return row;
    };
    line(weather?.status==='live'?`Open-Meteo · ${Math.round(weather.temperature)}°C · ${weather.rain.toFixed(1)} mm/h`:
      weather?.status==='stale'?'Weather · last report is stale':'Weather unavailable');
    const state=events?.statuses?.traffic;
    line(state==='live'?'Current transit changes':state==='cached'?'Last available transit changes':'Transit changes unavailable');
    for(const event of events?.events?.filter(item=>item.kind==='traffic'&&item.playable).slice(0,3)??[]) {
      const row=line('');
      const link=document.createElement('a');
      link.href=event.url;
      link.rel='noopener noreferrer';
      link.target='_blank';
      link.textContent=event.title;
      row.append(link);
    }
    get('mp-rain').hidden=!weather?.wetJob || own?.rain==='pickup';
  }
  get('mp-car-call').addEventListener('click',()=>{ if(send({t:'car'})) dialog.close(); });
  get('mp-leave').addEventListener('click',()=>{
    send({t:'leave'});
    leave();
    dialog.close();
  });
  dialog.addEventListener('close',()=>{get('world').focus({preventScroll:true});});

  function leave() {
    const wasJoined=joined;
    epoch++;
    clearTimeout(retry);
    socket?.close();
    socket=undefined;
    session=id=own=predicted=driving=inviteKey=undefined;
    get('mp-link').value='';
    joined=loading=online=false;
    faceOnArrival=false;
    pending=[];
    saved(resumeKey,null);
    saved(resumeProfileKey,null);
    for (const car of cars.values()) car.visual.car.removeFromParent();
    for (const person of people.values()) {
      person.actor.pedestrian.removeFromParent();
      person.label.remove();
    }
    cars.clear();people.clear();farCars.clear();farPeople.clear();
    for(const actor of sharedActors.values()) {
      actor.pedestrian.removeFromParent();
      actor.label.remove();
    }
    sharedActors.clear();
    renderStatus();
    if (wasJoined) solo();
  }

  function resumeHello(resume) {
    return { t:'hello', resume, character:profile.character,
      name:saved(resumeProfileKey) === profile.name ? undefined : profile.name };
  }

  function connect(hello) {
    const url=endpoint();
    if (!url) return report('The shared city server is unavailable.');
    clearTimeout(retry);
    if (!joined) report('Connecting to Belgrade…');
    const attempt=++epoch;
    socket?.close();
    const ws=new WebSocket(url);
    socket=ws;
    ws.addEventListener('open',()=>{ if(epoch===attempt) send(hello); });
    ws.addEventListener('message',event=>{
      if (epoch!==attempt) return;
      telemetry.bytes+=event.data.length;
      let message;
      try { message=JSON.parse(event.data); } catch { return; }
      if (message.t==='welcome') void enter(message,attempt);
      else if (message.t==='state' && joined) snapshot(message);
      else if (message.t==='position' && joined) reconcile(message.own,true);
      else if (message.t==='notice') { report(message.message); notice(message.message); }
      else if (message.t==='invite-preview') {
        inviter.hidden=false;
        inviter.textContent=message.offline?`${message.name} is offline.`:`${message.name} invited you to Belgrade.`;
        get('mp-offline').hidden=!message.offline;
        original.required=message.offline;
        form.querySelector('button').disabled=false;
        report(message.offline?'Confirm the original meeting point to join.':'');
      } else if (message.t==='invite-created') {
        inviteKey=message.key;
        const url=new URL(location.href);
        url.pathname=new URL('join',new URL(import.meta.env.BASE_URL,location.origin)).pathname;
        url.search='';
        url.hash='';
        url.searchParams.set('invite',inviteKey);
        get('mp-link').value=url.href;
        report('Friends can join you with this link for the next 30 minutes.');
      } else if (message.t==='invite-revoked') {
        inviteKey=undefined;
        get('mp-link').value='';
        report('This link no longer lets friends join you.');
      } else if (message.t==='pong') collect(telemetry.rtt,performance.now()-message.at);
      else if (message.t==='error') {
        if (message.code==='session') {
          leave();
          open();
        }
        report(message.message);
        if (message.code==='invite-expired' || message.code==='invite-invalid') form.querySelector('button').disabled=true;
        if (joined) notice(message.message);
        else {
          if (message.code==='invite-invalid' || message.code==='invite-expired') report(message.message);
          ws.close();
        }
      }
    });
    ws.addEventListener('close',event=>{
      if (epoch!==attempt) return;
      online=false;
      if (session && event.code!==4001) {
        renderStatus();
        const wait=Math.min(6000,400*2**retries++);
        retry=setTimeout(()=>connect(resumeHello(session)),wait);
      } else if (event.code===4001) {
        leave();
        report('This session moved to another tab.');
        open();
      } else if (status.textContent==='Connecting to Belgrade…') report('Could not reach the shared city. Try again.');
    });
  }

  async function enter(message,attempt) {
    const wasJoined=joined;
    id=message.id;
    session=message.resume;
    capacity=message.capacity;
    loading=true;
    if (!wasJoined) report('Loading your street…');
    try {
      if (!wasJoined) await arrive(message.own,()=>epoch===attempt);
      if(epoch!==attempt) return;
      joined=online=true;
      faceOnArrival=!wasJoined && message.own.role==='foot';
      saved(resumeKey,session);
      saved(resumeProfileKey,profile.name);
      if (wasJoined) telemetry.reconnects++;
      retries=0;
      roster(message.names);
      reconcile(message.own,true);
      renderStatus();
      report('');
      dialog.close();
    } catch {
      send({ t:'leave' });
      leave();
      report('This street could not load. Try joining again.');
      open();
    } finally {
      if(epoch===attempt) loading=false;
    }
  }

  function collect(samples,value) {
    samples.push(value);
    if (samples.length > 3600) samples.splice(0,600);
  }
  function roster(rows) {
    names.clear();
    characters.clear();
    size=0;
    for (const [pid,name,,connected,id] of rows) {
      names.set(pid,name);
      const character = validCharacter(id) ? id : undefined;
      characters.set(pid,character);
      const person = people.get(pid);
      if (person && person.character !== character) {
        person.actor.pedestrian.removeFromParent();
        person.actor = playerVisual(pid,character);
        person.character = character;
      }
      size+=Number(connected);
    }
    renderStatus();
  }

  function collides(x,z,radius) {
    const fixed=staticCollision(x,z,radius);
    if (fixed) return fixed;
    for (const [carId,{collider}] of cars) {
      if (carId!==own.car && collider.distance(x,z)<radius) return collider;
    }
  }

  function simulate(command) {
    if (own.role==='driver') return simulateDrive(predicted,driving,command,collides,vehicleSpecs(own.model).drive);
    if (own.role==='foot') simulateWalk(predicted,command,collides);
  }

  function reconcile(next,hard=false) {
    const previous=predicted;
    const oldActivity=[own?.run?.leg,own?.run?.ready,own?.reward,own?.rain];
    const oldStage=own?.job?.stage;
    const oldGuide=own?.job?.guided;
    const oldRunner=own?.job?.runner;
    const swapped=hard || own?.role!==next.role || own?.car!==next.car;
    own=next;
    predicted=fromOwn(own);
    driving=own.drive ? makeDriveState(own.drive) : null;
    if (swapped) {
      seq=Math.max(seq,next.ack);
      pending=[];
      elapsed=0;
      bias.x=bias.z=0;
    } else {
      pending=pending.filter(input=>input[0]>next.ack);
      for (const input of pending) simulate(input);
      const correction=Math.hypot(previous.x-predicted.x,previous.z-predicted.z);
      if (correction > .025) collect(telemetry.corrections,correction);
      if (correction < 5) {
        bias.x+=previous.x-predicted.x;
        bias.z+=previous.z-predicted.z;
      } else bias.x=bias.z=0;
    }
    if (next.job?.guided && !next.job.runner && (!oldGuide || oldStage!==next.job.stage)) {
      void routeTo(next.job.stage==='delivery'?courierHandoff:courierPickup).catch(()=>{});
    }
    if (swapped || oldStage!==next.job?.stage || oldRunner!==next.job?.runner ||
      oldActivity.some((value,i)=>value!==[next.run?.leg,next.run?.ready,next.reward,next.rain][i])) renderStatus();
  }

  function carVisual(row) {
    const model=row[5];
    const color=row[9] ?? (model==='yugo'?'#8c483d':classicPaint(model));
    const entry=garage.includes(model) && model!=='yugo'?buildClassicCar(model,color):
      sourcedCar(assets[model],model,color??fleetVariants[(-row[0]-1)%fleetVariants.length][1]);
    addSerbianPlates(entry.car,trafficRegistration(row[0]+700));
    entry.car.visible=false;
    scene.add(entry.car);
    const spec=vehicleSpecs(model);
    return { color:row[9],visual:entry,collider:vehicleCollider('vehicle',entry.car,spec.width,spec.length),spec };
  }
  function playerVisual(pid,character) {
    const actor=character ? makePlayerAvatar(scene,assets,character) : makePedestrian(scene,riderAssets[pid%riderAssets.length]);
    actor.pedestrian.visible=false;
    return actor;
  }

  function personVisual(pid) {
    const character=characters.get(pid);
    const actor=playerVisual(pid,character);
    const label=document.createElement('span');
    label.className='mp-nameplate';
    label.hidden=true;
    labels.append(label);
    return {actor,label,character};
  }

  function mergeRows(current,distant,rows,lowRate,initialize) {
    if (lowRate) {
      distant.clear();
      for (const row of lowRate) distant.set(row[0],row);
    }
    const keep=new Map(distant);
    for (const row of rows) keep.set(row[0],row);
    for (const [rowId,row] of keep) {
      let entity=current.get(rowId);
      if (entity?.visual && entity.color!==row[9]) {
        entity.visual.car.removeFromParent();
        entity=undefined;
      }
      if (!entity) {
        entity=initialize(row);
        current.set(rowId,entity);
      }
      if (entity.next===row) continue;
      entity.prev=entity.next??row;
      entity.next=row;
      entity.at=performance.now();
      entity.interval=distant.has(rowId)&&!rows.includes(row)?.46:1/15;
    }
    for (const [rowId,entry] of current) {
      if (keep.has(rowId)) continue;
      entry.visual?.car.removeFromParent();
      entry.actor?.pedestrian.removeFromParent();
      entry.label?.remove();
      current.delete(rowId);
    }
  }

  function snapshot(message) {
    if (message.names) roster(message.names);
    if (message.far) far=message.far;
    reconcile(message.own);
    mergeRows(cars,farCars,message.cars,message.distant?.[1],carVisual);
    mergeRows(people,farPeople,message.players,message.distant?.[0],row=>personVisual(row[0]));
    if (faceOnArrival) {
      faceOnArrival=false;
      const player=nearbyPlayer(message.own, 18);
      if (player) facePlayer(player);
    }
  }

  function nearbyPlayer(position, distance=54) {
    let target;
    for (const { next } of people.values()) {
      const [,x,z,,,carId]=next;
      if (carId && (carId===own?.car || !cars.has(carId))) continue;
      const gap=Math.hypot(x-position.x,z-position.z);
      if (gap<=.35 || gap>=distance) continue;
      distance=gap;
      target={x,z};
    }
    return target;
  }

  function interpolated(entity,now) {
    const {prev,next,at,interval}=entity;
    const progress=Math.max(0,Math.min(1,(now-at)/(interval*1000+interpolation*1000*.2)));
    const [,x,z,heading,speed]=next;
    return [lerp(prev[1],x,progress),lerp(prev[2],z,progress),
      prev[3]+angleDelta(heading,prev[3])*progress,speed];
  }

  function render(dt,now) {
    if (!own || !predicted) return;
    const decay=Math.exp(-dt*16);
    bias.x*=decay;
    bias.z*=decay;
    for (const [carId,entity] of cars) {
      const isDriver=carId===own.car && own.role==='driver';
      const [x,z,h,speed]=isDriver
        ? [predicted.x+bias.x,predicted.z+bias.z,predicted.heading,driving?.speed??0]
        : interpolated(entity,now);
      terrain.place(entity.visual.car,x,z,h,entity.spec.wheelbase/2,isDriver?driving.pitch:0,isDriver?driving.roll:0);
      entity.visual.car.visible=true;
      for (const wheel of entity.visual.wheels) {
        wheel.rotation.x+=speed*dt/.275;
      }
    }
    for (const [pid,{actor,label,...entity}] of people) {
      const {pedestrian,animate,pose}=actor;
      const [x,z,h,speed]=interpolated(entity,now);
      const car=entity.next[5] && cars.get(entity.next[5])?.visual.car;
      pedestrian.visible=!entity.next[5] || Boolean(car);
      if (car) {
        const driver=entity.next[6]===1;
        pedestrian.scale.setScalar(.81);
        pedestrian.position.set(driver?.329:-.329,-.127,-.149);
        car.localToWorld(pedestrian.position);
        pedestrian.rotation.y=car.rotation.y;
        animate('idle',dt);
        pose.placeFoot('left',.12,.47,.57,.11);
        pose.placeFoot('right',-.12,.47,.57,.11);
        pose.reach('left',.18,driver?.96:.72,driver?.56:.33,1);
        pose.reach('right',-.18,driver?.96:.72,driver?.56:.33,1);
      } else if (pedestrian.visible) {
        pedestrian.scale.setScalar(1);
        pedestrian.position.set(x,ground(x,z),z);
        pedestrian.rotation.y=h;
        animate(speed>.18?speed>3.5?'run':'walk':'idle',dt,speed);
      }
      label.textContent=names.get(pid)??'Player';
    }
  }

  function update(dt,now,controls) {
    if (!joined || !own) return;
    telemetry.frames++;
    if (lastFrame!==undefined) collect(telemetry.frameMs,now-lastFrame);
    lastFrame=now;
    if (online && !loading) {
      elapsed+=dt;
      while (elapsed>=motionStep) {
        elapsed-=motionStep;
        const command=[++seq,...controls];
        if (!send({t:'input',input:command})) break;
        if (pending.length < 90) pending.push(command);
        simulate(command);
      }
      if(now-lastPing>1500) {
        send({t:'ping',at:now});
        lastPing=now;
      }
    }
    render(dt,now);
    showHost(dt);
  }

  function showHost(dt) {
    const stage=own?.job?.stage;
    const host=stage==='pickup'?'Vera':stage==='delivery'?'Mile':own?.rain==='pickup'?'Vera (museum)':undefined;
    const point=host==='Vera'?courierPickup:host==='Mile'?courierHandoff:rainStop;
    const nearby=host && Math.hypot(own.x-point.x,own.z-point.z)<75;
    for (const [name,actor] of sharedActors) {
      actor.pedestrian.visible=nearby && host===name;
      if(!actor.pedestrian.visible) actor.label.hidden=true;
    }
    if(!nearby) return;
    let actor=sharedActors.get(host);
    if(!actor) {
      actor=makePedestrian(scene,host==='Mile'?assets.rade:assets.commuter);
      actor.label=document.createElement('span');
      actor.label.className='mp-nameplate';
      actor.label.textContent=host;
      actor.label.hidden=true;
      labels.append(actor.label);
      sharedActors.set(host,actor);
    }
    const {x,z}=point;
    actor.pedestrian.position.set(x,ground(x,z),z);
    if (Math.hypot(own.x-x,own.z-z)<17) actor.pedestrian.rotation.y=Math.atan2(own.x-x,own.z-z);
    actor.animate('idle',dt);
  }
  function miniPlayers() {
    return [...people.values()].map(({actor})=>actor.pedestrian.position);
  }
  function projectLabels(project,position) {
    for (const {pedestrian,label} of sharedActors.values()) {
      const p=pedestrian.position;
      if (!pedestrian.visible) label.hidden=true;
      else project(label,p.x,p.y+1.94,p.z);
    }
    for (const { actor,label } of people.values()) {
      const p=actor.pedestrian.position;
      if (!actor.pedestrian.visible || Math.hypot(position.x-p.x,position.z-p.z)>54) label.hidden=true;
      else project(label,p.x,p.y+1.94*actor.pedestrian.scale.y,p.z);
    }
  }
  function view() {
    if (!own || !predicted) return;
    if (own.role==='passenger') {
      const car=cars.get(own.car)?.visual.car;
      if (car) return {x:car.position.x,z:car.position.z,heading:car.rotation.y,drive:driving,role:own.role,model:own.model};
    }
    return {...predicted,x:predicted.x+bias.x,z:predicted.z+bias.z,drive:driving,role:own.role,model:own.model};
  }

  const stored=saved(resumeKey);
  if (invite) queueMicrotask(()=>{
    open();
    form.querySelector('button').disabled=true;
    connect({t:'invite-peek',invite});
  });
  else if (stored) queueMicrotask(()=>connect(resumeHello(stored)));
  function jobGuide() {
    const job=own?.job;
    const run=own?.run;
    if (run && !run.done) {
      const point=checkpointRun[run.leg];
      return {point,title:run.ready?`Checkpoint ${run.leg+1} / ${checkpointRun.length}`:'Ušće checkpoint run',
        detail:run.ready?`Drive through ${point.name}.`:'Starting soon. Keep both lanes clear.'};
    }
    if (own?.rain==='pickup') return {point:rainStop,title:'Rain pickup',
      action:own.role==='foot'&&Math.hypot(own.x-rainStop.x,own.z-rainStop.z)<10?'Collect the bags':undefined,
      detail:'Collect Vera’s bags on foot under the museum canopy.'};
    if (!job) return;
    if (job.stage==='done') return { title:'Kafa stigla', detail:'Mile got his thermos. Pick another activity in Together.' };
    const point=job.stage==='delivery'?courierHandoff:courierPickup;
    const ready=job.runner && own.role==='foot' && Math.hypot(own.x-point.x,own.z-point.z)<9;
    const action=job.stage==='delivery'?'Hand over thermos':'Collect thermos';
    return { point,action:ready?action:undefined,title:job.stage==='delivery'?'Zemun quay':'Dorćol pickup',
      detail:ready?`E · ${action}`:job.runner
        ? job.stage==='delivery'?'Navigate to the quay. Step out to deliver the thermos.':'Step out near Vera and collect the thermos.'
        : job.stage==='delivery'?'Drive your partner to Kej oslobođenja and park.':'Park near Gospodar Jovanova 49.' };
  }

  return { update,view,projectLabels,jobGuide,miniPlayers,nearbyPlayer,
    startBoiler:()=>send({t:'boiler-start'}),
    stepBoiler:step=>send({t:'boiler-step',step}),
    leaveBoiler:()=>send({t:'boiler-leave'}),
    seat() { if (online && !loading) send({t:jobGuide()?.action?own.rain==='pickup'?'rain-step':'courier-step':'seat'}); },
    get active() { return joined || loading; },
    get ready() { return joined && !loading; },
    get open() { return dialog.open; },
    get role() { return own?.role; },
    get own() { return own; },
    get density() { return far; },
    get enginePosition() { return cars.get(own?.owned)?.visual.car.position; },
    get markers() { return {cars,people,far}; },
    telemetry,
  };
}
