import { sourcedCar, trafficPlaceholder } from './asset-models.js';
import { buildGarageCar } from './garage-car.js';
import { createCarPreview } from './car-preview.js';
import { addSerbianPlates, trafficRegistration } from './license-plates.js';
import { makePedestrian } from './actors.js';
import { makePlayerAvatar } from './player-avatars.js';
import { makePoliceOfficer, posePolice } from './police-officer.js';
import { playerCharacters, validCharacter } from './player-identity.js';
import { fleetVariants } from './traffic-routes.js';
import { carRoofAt, vehicleBodyCollider, vehicleCollider, vehicleContact } from './collision-shapes.js';
import { angleDelta } from './driving.js';
import { holdMeleePose, poseMelee } from './melee-poses.js';
import { knockdownTime, pushMelee } from './melee.js';
import { idleInput, makeDriveState, motionStep, replayPendingInputs, simulateDrive, simulateWalk } from './multiplayer-motion.js';
import { appendMovement, createSnapshotClock, nearbyPlaybackDelay, sampleMovement, samplePredictedMotion } from './multiplayer-interpolation.js';
import { garage, vehicleSpecs } from './vehicles.js';
import { usceMeet, checkpointRun, zemunCafe } from './shared-places.js';

const resumeKey = 'belgrade-multiplayer-session';
const resumeProfileKey = 'belgrade-multiplayer-profile-name';
const get = id => document.getElementById(id);
function saved(key, value) {
  try {
    if (value === undefined) return sessionStorage.getItem(key);
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch { /* Private browsing can block persistence. */ }
}

export function selectedGarageModel(profile) {
  const preferred = saved('belgrade-city-car');
  return garage.includes(preferred) ? preferred : profile.carModel;
}

async function endpoint() {
  if (import.meta.env.VITE_SLEEPING_CITY === 'production') {
    const res = await fetch('/api/city',{method:'POST',signal:AbortSignal.timeout(110_000)});
    if (!res.ok) throw new Error('City unavailable');
    return (await res.json()).url;
  }
  const configured = import.meta.env.VITE_CITY_WS_URL;
  if (configured) return configured;
  const path = import.meta.env.DEV ? '/city-ws' : '/api/ws';
  return new URL(path, location.href.replace(/^http/,'ws')).href;
}

const fromOwn = own => ({ x:own.x, z:own.z, y:own.y, heading:own.h, vx:own.vx, vz:own.vz, speed:own.speed??0,
  kickX:own.kick?.[0]??0,kickZ:own.kick?.[1]??0,deck:own.deck });

export function createMultiplayer({ scene, assets, profile, saveGarageModel, firstVisit, terrain, transit, ground, meleeBlocked, staticCollision, arrive, prepareDetail, facePlayer, pauseInput, cancelHorn, notice, routeTo, onRemark, onPunch, strikeMotion, onHorn, vehicleWeather, reducedMotion }) {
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
  const police = new Map();
  const farCars = new Map(), farPeople = new Map();
  const snapshotClock = createSnapshotClock();
  const labels = get('mp-labels');
  const garageDialog=get('garage');
  const garageSelect=get('mp-garage');
  const garageAction=get('mp-car-call');
  const garageStatus=get('garage-status');
  const refreshCarPreview = createCarPreview({
    dialog:garageDialog, select: garageSelect, mount: get('mp-garage-preview'), assets, getPaint: () => own?.paint,
  });
  let invite = new URL(location.href).searchParams.get('invite') ?? undefined;
  let inviteOffline=false;
  const sharing = get('mp-sharing');
  const inviter = get('mp-inviter');
  const joinButton = form.querySelector('button[type="submit"]');
  const district = get('mp-district');
  district.hidden = get('mp-district-label').hidden = invite!==undefined;
  garageSelect.value = selectedGarageModel(profile);
  const riderAssets = [assets.walker,assets.neighbor,assets.local,assets.commuter,assets.rade];
  const telemetry = { frames:0,frameMs:[],corrections:[],rtt:[],bytes:0,reconnects:0 };
  let socket, retry, session, ownId, own, predicted, driving, lastHello;
  let previousMotion, visualPose;
  let shareMode=false, inviteKey, inviteExpires=0, joined=false, loading=false, online=false, connecting=false;
  let needsJoin=false, retryable=false, meeting;
  let movingCars=[];
  let hornCar;
  const remoteHorns = new Map();

  let epoch=0;
  let seq=0, elapsed=0, retries=0, lastPing=0;
  let pending=[], nextNpcHit;
  const bias={ x:0,z:0,heading:0 };
  let mapPlayers=[];
  let lastFrame, bulletinAt=0, bulletinPending;
  let size=0;

  function report(text) { status.textContent=text; }
  function renderActivities() {
    const run=own?.run;
    get('mp-paint').hidden=!own?.reward;
    get('mp-meet-route').textContent=run && !run.done?'Route to next checkpoint':'Route to Ušće';
    get('mp-meet-status').textContent=run?.done?'You can now paint your car Ušće steel blue.':
      run? `Checkpoint ${Math.min(run.leg+1,checkpointRun.length)}/${checkpointRun.length}`
      : 'Finish the riverside checkpoint run to earn Ušće steel blue for your car.';
    get('mp-swap').hidden=own?.role==='foot';
  }
  function renderStatus() {
    renderActivities();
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
  function clearRemoteHorns() {
    for (const horn of remoteHorns.values()) horn?.release();
    remoteHorns.clear();
  }
  function showDialog() {
    if (garageDialog.open) garageDialog.close();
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
    return { t:'hello',name:profile.name,character:profile.character,model:selectedGarageModel(profile),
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
  get('mp-meet-route').addEventListener('click',()=>pinRoute(own?.run && !own.run.done?checkpointRun[own.run.leg]:usceMeet));
  get('mp-cafe-route').addEventListener('click',()=>pinRoute(zemunCafe));

  async function refreshBulletin() {
    const bulletin=get('mp-bulletin');
    if(bulletinPending || Date.now()<bulletinAt) return;
    bulletin.textContent='Checking weather and transit notices…';
    bulletinAt=Date.now()+45_000;
    const request=async path=>{
      try {
        const response=await fetch(path,{signal:AbortSignal.timeout(8000)});
        if(response.ok) return await response.json();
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
    for(const event of events?.events?.filter(item=>item.kind==='traffic').slice(0,3)??[]) {
      const row=line('');
      const link=document.createElement('a');
      link.href=event.url;
      link.rel='noopener noreferrer';
      link.target='_blank';
      link.textContent=event.title;
      row.append(link);
    }
  }
  function updateGarage() {
    if (!garageDialog.open) return;
    const driving=own?.role==='driver';
    const hint=!online ? 'Join the city to use the garage.' :
      own.role==='passenger' || (driving && own.car!==own.owned) ? 'Step out to call your own car.' :
      driving && Math.abs(own.speed)>.75 ? 'Stop your car before switching models.' : '';
    const same=driving && garageSelect.value===own.model;
    garageAction.disabled=Boolean(hint) || same;
    garageAction.textContent=driving ? (same ? 'Current car' : 'Switch car') : 'Call to curb';
    if (garageStatus.dataset.hint!==hint) {
      garageStatus.dataset.hint=hint;
      garageStatus.textContent=hint;
    }
  }
  function openGarage() {
    for (const parent of [get('phone'),dialog]) if (parent.open) parent.close();
    pauseInput();
    garageSelect.value=own?.garageModel ?? selectedGarageModel(profile);
    garageStatus.textContent='';
    delete garageStatus.dataset.hint;
    garageDialog.showModal();
    updateGarage();
    refreshCarPreview();
  }
  get('dashboard-garage').addEventListener('click',openGarage);
  get('phone-garage').addEventListener('click',openGarage);
  get('together-garage').addEventListener('click',openGarage);
  get('close-garage').addEventListener('click',()=>garageDialog.close());
  garageSelect.addEventListener('change',()=>{ delete garageStatus.dataset.hint; updateGarage(); });
  garageAction.addEventListener('click',()=>send({t:'car',model:garageSelect.value}));
  dialog.addEventListener('close',()=>{if (online) get('world').focus({preventScroll:true});});

  function resetSession() {
    epoch++;
    clearTimeout(retry);
    cancelHorn();
    clearRemoteHorns();
    socket?.close();
    socket=undefined;
    session=ownId=own=predicted=driving=inviteKey=meeting=undefined;
    snapshotClock.reset();
    transit.receive(undefined,0);
    inviteExpires=0;
    setInviteLink();
    joined=loading=online=connecting=false;
    game.classList.add('city-pending');
    shareMode=false;
    pending=[];
    movingCars=[];
    mapPlayers=[];
    retries=0;
    lastFrame=undefined;
    saved(resumeKey,null);
    saved(resumeProfileKey,null);
    for (const car of cars.values()) car.discard();
    for (const {actor} of police.values()) actor.pedestrian.removeFromParent();
    police.clear();
    for (const person of people.values()) {
      person.actor.pedestrian.removeFromParent();
      person.label.remove();
    }
    cars.clear();people.clear();farCars.clear();farPeople.clear();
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

  async function connect(hello) {
    clearTimeout(retry);
    lastHello=hello;
    connecting=true;
    retryable=false;
    needsJoin=false;
    report(joined ? 'Reconnecting to Belgrade…' : 'Connecting to Belgrade…');
    renderStatus();
    showDialog();
    const attempt=++epoch;
    clearRemoteHorns();
    socket?.close();
    let ws;
    try {
      const url=await endpoint();
      if (epoch!==attempt) return;
      ws=new WebSocket(url);
    } catch {
      if (epoch!==attempt) return;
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
      else if (message.t==='punch' && online && !loading) {
        const attacker=people.get(message.attacker);
        const at=performance.now();
        if (attacker) {
          attacker.nextFight={kind:'swing',at,heading:message.heading,left:message.left,
            character:message.character,counter:message.counter,heavy:message.heavy,action:message.action};
          onPunch(message,at,message.target===ownId,false,attacker.actor.pedestrian.position);
        } else if (message.attacker===ownId) onPunch(message,at,false,true);
      }
      else if ((message.t==='miss' || message.t==='punch-denied') && online && !loading) onPunch(message,performance.now(),false,true);
      else if (message.t==='impact' && online && !loading) {
        const at=performance.now();
        const target=people.get(message.target);
        const attacker=people.get(message.attacker);
        const swing=attacker?.nextFight ?? attacker?.fight;
        const hitLocal=message.target===ownId;
        const landed=message.attacker===ownId;
        const kind=message.blocked?'block':message.down?'down':'hit';
        const accent=message.guardBroken?'break':message.heavy && !message.down?'heavy':kind;
        if (swing?.kind==='swing' && swing.action===message.action) {
          if (message.blocked) swing.blocked=true;
          if (message.guardBroken) swing.guardBroken=true;
          if (hitLocal && !reducedMotion.matches) holdMeleePose(swing,at,accent);
        }
        if (target) {
          const targetSwing=target.nextFight ?? target.fight;
          const interruptedHeavy=!message.blocked && targetSwing?.kind==='swing' && targetSwing.heavy;
          const playbackAt=landed || interruptedHeavy ? at : at+nearbyPlaybackDelay;
          target.nextFight={kind,at:playbackAt,heading:message.heading,force:message.force,heavy:message.heavy,guardBroken:message.guardBroken};
          if (landed && !reducedMotion.matches) holdMeleePose(target.nextFight,playbackAt,accent);
        }
        if (hitLocal) {
          if (!message.blocked) {
            own.stagger=true;
            if (message.down) own.down=knockdownTime;
            predicted.vx=predicted.vz=predicted.speed=0;
          }
          pushMelee(predicted,message.heading,message.force,message.down);
        }
        onPunch(message,at,hitLocal,landed,target?.actor.pedestrian.position);
      }
      else if (message.t==='remark' && online && !loading) {
        const actor=people.get(message.id)?.actor;
        onRemark(message.character,message.index,message.name,actor?.pedestrian.position,actor?.pose.mouth);
      }
      else if (message.t==='horn' && online) {
        const {car,held}=message;
        if (held===true && !remoteHorns.has(car)) remoteHorns.set(car,onHorn(message));
        if (held===false) {
          remoteHorns.get(car)?.release();
          remoteHorns.delete(car);
        }
      }
      else if (message.t==='notice') {
        if (message.action==='car' && garageDialog.open) garageDialog.close();
        if (!dialog.open) notice(message.message);
        else report(message.message);
      }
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
          if (garageDialog.open) { garageStatus.textContent=message.message; return; }
          report(message.message);
          notice(message.message);
          return;
        }
        if (message.code==='session' && hello.resume && import.meta.env.VITE_SLEEPING_CITY === 'production') {
          resetSession();
          void connect(joinHello());
          return;
        }
        // A preview reconnect can hit another instance while the original room still has the seat.
        if (message.code==='session' && hello.resume && retries<4) {
          disconnected();
          ws.close();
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
    clearRemoteHorns();
    connecting=loading=online=false;
    retryable=true;
    report(joined ? 'Connection lost. Reconnecting automatically…' : (import.meta.env.VITE_SLEEPING_CITY === 'production' ? 'Waiting for the shared city. Retrying automatically…' : 'Could not reach Belgrade. Try again to enter the city.'));
    renderStatus();
    showDialog();
    retryButton.focus();
    const resume=session || lastHello?.resume;
    if (resume || import.meta.env.VITE_SLEEPING_CITY === 'production') {
      const wait=Math.min(6000,400*2**retries++);
      retry=setTimeout(()=>connect(resume ? resumeHello(resume) : lastHello),wait);
    }
  }

  async function enter(message,attempt) {
    const wasJoined=joined;
    session=message.resume;
    connecting=false;
    loading=true;
    if (!wasJoined) report('Loading your street…');
    try {
      if (!wasJoined) await arrive(message.own,()=>epoch===attempt,message.meeting);
      if (epoch!==attempt) return;
      joined=online=true;
      ownId=message.id;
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
      else if (!wasJoined && size===1 && !firstVisit) notice('Open Together to invite a friend to your location.', { whenIdle:true });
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
    mapPlayers=[];
    for (const [pid,name,,connected,id,x,z] of rows) {
      if (connected && pid!==ownId && Number.isFinite(x) && Number.isFinite(z)) mapPlayers.push({name,x,z});
      names.set(pid,name);
      const character = validCharacter(id) ? id : undefined;
      characters.set(pid,character);
      const person = people.get(pid);
      if (person && person.character !== character) {
        person.actor.pedestrian.removeFromParent();
        Object.assign(person, playerVisual(pid, character));
        person.character = character;
      }
      size+=Number(connected);
    }
    renderStatus();
  }

  function collides(x,z,radius) {
    const wall = staticCollision(x,z,radius,-Infinity,predicted.deck,true);
    if (wall) return wall;
    let y;
    for (const collider of driveColliders()) {
      if (collider.distance(x,z) >= radius) continue;
      y ??= ground(x,z,predicted.heading,predicted.deck);
      const body = collider.body;
      if (y < body.y + body.height && body.y < y + 1.8) return collider;
    }
  }

  function* driveColliders() {
    for (const [id,entity] of cars) if (id!==own.car) yield entity.driveCollider;
    yield* transit.colliders();
  }

  function simulate({command,windupHeading,heavy,guard,npcHit}) {
    const onFoot = own.role==='foot';
    if (own.role==='driver') {
      const { width,length,height,drive } = vehicleSpecs(own.model);
      const place = ({x,z,heading}) => terrain.vehicleHeight(x,z,heading,predicted.y,predicted.deck);
      Object.assign(predicted,{width,length,height});
      simulateDrive(predicted,driving,command,(x,z,r)=>staticCollision(x,z,r,-Infinity,predicted.deck),drive,own.grade,
        (x,z,heading)=>vehicleContact({x,z,heading,width,length,height},driveColliders(),place));
      predicted.y=place(predicted);
    } else if (onFoot) {
      simulateWalk(predicted,command,collides,own.down || own.stagger,guard,windupHeading,heavy,npcHit);
    }
    predicted.deck = terrain.bridgeLevel(predicted.x,predicted.z,predicted.heading,predicted.deck,onFoot);
  }

  function reconcile(next,hard=false) {
    const previous=predicted;
    if (next.garageModel && next.garageModel!==own?.garageModel) {
      saved('belgrade-city-car',next.garageModel);
      saveGarageModel(next.garageModel);
      garageSelect.value=next.garageModel;
      refreshCarPreview();
    }
    const oldActivity = own?.run;
    const oldReward = own?.reward;
    const oldPaint = own?.paint;
    const seatChanged=own?.role!==next.role || own?.car!==next.car;
    if (seatChanged) cancelHorn();
    const swapped=hard || seatChanged;
    own=next;
    updateGarage();
    predicted=fromOwn(own);
    driving=own.drive ? makeDriveState(own.drive) : null;
    if (swapped) {
      seq=Math.max(seq,next.ack);
      pending=[];
      nextNpcHit=undefined;
      elapsed=0;
      previousMotion={...predicted};
      bias.x=bias.z=bias.heading=0;
    } else if (own.role!=='passenger') {
      const roomJolt=driving?.cameraJolt ?? 0;
      pending=replayPendingInputs(pending,next.ack,simulate);
      const dx=previous.x-predicted.x, dz=previous.z-predicted.z;
      const heading=angleDelta(previous.heading,predicted.heading);
      const correction=Math.hypot(dx,dz);
      if (correction > .025) collect(telemetry.corrections,correction);
      const sameLevel = (previous.deck===true)===(predicted.deck===true);
      if (sameLevel && correction < 5 && !(correction > .06 && (roomJolt > .02 || driving?.cameraJolt > .02))) {
        // Rebase both ends of the visual step so a correction cannot interrupt it.
        previousMotion.x-=dx;
        previousMotion.z-=dz;
        previousMotion.heading-=heading;
        bias.x+=dx;
        bias.z+=dz;
        bias.heading+=heading;
      } else {
        previousMotion={...predicted};
        bias.x=bias.z=bias.heading=0;
      }
    }
    if (swapped || oldReward !== next.reward || oldPaint !== next.paint || oldActivity?.leg !== next.run?.leg ||
      oldActivity?.ready !== next.run?.ready || oldActivity?.done !== next.run?.done ||
      oldActivity?.starts !== next.run?.starts) renderStatus();
  }

  function carVisual(row) {
    const model = row[5];
    const source = assets[model];
    const color = row[9] ?? undefined;
    const fleetColor = color ?? fleetVariants[(-row[0]-1)%fleetVariants.length]?.[1];
    const visual = garage.includes(model) ? buildGarageCar(assets, model, color, vehicleWeather) :
      source ? sourcedCar(source, model, fleetColor) : trafficPlaceholder(model, fleetColor);
    const discardPlates = addSerbianPlates(visual.car, trafficRegistration(Math.abs(row[0]+700)));
    visual.car.visible = false;
    scene.add(visual.car);
    const spec = vehicleSpecs(model);
    const collider = vehicleCollider('vehicle',visual.car,spec.width,spec.length);
    const body = { width:spec.width,length:spec.length,height:spec.height };
    const driveCollider = vehicleBodyCollider('vehicle',body);
    driveCollider.velocity = () => [Math.sin(body.heading)*body.speed,Math.cos(body.heading)*body.speed];
    return { model, source, color: row[9], visual, collider, driveCollider, spec, heightField:11, epochField:12, deckField:13,
      discard() {
        visual.car.removeFromParent();
        discardPlates();
        visual.dispose();
      },
    };
  }
  function playerVisual(pid, character) {
    const type = playerCharacters[character]?.asset;
    const source = assets[type];
    const actor = source ? makePlayerAvatar(scene,assets,character) :
      makePedestrian(scene,riderAssets[pid%riderAssets.length]);
    actor.pedestrian.visible = false;
    return { actor, type, source };
  }

  function personVisual(pid) {
    const character = characters.get(pid);
    const label = document.createElement('span');
    label.className = 'mp-nameplate';
    label.hidden = true;
    labels.append(label);
    return { ...playerVisual(pid, character), label, character, deckField:9 };
  }

  function mergeRows(current,distant,rows,lowRate,tick,initialize) {
    if (lowRate) {
      distant.clear();
      for (const row of lowRate) distant.set(row[0],{row,tick,distant:true});
    }
    const keep=new Map(distant);
    for (const row of rows) keep.set(row[0],{row,tick,distant:false});
    for (const [rowId,sample] of keep) {
      const {row}=sample;
      let entity=current.get(rowId);
      if (entity && entity.samples.at(-1).tick>=sample.tick) {
        entity.distant=sample.distant;
        continue;
      }
      if (entity?.visual && (entity.color!==row[9] || entity.model!==row[5])) {
        entity.discard();
        entity=undefined;
      }
      if (!entity) {
        entity=initialize(row);
        current.set(rowId,entity);
      }
      if (entity.actor && row[7] && entity.fight?.kind!=='down' && entity.nextFight?.kind!=='down') {
        entity.fight={kind:'down',at:performance.now()-knockdownTime+row[7]};
      }
      entity.distant=sample.distant;
      appendMovement(entity,sample.tick,row);
      updateDriveCollider(entity,row);
    }
    for (const [rowId,entry] of current) {
      if (keep.has(rowId)) continue;
      entry.discard?.();
      entry.actor?.pedestrian.removeFromParent();
      entry.label?.remove();
      current.delete(rowId);
    }
  }

  function updateDriveCollider(entity,row) {
    if (!entity.driveCollider) return;
    const [,x,z,heading,speed,,,,,,,y]=row;
    Object.assign(entity.driveCollider.body,{x,z,heading,speed,y});
  }

  function snapshot(message) {
    snapshotClock.observe(message.tick,performance.now());
    if (message.names) roster(message.names);
    transit.receive(message.transit,message.tick);
    mergeRows(cars,farCars,message.cars,message.distant?.[1],message.tick,carVisual);
    reconcile(message.own);
    for (const [id,horn] of remoteHorns) {
      const row=cars.get(id)?.next;
      if (row && horn) horn.move(row[1],row[2],own.car===id);
    }
    mergeRows(people,farPeople,message.players,message.distant?.[0],message.tick,row=>personVisual(row[0]));
    if (message.police || police.size) {
      mergeRows(police,undefined,message.police??[],undefined,message.tick,()=>({actor:makePoliceOfficer(scene,assets.local)}));
    }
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

  function render(dt,now) {
    if (!own || !predicted) return;
    const decay=Math.exp(-dt*16);
    bias.x*=decay;
    bias.z*=decay;
    bias.heading*=decay;
    visualPose=samplePredictedMotion(previousMotion,predicted,elapsed,bias);
    const nearbyTick=snapshotClock.tickAt(now);
    const distantTick=snapshotClock.tickAt(now,'distant');
    const passengerTick=snapshotClock.tickAt(now,'passenger');
    if (Number.isFinite(nearbyTick)) transit.update(visualPose,nearbyTick,dt);
    movingCars=[];
    let upgraded = false;
    const nearby = (x, z) => Math.hypot(x - visualPose.x, z - visualPose.z) < 190;
    for (const entity of people.values()) {
      if (entity.type && !entity.source && nearby(entity.next[1], entity.next[2])) assets.requestDetail(entity.type, prepareDetail);
    }
    for (const [carId,entity] of cars) {
      const isDriver=carId===own.car && own.role==='driver';
      const isRide=carId===own.car && own.role==='passenger';
      const [x,z,h,speed,y]=isDriver
        ? [visualPose.x,visualPose.z,visualPose.heading,driving?.speed??0,visualPose.y]
        : sampleMovement(entity,isRide?passengerTick:entity.distant?distantTick:nearbyTick,dt);
      if (isDriver) entity.renderDeck = visualPose.deck;
      if (entity.model !== 'florida' && !entity.source && nearby(x,z)) {
        if (!assets[entity.model]) assets.requestDetail(entity.model, prepareDetail);
        else if (!upgraded) {
          entity.discard();
          Object.assign(entity, carVisual(entity.next));
          updateDriveCollider(entity,entity.next);
          upgraded = true;
        }
      }
      entity.speed=speed;
      entity.renderY=y;
      const localDrive=isDriver ? driving : null;
      const [steer,brakes,pitch,roll]=entity.renderDrive ?? [0,0,0,0];
      terrain.place(entity.visual.car,x,z,h,entity.spec.wheelbase/2,localDrive?.pitch??pitch,localDrive?.roll??roll,0,y,entity.renderDeck);
      entity.visual.car.visible=true;
      entity.visual.setBraking(Boolean(localDrive?.brakeLights??brakes));
      if (Math.abs(speed)>.1) movingCars.push({id:carId,car:entity.visual.car,speed:Math.abs(speed),reversing:speed<0,spec:entity.spec});
      for (const wheel of entity.visual.wheels) {
        wheel.rotation.x+=speed*dt/(entity.visual.wheelRadius??.275);
        if (wheel.name.startsWith('wheel-front-')) {
          wheel.rotation.order='YXZ';
          wheel.rotation.y=localDrive?.steer??steer;
        }
      }
    }
    for (const entity of police.values()) {
      const [x,z,h,speed]=sampleMovement(entity,nearbyTick,dt);
      posePolice(entity.actor,x,ground(x,z),z,h,speed,entity.next[5],dt);
    }
    for (const [pid,entity] of people) {
      const [x,z,h,speed]=sampleMovement(entity,entity.distant?distantTick:nearbyTick,dt);
      if (entity.type && !entity.source && assets[entity.type] && !upgraded && nearby(x,z)) {
        entity.actor.pedestrian.removeFromParent();
        Object.assign(entity, playerVisual(pid, entity.character));
        upgraded = true;
      }
      const {actor,label}=entity;
      const {pedestrian,animate,pose}=actor;
      const car=entity.next[5] && cars.get(entity.next[5])?.visual.car;
      pedestrian.visible=!entity.next[5] || Boolean(car);
      if (car) {
        const driver=entity.next[6]===1;
        pedestrian.rotation.x=0;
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
        const walkingSurface = (px,pz)=>ground(px,pz,h,entity.renderDeck);
        pedestrian.position.set(x,walkingSurface(x,z),z);
        pedestrian.rotation.y=h;
        animate(speed>.18?speed>3.5?'run':'walk':'idle',dt,speed);
        if (entity.nextFight && now>=entity.nextFight.at) {
          entity.fight=entity.nextFight;
          entity.nextFight=undefined;
        }
        const walkingBlocked = (px,pz,r)=>meleeBlocked(px,pz,r,entity.renderDeck);
        poseMelee(actor,entity.fight,now,entity.next[8] ? h : undefined,walkingSurface,walkingBlocked,reducedMotion,speed);
      }
      const name=names.get(pid)??'Player';
      if (label.textContent!==name) label.textContent=name;
    }
  }

  function update(dt,now,readControls,guard) {
    if (!joined || !own) return;
    telemetry.frames++;
    if (lastFrame!==undefined) collect(telemetry.frameMs,now-lastFrame);
    lastFrame=now;
    if (online && !loading) {
      if (own.role!=='passenger') {
        elapsed+=dt;
        while (elapsed>=motionStep) {
          elapsed-=motionStep;
          // Keep the recoil on the same pending input until the room acknowledges it.
          const npcHit=nextNpcHit;
          const command=[++seq,...(npcHit ? idleInput.slice(1) : readControls())];
          const contact=npcHit && { heading:npcHit.heading, kind:npcHit.kind };
          if (!send({t:'input',input:command,npcHit:contact,horn:hornCar})) break;
          nextNpcHit=undefined;
          const {heading:windupHeading,heavy}=strikeMotion(now) ?? {};
          const input={command,windupHeading,heavy,guard,npcHit};
          if (pending.length < 90) pending.push(input);
          previousMotion={...predicted};
          simulate(input);
        }
      }
      if(now-lastPing>1500) {
        send({t:'ping',at:now});
        lastPing=now;
      }
    }
    render(dt,now);
  }

  function projectLabels(project,position) {
    for (const { actor,label } of people.values()) {
      const p=actor.pedestrian.position;
      if (!actor.pedestrian.visible || Math.hypot(position.x-p.x,position.z-p.z)>54) label.hidden=true;
      else project(label,p.x,p.y+1.94*actor.pedestrian.scale.y,p.z);
    }
  }
  function view() {
    if (!own || !predicted) return;
    const car=cars.get(own.car);
    const vehicle=car?.visual.car;
    if (own.role==='passenger') {
      return {...predicted,x:vehicle?.position.x??predicted.x,z:vehicle?.position.z??predicted.z,
        heading:vehicle?.rotation.y??predicted.heading,y:car?.renderY??predicted.y,speed:car?.speed??driving?.speed,
        deck:vehicle ? car.renderDeck : own.deck,drive:driving,role:own.role,model:own.model,vehicle};
    }
    return {...predicted,...visualPose,drive:driving,role:own.role,model:own.model,vehicle};
  }

  queueMicrotask(() => {
    if (invite!==undefined) connect({t:'invite-peek',invite});
    else enterCity();
  });
  function activityGuide() {
    const run=own?.run;
    if (run && !run.done) {
      const point=checkpointRun[run.leg];
      return {point,title:run.ready?`Checkpoint ${run.leg+1} / ${checkpointRun.length}`:'Ušće checkpoint run',
        detail:run.ready?`Drive through ${point.name}.`:'Starting soon. Keep both lanes clear.'};
    }
  }

  function carColliderAt(x,z,radius,excludeSeated=false,minY=-Infinity,deck) {
    for (const [carId,{ collider, visual, spec, renderDeck }] of cars) {
      if (deck !== undefined && (renderDeck===true)!==deck) continue;
      if ((!excludeSeated || carId!==own?.car) && collider.distance(x,z)<radius &&
          (minY === -Infinity || carRoofAt(visual.car, spec.height, x, z) >= minY)) return collider;
    }
  }

  return { update,view,projectLabels,activityGuide,nearbyPlayer,openTogether,
    carColliderAt,
    collidesWithCar: (...args) => Boolean(carColliderAt(...args)),
    get movingCars() { return movingCars; },
    startHorn() {
      const car=own?.car;
      if (own?.role!=='driver' || !send({t:'horn',car,held:true})) return;
      hornCar=car;
      return () => {
        hornCar=undefined;
        send({t:'horn',car,held:false});
      };
    },
    seat(preferOwned) { send({t:'seat',preferOwned}); },
    punch(target,heading,left,action,heavy,npcOnly) {
      send({t:'punch',target,heading,left,action,heavy:heavy||undefined,npcOnly:npcOnly||undefined});
    },
    npcHit(heading,kind,down) {
      if (own?.role==='foot' && !own.down && !own.stagger && own.police!=='warning' && !nextNpcHit?.down) {
        nextNpcHit={heading,kind,down};
      }
    },
    *meleeTargets(now) {
      for (const [id,entity] of people) {
        const { pedestrian }=entity.actor;
        if (pedestrian.visible && !entity.next[5] && !entity.next[7] && !police.get(id)?.next[5] &&
            (entity.fight?.kind!=='down' || now-entity.fight.at>=knockdownTime)) {
          yield { id,position:pedestrian.position };
        }
      }
    },
    sayRemark(index) { send({t:'remark',index}); },
    get present() { return joined && Boolean(own); },
    get ready() { return online && !loading; },
    get open() { return dialog.open || garageDialog.open; },
    get role() { return own?.role; },
    get own() { return own; },
    get mapPlayers() { return online ? mapPlayers : []; },
    get engineCar() { return cars.get(own?.owned)?.visual.car; },
    get markers() { return {cars,people}; },
    telemetry,
  };
}
