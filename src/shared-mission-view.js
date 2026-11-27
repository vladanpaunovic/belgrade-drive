import { makePedestrian } from './actors.js';
import { loadActor } from './asset-models.js';
import { mikiStoryClip } from './miki-story.js';
import { createSatireSet } from './satire-set.js';
import { missionGap, sharedMissions } from './shared-missions.js';
import durations from './voice-durations.json';
import { satireClip } from './voice-lines.js';

const compass=['N','NE','E','SE','S','SW','W','NW'];
const labelClass='mp-nameplate';
const channel='shared-mission';

export function createSharedMissionView({scene,ground,assets,sound,profile,labels,onComplete}) {
  const loadedActors=new Map();
  const voice=document.getElementById('shared-mission-line');
  let definition, own, mission, status, stage, currentScene, noticeAt=0, lines=[];
  let seenCompletion;
  const placedLabels=[];
  const clearSpeech=()=>{
    lines=[];
    voice.hidden=true;
    sound.stopSpeech(channel);
  };

  function clearStage() {
    currentScene?.set.dispose();
    currentScene=undefined;
    for (const {node} of placedLabels) node.remove();
    placedLabels.length=0;
  }

  function clear() {
    clearSpeech();
    clearStage();
    own=mission=status=stage=definition=undefined;
  }

  function caption(label,[x,z],height) {
    const node=document.createElement('span');
    node.className=labelClass;
    node.textContent=label;
    node.hidden=true;
    labels.append(node);
    placedLabels.push({node,x,z,height});
  }

  function drawStage() {
    if (!stage || currentScene) return;
    const episode=mission.episode;
    const set=createSatireSet(scene,ground,episode?.color??'#62755e');
    const drawn={set};
    currentScene=drawn;
    const person=stage.actor??(episode && {name:episode.name, asset:episode.id==='students'?'commuter':`satire/${episode.id}.glb`});
    if (person) {
      const point=episode?.actor??stage.at;
      const [x,z]=point;
      caption(person.name,point,1.94);
      if (episode) set.prop(episode.prop,[x-1.55,z+.85]);
      if (!loadedActors.has(person.asset)) {
        loadedActors.set(person.asset,Promise.resolve(assets[person.asset]??loadActor(person.asset)).catch(()=>assets.local));
      }
      void loadedActors.get(person.asset).then(asset=>{
        if (currentScene!==drawn || !asset) return;
        drawn.actor=makePedestrian(set.root,asset);
        drawn.actor.pedestrian.position.set(x,ground(x,z),z);
      });
    }
    const object=stage.kind==='turn'?'sign':stage.kind==='drive' && stage.heading!==undefined?'gate':stage.object;
    if (object) drawn.prop=set.prop(object,stage.at,stage);
    for (const option of stage.options??[]) {
      set.prop('proof',option.at,option);
      caption(option.label,option.at,1.27);
    }
  }

  function sync(next) {
    const previous=status;
    own=next;
    status=next.mission;
    mission=status && (sharedMissions.get(status.key)??(definition?.id===status.id?definition.mission:undefined));
    stage=mission?.stages[status.index];
    if (previous?.id!==status?.id) clearSpeech();
    if (previous?.id!==status?.id || previous?.index!==status?.index) clearStage();
    if (!mission || !status) return;
    if (previous?.id===status.id && status.last && previous.last?.revision!==status.last.revision) {
      const finished=mission.stages[status.last.index];
      if (finished && missionGap(own,finished.at??ownPoint())<42) {
        const index=status.last.index;
        if (finished.exchange) lines.push(...finished.exchange.map(([who,line],i)=>({
          speaker:who==='miki'?profile.name:mission.episode.name,line,clip:mikiStoryClip('students',`${index+1}-${i+1}`),
        })));
        else if (finished.line) lines.push({
          speaker:finished.actor?.name??mission.episode?.name,line:finished.line,
          clip:finished.clip??(mission.episode && satireClip(mission.id,index)),
        });
      }
    }
    if (status.done && seenCompletion!==status.id) {
      seenCompletion=status.id;
      onComplete(mission,status.id);
    }
  }

  function ownPoint() { return [own.x,own.z]; }

  function guide() {
    if (!status || !mission) return;
    const team=status.partners?` · ${status.partners+1} together`:'';
    if (status.done) return {title:mission.title, detail:status.done, shared:true, progress:`Complete${team}`};
    let at=stage.at;
    let detail=stage.hint;
    let label=stage.label;
    let alternative;
    let options;
    let inReach=false;
    if (stage.kind==='trunk') {
      at=status.trunk;
      if (!at) detail='Call your car to a clear curb from Online, or wait for it to stop.';
    } else if (stage.kind==='carry' && status.carrier) {
      at=stage.drop??status.trunk;
      label=stage.dropLabel??'Load crate';
      detail=typeof status.carrier==='string'?`${status.carrier} has the crate. Meet at the drop-off.`:
        stage.carryHint??'Take the crate to the back of the parked car.';
    } else if (stage.kind==='choice') {
      options=stage.options;
      const nearest=options.filter(option=>missionGap(own,option.at)<3.4)
        .sort((a,b)=>missionGap(own,a.at)-missionGap(own,b.at))[0];
      label=nearest?.label;
      at=nearest?.at??stage.at;
    }
    if (stage.kind==='report') {
      inReach=own.role==='driver' && missionGap(own,at)<9 && Math.abs(own.drive?.[0]??Infinity)<stage.speed;
    } else if (label && at && own.role==='foot' && typeof status.carrier!=='string' &&
      stage.kind!=='drive' && stage.kind!=='stop') {
      inReach=missionGap(own,at)<(['trunk','choice'].includes(stage.kind)||status.carrier?3.3:stage.reach??4.8);
      if (inReach) alternative=stage.alternative?.label;
    }
    if (stage.kind==='turn') detail+=` Currently ${compass[status.facing??stage.initial]}.`;
    if (stage.kind==='timing') detail+=` ${status.green?'Green now':'Red'} · ${status.words??0}/${stage.words.length}`;
    if (stage.kind==='deadline') detail+=` ${status.seconds} s left.`;
    const point=at && {x:at[0],z:at[1],name:stage.name};
    return {title:mission.title, detail, point, shared:true, action:inReach?label:undefined,
      alternative, path:stage.via && [...stage.via,at], options, progress:`${status.index+1}/${mission.stages.length}${team}`};
  }

  function draw(dt,now) {
    if (lines.length && now>=noticeAt) {
      const {speaker,line,clip}=lines.shift();
      voice.textContent=speaker?`${speaker} · ${line}`:line;
      voice.hidden=false;
      noticeAt=now+(durations[clip]??Math.max(2.4,line.length/16))*1000+350;
      if (clip) sound.speak(clip,channel);
    } else if (!voice.hidden && now>=noticeAt) voice.hidden=true;
    if (stage && missionGap(own,stage.at??status.trunk??ownPoint())<125) drawStage();
    if (!currentScene) return;
    const {actor,prop}=currentScene;
    if (actor) {
      const p=actor.pedestrian.position;
      if (Math.hypot(own.x-p.x,own.z-p.z)<20) actor.pedestrian.rotation.y=Math.atan2(own.x-p.x,own.z-p.z);
      actor.animate('idle',dt);
    }
    if (stage.kind==='turn' && prop) prop.point.rotation.y=Math.PI-(status.facing??stage.initial)*Math.PI/4;
    if (stage.kind==='timing') prop?.signal(status.green);
    if (stage.kind==='carry' && prop) prop.group.visible=!status.carrier;
  }

  return {
    clear,sync,guide,draw,
    define(id,mission) { definition={id,mission}; },
    project(project,position) {
      for (const {node,x,z,height} of placedLabels) {
        if (Math.hypot(position.x-x,position.z-z)<42) project(node,x,ground(x,z)+height,z);
        else node.hidden=true;
      }
    },
    action(alternative) {
      if (!guide()?.action) return;
      return {t:'mission-act',run:status.id,revision:status.revision,alternative};
    },
  };
}
