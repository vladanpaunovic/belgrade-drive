import { boilerGuide, boilerAction, chapter, zikaPoint } from './boiler-campaign.js';
import { boilerClip, boilerLines } from './boiler-lines.js';
import { createBoilerScene } from './boiler-scene.js';
import durations from './voice-durations.json';

const byId=id=>document.getElementById(id);
const speakers={zika:'Žika',jelena:'Lena',vera:'Vera',milica:'Milica',rade:'Obućar',komsinica:'Žikina ćerka'};
function write(el,value) { if(el.textContent!==value) el.textContent=value; }
export function createBoilerStory({scene, people, ground, profile, world, sound, network, navigation, notice}) {
  const tickets=byId('boiler-tickets'), hud=byId('boiler-objective'), action=byId('boiler-act');
  const sub=byId('boiler-subtitle'), detail=byId('boiler-detail'), title=byId('boiler-title'), number=byId('boiler-chapter');
  let visuals, current, parked, actionText, routeStamp, lastSeq, cue, index, delay, playedRide=false;
  let endingDrive=0, active=false, homeSent=false;

  function silence() { cue=null; sub.hidden=true; sound.stopSpeech('bojler'); }
  function speak(id) {
    if (!boilerLines[id]) return;
    silence();cue=id;index=0;delay=0;
    sound.preloadSpeech(boilerLines[id].map((_,i)=>boilerClip(id,i)));
  }
  function dialogue(dt) {
    if (!cue) return;
    delay-=dt;
    if (delay>0) return;
    const entry=boilerLines[cue][index];
    if (!entry) { silence();return; }
    const [speaker,line]=entry, clip=boilerClip(cue,index++);
    write(sub.firstElementChild,speakers[speaker]);
    write(sub.lastElementChild,line);sub.hidden=false;
    sound.speak(clip,'bojler',visuals?.mouth(speakers[speaker]));
    delay=Math.max(2.1,(durations[clip]??line.length/14)+.4);
  }
  function suspend() {
    active=false;routeStamp=lastSeq=undefined;endingDrive=0;actionText=null;playedRide=homeSent=false;
    if (tickets.open) tickets.close();
    silence();hud.hidden=true;world.classList.remove('boiler-active');
    visuals?.update(null);
  }
  byId('phone-boiler').addEventListener('click',()=>{
    byId('phone').close();
    const mp = network();
    if (mp.own?.boiler) {
      if (mp.leaveBoiler()) notice('Left Žika’s story.');
    } else if (!mp.startBoiler()) notice('Wait until you reconnect to start this story.');
  });
  function advance() {
    if (current) network().stepBoiler(current.step);
  }
  function act() {
    if (!active || !actionText) return false;
    actionText=undefined;action.hidden=true;
    if (current.step==='tickets') {
      tickets.showModal();speak('tickets');
      dialogue(0);
    } else advance();
    return true;
  }
  action.addEventListener('click',act);
  byId('boiler-read').addEventListener('click',()=>{
    tickets.close();
    if(current?.step==='tickets') advance();
    byId('world').focus({preventScroll:true});
  });
  function update(dt,position,driving,speed,paused) {
    const mp=network();
    const state=mp.own?.boiler;
    if (!state) {
      if (active) suspend();
      current=null;
      return;
    }
    active=true;hud.hidden=false;world.classList.add('boiler-active');
    current=state;
    const context={x:position.x,z:position.z,driving};
    const ride=mp.markers.cars.get(state.car)?.visual.car;
    parked=state.parked;
    visuals??=createBoilerScene(scene,people,ground);
    if (lastSeq!==state.seq) {
      if (state.cue && (lastSeq!==undefined || state.step==='done')) speak(state.cue);
      lastSeq=state.seq;
    }
    if (!paused || tickets.open) dialogue(dt);
    if (!paused) {
      if (!playedRide && driving && Math.abs(speed)>2 && !cue && state.step==='tickets') {speak('ride');playedRide=true;}
      if (state.outcome && state.step!=='done' && !cue && driving && Math.abs(speed)>1) {
        endingDrive+=dt;
        if (endingDrive>(homeSent?8:3) && mp.stepBoiler(state.step)) {homeSent=true;endingDrive=0;}
      }
    }
    const guide=boilerGuide(state,parked);
    if(routeStamp!==state.step) {
      routeStamp=state.step;
      if (guide.point && (['hire','pot','shoes','chair','lena','tickets'].includes(state.step) || Math.hypot(position.x-guide.point[0],position.z-guide.point[1])>150)) {
        const [x,z]=guide.point;
        void navigation.start({x,z,name:guide.title}).catch(()=>{});
      } else navigation.clear();
      if(state.step==='escort') sound.storyFoley('brake');
    }
    let label=boilerAction(state,context,parked,state.partner);
    if (cue || paused) label=undefined;
    if (label && state.step==='chair' && profile.character==='student') label='Trade Milica’s crate for the chair';
    if (label && state.step==='sit' && profile.character==='caci') label='Sit quietly beside Žika';
    if (label && state.step==='pot' && profile.character==='miki') label='Take Vera her pot back';
    actionText=label;
    action.hidden=!label;
    if(label) write(action,label);
    write(title,guide.title);write(number,chapter(state)+' / 3');
    write(detail,state.step==='escort' && state.partner?'Give Lena both tickets to hold the coach while your partner walks with Žika.':
      state.step==='arm' && state.partner?'Meet Lena at the coach while your partner stays with Žika.':guide.detail);
    const atErrand=['hire','pot','shoes','chair','lena'].includes(cue);
    visuals.update(atErrand?{...state,step:cue}:state,position,ride,paused?0:dt,true,state.pot);
  }
  return {update,act,suspend,get active(){return active;},get ticketsOpen(){return tickets.open;},
    get action(){return actionText;},get goal(){
      if(!active || !current) return;
      return current.step==='escort' && !current.partner && current.walked<.99?zikaPoint(current):boilerGuide(current,parked).point;
    }};
}
