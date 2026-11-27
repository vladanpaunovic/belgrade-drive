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
import { createSharedMissionView } from './shared-mission-view.js';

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
  const path = import.meta.env.DEV ? '/city-ws' : '/api/ws';
  return new URL(path, location.href.replace(/^http/,'ws')).href;
}

const fromOwn = own => ({ x:own.x, z:own.z, heading:own.h, vx:own.vx, vz:own.vz, speed:own.speed??0 });

export function createMultiplayer({ scene, assets, profile, terrain, ground, staticCollision, arrive, facePlayer, pauseInput, notice, routeTo, sound, onMissionComplete }) {
  const game = get('game');
  const dialog = get('multiplayer');
  const form = get('mp-join');
  const status = get('mp-status');
  const member = get('mp-member');
  const retryButton = get('mp-retry');
  const closeButton = get('close-multiplayer');
  const names = new Map();
  const characters = new Map();
  const cars = new Map();
  const people = new Map();
  const farCars = new Map(), farPeople = new Map();
  const labels = get('mp-labels');
  const missionView=createSharedMissionView({scene,ground,assets,sound,profile,labels,onComplete:onMissionComplete});
  const missionBoard=get('shared-mission-board');
  const missionRuns=get('shared-mission-runs');
  const missionStatus=get('shared-mission-status');
  const garageSelect=get('mp-garage');
  const sharedActors=new Map();
  let invite = new URL(location.href).searchParams.get('invite') ?? undefined;
  let inviteOffline=false;
  const sharing = get('mp-sharing');
  const inviter = get('mp-inviter');
  const joinButton = form.querySelector('button[type="submit"]');
  const district = get('mp-district');
  district.hidden = get('mp-district-label').hidden = invite!==undefined;
  const preferred = saved('belgrade-city-car');
  for (const model of garage) garageSelect.add(new Option(vehicleSpecs(model).name, model));
  garageSelect.value = garage.includes(preferred) ? preferred : profile.carModel;
  const riderAssets = [assets.walker,assets.neighbor,assets.local,assets.commuter,assets.rade];
  const telemetry = { frames:0,frameMs:[],corrections:[],rtt:[],bytes:0,reconnects:0 };
  let socket, retry, session, own, predicted, driving, lastHello;
  let shareMode=false, inviteKey, inviteExpires=0, joined=false, loading=false, online=false, connecting=false;
  let needsJoin=false, retryable=false, meeting;
  let movingCars=[];

  let epoch=0;
  let seq=0, elapsed=0, retries=0, lastPing=0;
  let pending=[];
  const bias={ x:0,z:0 };
  let far=[];
  let lastFrame, bulletinAt=0, bulletinPending;
  let size=0;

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
    form.hidden=online || !needsJoin;
    joinButton.disabled=connecting || loading;
    joinButton.textContent=invite && !inviter.hidden ? (inviteOffline ? 'Go to meeting point' : 'Meet up in Belgrade') : 'Join Belgrade';
    get('mp-skip-invite').hidden=!invite;
    get('mp-skip-invite').disabled=connecting || loading;
    retryButton.hidden=online || !retryable;
    retryButton.disabled=connecting || loading;
    closeButton.hidden=!online;
    member.hidden=!online || shareMode;
    sharing.hidden=!online || !shareMode;
    get('mp-call-tools').hidden=own?.role!=='foot';
    missionBoard.hidden=!online;
    get('mp-count').textContent=`${size} ${size===1?'player':'players'} in Belgrade`;
  }
  function sendRaw(value) {
    if (socket?.readyState!==WebSocket.OPEN) return false;
    socket.send(JSON.stringify(value));
    return true;
  }
  function send(value) {
    return online && !loading && sendRaw(value);
  }
  function startMission(key) {
    return online && send({t:'mission-start',key});
  }
  function missionRoute() {
    const point=missionView.guide()?.point;
    if (point) void routeTo(point).catch(()=>notice('Could not find a route to this step. Follow the mission marker.'));
  }
  function renderMissions(runs) {
    missionRuns.replaceChildren();
    for (const [run,title,players,count] of runs) {
      if (run===own?.mission?.id) continue;
      const button=document.createElement('button');
      button.type='button';
      button.textContent=`Join ${players.join(', ')}${count>players.length?` +${count-players.length}`:''} · ${title}`;
      button.addEventListener('click',()=>{
        if (send({t:'mission-join',run})) get('satire-board').close();
      });
      missionRuns.append(button);
    }
    missionStatus.textContent = missionRuns.childElementCount ? '' : 'No open missions. Start one and invite a friend to join it.';
  }
  missionBoard.querySelectorAll('[data-mission]').forEach(button=>button.addEventListener('click',()=>{
    if (startMission(button.dataset.mission)) get('satire-board').close();
  }));
  for (const id of ['open-satire','shared-missions-open','mp-missions']) {
    get(id).addEventListener('click',()=>{
      if (!online) return;
      missionRuns.replaceChildren();
      missionStatus.textContent='Checking for missions…';
      send({t:'mission-list'});
    });
  }
  for (const [id,alternative] of [['shared-mission-action',false],['shared-mission-alternative',true]]) {
    get(id).addEventListener('click',()=>{
      const input=missionView.action(alternative);
      if (input) send(input);
      get('world').focus({preventScroll:true});
    });
  }
  get('shared-mission-route').addEventListener('click',()=>{
    missionRoute();
    get('world').focus({preventScroll:true});
  });
  get('shared-mission-leave').addEventListener('click',()=>{
    send({t:'mission-leave'});
    get('world').focus({preventScroll:true});
  });
  function showDialog() {
    pauseInput();
    if (!dialog.open) dialog.showModal();
  }
  function setInviteLink(url='') {
    get('mp-link').value=url;
    get('mp-copy').hidden=get('mp-revoke').hidden=!url;
    get('mp-copy').disabled=get('mp-revoke').disabled=!url;
    get('mp-create').hidden=Boolean(url);
  }
  function createInvite() {
    setInviteLink();
    get('mp-create').disabled=true;
    report('Creating an invite…');
    send({t:'invite'});
  }
  get('mp-create').addEventListener('click',createInvite);
  function openTogether(share=false) {
    shareMode=share && online;
    report('');
    if (shareMode) {
      if (!inviteKey || Date.now()>=inviteExpires) createInvite();
      else report('This link expires 30 minutes after it’s created.');
    } else if (online) void refreshBulletin();
    renderStatus();
    if (get('phone').open) get('phone').close();
    showDialog();
  }
  for (const id of ['open-together','phone-multiplayer','mp-back']) get(id).addEventListener('click',()=>openTogether());
  for (const id of ['phone-share-location','mp-invite']) get(id).addEventListener('click',()=>openTogether(true));
  get('mp-missions').addEventListener('click',()=>{
    dialog.close();
    get('shared-missions-open').click();
  });
  get('mp-copy').addEventListener('click',async()=>{
    if (Date.now()>=inviteExpires) {
      openTogether(true);
      return;
    }
    const field=get('mp-link');
    try {
      await navigator.clipboard.writeText(field.value);
      report('Invite copied. Send it to a friend.');
    } catch {
      field.focus();
      field.select();
      report('Copy the selected link to send it to a friend.');
    }
  });
  get('mp-revoke').addEventListener('click',()=>send({t:'invite-revoke'}));
  closeButton.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('cancel',event=>{ if (!online) event.preventDefault(); });
  function joinHello() {
    return { t:'hello',name:profile.name,character:profile.character,model:garageSelect.value,
      district:district.value,invite,offline:inviteOffline };
  }
  function enterCity() {
    const stored = saved(resumeKey);
    connect(stored ? resumeHello(stored) : joinHello());
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if (!connecting && !loading) connect(joinHello());
  });
  get('mp-skip-invite').addEventListener('click',()=>{
    clearInvite();
    enterCity();
  });
  retryButton.addEventListener('click',()=>connect(session ? resumeHello(session) : lastHello));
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
    ['mp-coffee','cafe-meet'],
  ]) get(button).addEventListener('click',()=>{if(send({t:type})) dialog.close();});
  get('mp-rain').addEventListener('click',()=>{if(startMission('rain')) dialog.close();});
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
    get('mp-rain').hidden=!weather?.wetJob || (own?.mission?.key==='rain' && !own.mission.done);
  }
  get('mp-car-call').addEventListener('click',()=>{ if(send({t:'car',model:garageSelect.value})) dialog.close(); });
  dialog.addEventListener('close',()=>{if (online) get('world').focus({preventScroll:true});});

  function resetSession() {
    epoch++;
    clearTimeout(retry);
    socket?.close();
    socket=undefined;
    session=own=predicted=driving=inviteKey=meeting=undefined;
    inviteExpires=0;
    setInviteLink();
    joined=loading=online=connecting=false;
    game.classList.add('city-pending');
    shareMode=false;
    pending=[];
    movingCars=[];
    far=[];
    retries=0;
    lastFrame=undefined;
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
    missionView.clear();
    renderStatus();
  }

  function resumeHello(resume) {
    return { t:'hello', resume, character:profile.character,
      name:saved(resumeProfileKey) === profile.name ? undefined : profile.name };
  }

  function clearInvite() {
    if (invite===undefined) return;
    const url=new URL(location.href);
    url.searchParams.delete('invite');
    history.replaceState(history.state,'',url);
    invite=undefined;
    district.hidden=get('mp-district-label').hidden=false;
    inviter.hidden=true;
    inviteOffline=false;
  }

  function connect(hello) {
    clearTimeout(retry);
    lastHello=hello;
    connecting=true;
    retryable=false;
    needsJoin=false;
    report(joined ? 'Reconnecting to Belgrade…' : 'Connecting to Belgrade…');
    renderStatus();
    showDialog();
    const attempt=++epoch;
    socket?.close();
    let ws;
    try {
      ws=new WebSocket(endpoint());
    } catch {
      disconnected();
      return;
    }
    socket=ws;
    const timeout=setTimeout(()=>{ if (epoch===attempt && connecting) ws.close(); },8000);
    ws.addEventListener('open',()=>{ if (epoch===attempt) sendRaw(hello); });
    ws.addEventListener('message',event=>{
      if (epoch!==attempt) return;
      telemetry.bytes+=event.data.length;
      let message;
      try { message=JSON.parse(event.data); } catch { return; }
      if (message.t==='welcome') void enter(message,attempt);
      else if (message.t==='state' && joined) snapshot(message);
      else if (message.t==='position' && joined) reconcile(message.own,true);
      else if (message.t==='notice') {
        if (!dialog.open) notice(message.message);
        else report(message.message);
      }
      else if (message.t==='missions') renderMissions(message.runs);
      else if (message.t==='mission-definition') missionView.define(message.id,message.mission);
      else if (message.t==='invite-preview') {
        connecting=false;
        needsJoin=true;
        clearTimeout(timeout);
        inviter.hidden=false;
        inviter.textContent=message.offline
          ? `${message.name} is offline. You can still go to their original meeting point.`
          : `${message.name} invited you to meet up. You’ll arrive near them in Belgrade.`;
        inviteOffline=message.offline;
        ws.close();
        report('');
        renderStatus();
        joinButton.focus();
      } else if (message.t==='invite-created') {
        inviteKey=message.key;
        inviteExpires=message.expires;
        const url=new URL('join',new URL(import.meta.env.BASE_URL,location.origin));
        url.searchParams.set('invite',inviteKey);
        get('mp-create').disabled=false;
        setInviteLink(url.href);
        if (shareMode) report('This link is valid for 30 minutes.');
      } else if (message.t==='invite-revoked') {
        inviteKey=undefined;
        inviteExpires=0;
        setInviteLink();
        if (shareMode) {
          report('Invite revoked.');
          get('mp-create').focus();
        }
      } else if (message.t==='pong') collect(telemetry.rtt,performance.now()-message.at);
      else if (message.t==='error') {
        if (online) {
          report(message.message);
          notice(message.message);
          return;
        }
        if (message.code==='session') resetSession();
        else {
          epoch++;
          ws.close();
          connecting=false;
          if (message.code==='invite-invalid' || message.code==='invite-expired') clearInvite();
        }
        needsJoin=true;
        report(message.message);
        renderStatus();
        joinButton.focus();
      }
    });
    ws.addEventListener('close',event=>{
      clearTimeout(timeout);
      if (epoch!==attempt || needsJoin) return;
      if (event.code===4001) {
        resetSession();
        needsJoin=true;
        report('This session moved to another tab.');
        renderStatus();
        showDialog();
        return;
      }
      disconnected();
    });
  }

  function disconnected() {
    epoch++;
    connecting=loading=online=false;
    retryable=true;
    report(joined ? 'Connection lost. Reconnecting automatically…' : 'Could not reach Belgrade. Try again to enter the city.');
    renderStatus();
    showDialog();
    retryButton.focus();
    if (session) {
      const wait=Math.min(6000,400*2**retries++);
      retry=setTimeout(()=>connect(resumeHello(session)),wait);
    }
  }

  async function enter(message,attempt) {
    const wasJoined=joined;
    session=message.resume;
    connecting=false;
    loading=true;
    if (!wasJoined) report('Loading your street…');
    try {
      if (!wasJoined) await arrive(message.own,()=>epoch===attempt);
      if (epoch!==attempt) return;
      joined=online=true;
      loading=false;
      meeting=message.meeting;
      saved(resumeKey,session);
      saved(resumeProfileKey,profile.name);
      clearInvite();
      if (wasJoined) telemetry.reconnects++;
      retries=0;
      roster(message.names);
      reconcile(message.own,true);
      game.classList.remove('city-pending');
      report('');
      dialog.close();
      if (meeting) notice(meeting.player
        ? `You’re near ${meeting.name}. Meet on the pavement and take seats in the same parked car.`
        : `You’re at ${meeting.name}’s original meeting point.`);
      else if (!wasJoined && size===1) notice('Open Together to invite a friend to your location.');
    } catch {
      if (epoch!==attempt) return;
      sendRaw({t:'leave'});
      resetSession();
      needsJoin=true;
      report('This street could not load. Try joining again.');
      renderStatus();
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
    if (next.garageModel && next.garageModel!==own?.garageModel) {
      saved('belgrade-city-car',next.garageModel);
      garageSelect.value=next.garageModel;
    }
    const oldActivity=[own?.run?.leg,own?.run?.ready,own?.reward,own?.rain];
    const oldStage=own?.job?.stage;
    const oldGuide=own?.job?.guided;
    const oldRunner=own?.job?.runner;
    const swapped=hard || own?.role!==next.role || own?.car!==next.car;
    own=next;
    if (next.mission || missionView.guide()) missionView.sync(next);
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
    if (meeting?.player) {
      const [, x, z] = people.get(meeting.player)?.next ?? [];
      if (Number.isFinite(x) && Math.hypot(x-own.x,z-own.z)> .35) facePlayer({x,z});
    }
    meeting=undefined;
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
    movingCars=[];
    for (const [carId,entity] of cars) {
      const isDriver=carId===own.car && own.role==='driver';
      const [x,z,h,speed]=isDriver
        ? [predicted.x+bias.x,predicted.z+bias.z,predicted.heading,driving?.speed??0]
        : interpolated(entity,now);
      terrain.place(entity.visual.car,x,z,h,entity.spec.wheelbase/2,isDriver?driving.pitch:0,isDriver?driving.roll:0);
      entity.visual.car.visible=true;
      if (Math.abs(speed)>.1) movingCars.push({id:carId,car:entity.visual.car,speed:Math.abs(speed),spec:entity.spec});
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
    missionView.draw(dt,now);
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
    missionView.project(project,position);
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
    const vehicle=cars.get(own.car)?.visual.car;
    if (own.role==='passenger' && vehicle) {
      return {x:vehicle.position.x,z:vehicle.position.z,heading:vehicle.rotation.y,drive:driving,role:own.role,model:own.model,vehicle};
    }
    return {...predicted,x:predicted.x+bias.x,z:predicted.z+bias.z,drive:driving,role:own.role,model:own.model,vehicle};
  }

  queueMicrotask(() => {
    if (invite!==undefined) connect({t:'invite-peek',invite});
    else enterCity();
  });
  function jobGuide() {
    const mission=missionView.guide();
    if (mission && !own?.mission?.done) return mission;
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
    if (!job || job.stage==='done' && mission) return mission;
    if (job.stage==='done') return { title:'Kafa stigla', detail:'Mile got his thermos. Pick another job to make a delivery.' };
    const point=job.stage==='delivery'?courierHandoff:courierPickup;
    const ready=job.runner && own.role==='foot' && Math.hypot(own.x-point.x,own.z-point.z)<9;
    const action=job.stage==='delivery'?'Hand over thermos':'Collect thermos';
    return { point,action:ready?action:undefined,title:job.stage==='delivery'?'Zemun quay':'Dorćol pickup',
      detail:ready?`E · ${action}`:job.runner
        ? job.stage==='delivery'?'Navigate to the quay. Step out to deliver the thermos.':'Step out near Vera and collect the thermos.'
        : job.stage==='delivery'?'Drive your partner to Kej oslobođenja and park.':'Park near Gospodar Jovanova 49.' };
  }

  return { update,view,projectLabels,jobGuide,miniPlayers,nearbyPlayer,openTogether,
    collidesWithCar(x,z,radius,excludeSeated=false) {
      for (const [carId,{ collider }] of cars) {
        if ((!excludeSeated || carId!==own?.car) && collider.distance(x,z)<radius) return true;
      }
      return false;
    },
    get movingCars() { return movingCars; },
    startMission,
    startBoiler:()=>send({t:'boiler-start'}),
    stepBoiler:step=>send({t:'boiler-step',step}),
    leaveBoiler:()=>send({t:'boiler-leave'}),
    seat() {
      if (!online || loading) return;
      const guide=jobGuide();
      if (guide?.shared && guide.action) send(missionView.action(false));
      else send({t:guide?.action?own.rain==='pickup'?'rain-step':'courier-step':'seat'});
    },
    get present() { return joined && Boolean(own); },
    get ready() { return online && !loading; },
    get open() { return dialog.open; },
    get role() { return own?.role; },
    get own() { return own; },
    get density() { return far; },
    get enginePosition() { return cars.get(own?.owned)?.visual.car.position; },
    get markers() { return {cars,people,far}; },
    telemetry,
  };
}
