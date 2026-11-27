import { randomUUID } from 'node:crypto';
import { currentCityEvents, cityEventsSnapshot } from '../city-events.js';
import { findDispatchRoute } from '../../src/dispatch-route.js';
import { eventPlaces } from '../../src/event-places.js';
import { cityEventMission, missionGap, missionTrunk, sharedMissions } from '../../src/shared-missions.js';
import { vehicleSpecs } from '../../src/vehicles.js';

const windowMs = 4300;
const isDriving = stage => ['drive','stop','report'].includes(stage.kind);

export function createSharedMissions({ players, vehicles, map, clock, send, fail, readEvents=cityEventsSnapshot, bulletin }) {
  const runs=new Map();
  const activeByMission=new Map();

  const tell=(player,text)=>send(player.ws,{t:'notice',message:text});
  const reject=(player,text)=>fail(player.ws,text,'mission');
  const current=player=>runs.get(player.mission);
  const trunk=car=>missionTrunk(car,vehicleSpecs(car.model).length);

  function leave(player) {
    const run=current(player);
    player.mission=undefined;
    if (!run) return;
    run.members.delete(player.id);
    if (run.carrier===player.id) {
      run.carrier=undefined;
      run.carryCar=undefined;
      run.revision++;
    }
    if (run.members.size) return;
    runs.delete(run.id);
    if (activeByMission.get(run.mission.id)===run) activeByMission.delete(run.mission.id);
  }

  function join(player,run) {
    if (run===current(player)) return;
    if (current(player) && !current(player).done) return reject(player,'Leave your current mission before joining another.');
    leave(player);
    player.mission=run.id;
    run.members.add(player.id);
    sendDefinition(player);
    tell(player,run.members.size===1?`Started ${run.mission.title}.`:`Joined ${run.mission.title}.`);
  }

  async function start(player,key) {
    if (typeof key!=='string' || key.length>180) return;
    if (current(player) && !current(player).done && current(player).mission.id!==key) {
      return reject(player,'Leave your current mission before starting another.');
    }
    const existing=activeByMission.get(key);
    if (existing) return join(player,existing);
    if (key==='rain' && !bulletin?.current().wetJob) return reject(player,'You can help Vera when the bulletin confirms heavy rain.');
    let mission=sharedMissions.get(key);
    if (!mission && key.startsWith('event:')) {
      if (player.checkingEvent) return;
      player.checkingEvent=true;
      try {
        const {events,statuses}=await readEvents();
        const event=currentCityEvents(events,clock()).find(event=>`event:${event.id}`===key && event.playable && statuses[event.kind]==='live');
        if (!event) return reject(player,'That listing is unavailable. Choose a current event or pick a job in Wallet.');
        const {point,road}=eventPlaces[event.place];
        const diversion=event.kind==='traffic' && findDispatchRoute(map.dispatchRoads(...point),point,road,map.collide);
        mission=cityEventMission(event,diversion);
      } catch {
        return reject(player,'Could not check that listing. Try again or pick a job in Wallet.');
      } finally {
        player.checkingEvent=false;
      }
      if (!players.has(player.id) || !player.ws) return;
    }
    if (!mission) return reject(player,'That mission has no safe route. Pick another mission.');
    const startedWhileChecking=activeByMission.get(key);
    if (startedWhileChecking) return join(player,startedWhileChecking);
    if (current(player) && !current(player).done) return;
    const run={id:randomUUID(),mission,members:new Set(),index:0,revision:0,started:clock(),words:0};
    runs.set(run.id,run);
    activeByMission.set(key,run);
    join(player,run);
  }

  function advance(run,player,alternative) {
    const stage=run.mission.stages[run.index];
    run.last={index:run.index,by:player.name,revision:run.revision+1};
    run.index++;
    run.revision++;
    run.started=clock();
    run.facing=run.lastWindow=run.carrier=run.carryCar=undefined;
    run.words=0;
    if (run.index===run.mission.stages.length) {
      run.done=true;
      run.outcome=alternative ? stage.alternative.outcome : run.mission.outcome;
      activeByMission.delete(run.mission.id);
    }
  }

  function sendDefinition(player) {
    const run=current(player);
    if (run?.mission.event) send(player.ws,{t:'mission-definition',id:run.id,mission:run.mission});
  }

  function action(player,message) {
    const run=current(player);
    if (!run || run.done || message.run!==run.id || message.revision!==run.revision) return;
    const stage=run.mission.stages[run.index];
    const car=vehicles.get(player.car);
    if (isDriving(stage) && !(stage.kind==='report' && player.role==='driver' && car &&
      Math.abs(car.dynamics.speed)<stage.speed && missionGap(car,stage.at)<9)) return;
    if (!isDriving(stage) && player.role!=='foot') return;
    const now=clock();
    if (stage.kind==='deadline' && now-run.started>=stage.seconds*1000) return;
    if (stage.kind==='trunk') {
      const owned=vehicles.get(player.ownedCar);
      if (!owned || Math.abs(owned.dynamics.speed)>=.65 || missionGap(player,trunk(owned))>3.3) return;
    } else if (stage.kind==='choice') {
      const nearest=stage.options.filter(option=>missionGap(player,option.at)<3.4)
        .sort((a,b)=>missionGap(player,a.at)-missionGap(player,b.at))[0];
      if (!nearest) return;
      if (nearest.key!==stage.key) return tell(player,'That isn’t the right tray.');
    } else if (stage.kind==='carry') {
      if (!run.carrier) {
        if (missionGap(player,stage.at)>4.8) return;
        const owned=vehicles.get(player.ownedCar);
        if (!stage.drop && !owned) return tell(player,'Call your car before picking up the crate.');
        run.carrier=player.id;
        run.carryCar=stage.drop?undefined:owned.id;
        run.revision++;
        return;
      }
      if (run.carrier!==player.id) return;
      const targetCar=vehicles.get(run.carryCar);
      const target=stage.drop??(targetCar && Math.abs(targetCar.dynamics.speed)<.65 && trunk(targetCar));
      if (!target || missionGap(player,target)>3.3) return;
    } else if (!isDriving(stage) && missionGap(player,stage.at)>(stage.reach??4.8)) return;

    if (stage.kind==='turn') {
      run.facing=((run.facing??stage.initial)+1)%8;
      if (run.facing!==stage.facing) {
        run.revision++;
        return;
      }
    }
    if (stage.kind==='timing') {
      const elapsed=now-run.started;
      const window=Math.floor(elapsed/windowMs);
      if (elapsed%windowMs<2700) return tell(player,'Wait for the green microphone.');
      if (run.lastWindow===window) return tell(player,'Use the next green light for the second word.');
      run.lastWindow=window;
      run.words++;
      if (run.words<stage.words.length) {
        run.revision++;
        return;
      }
    }
    advance(run,player,Boolean(message.alternative && stage.alternative));
  }

  function tick() {
    const now=clock();
    for (const run of activeByMission.values()) {
      const stage=run.mission.stages[run.index];
      if (stage.kind==='deadline' && now-run.started>=stage.seconds*1000) {
        run.index--;
        run.revision++;
        run.started=now;
        for (const id of run.members) tell(players.get(id),'The edition closed. Pick up a fresh proof and try again.');
      } else if (run.carryCar && !vehicles.has(run.carryCar)) {
        run.carrier=run.carryCar=undefined;
        run.revision++;
      } else if ((isDriving(stage) && stage.kind!=='report') || (stage.kind==='walk' && !stage.label)) {
        for (const id of run.members) {
          const player=players.get(id);
          if (!player?.ws) continue;
          const car=vehicles.get(player.car);
          if (isDriving(stage) ? player.role==='driver' && car && missionGap(car,stage.at)<8 &&
            Math.abs(car.dynamics.speed)<=(stage.speed??(stage.kind==='stop'?.65:Infinity))
            : player.role==='foot' && missionGap(player,stage.at)<4.8) {
            advance(run,player);
            break;
          }
        }
      }
    }
  }

  function status(player) {
    const run=current(player);
    if (!run) return;
    const {mission,index,revision,carrier,done,last}=run;
    const stage=mission.stages[index];
    const car=vehicles.get(run.carryCar??player.ownedCar);
    const now=clock();
    return {
      id:run.id,key:mission.id,index,revision,last,
      done:done?run.outcome:undefined, partners:run.members.size-1,
      green:stage?.kind==='timing'?(now-run.started)%windowMs>=2700:undefined,
      seconds:stage?.kind==='deadline'?Math.max(0,Math.ceil(stage.seconds-(now-run.started)/1000)):undefined,
      facing:run.facing,words:run.words||undefined,
      carrier:carrier?(carrier===player.id?true:players.get(carrier)?.name):undefined,
      trunk:(stage?.kind==='trunk' || (carrier && !stage?.drop)) && car && Math.abs(car.dynamics.speed)<.65?trunk(car):undefined,
    };
  }

  function handle(player,message) {
    switch (message.t) {
      case 'mission-start': void start(player,message.key); break;
      case 'mission-join': {
        const run=runs.get(message.run);
        if (run && !run.done) join(player,run);
        else reject(player,'That group finished or left. Pick a mission to start again.');
        break;
      }
      case 'mission-act': action(player,message); break;
      case 'mission-leave': leave(player); break;
      case 'mission-list':
        send(player.ws,{t:'missions',runs:[...activeByMission.values()].map(run=>[
          run.id,run.mission.title,[...run.members].map(id=>players.get(id)?.name).filter(Boolean).slice(0,3),run.members.size,
        ])});
        break;
      default: return false;
    }
    return true;
  }
  return {handle,leave,status,tick,sendDefinition};
}
