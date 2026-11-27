import { boilerGuide, boilerAction, chapter, newBoiler, stepBoiler, validBoiler, walkBoiler, zikaPoint } from './boiler-campaign.js';
import { boilerClip, boilerLines } from './boiler-lines.js';
import { createBoilerScene } from './boiler-scene.js';
import durations from './voice-durations.json';

const byId=id=>document.getElementById(id);
const speakers={zika:'Žika',jelena:'Lena',vera:'Vera',milica:'Milica',rade:'Obućar',komsinica:'Žikina ćerka'};
function write(el,value) { if(el.textContent!==value) el.textContent=value; }
export function createBoilerStory({scene,people,ground,profile,world,car,sound,network,navigation,notice,startSolo,markPaid,unlocked,sit}) {
  const saveKey='belgrade-drive.bojler.v1.'+profile.character;
  const tickets=byId('boiler-tickets'), hud=byId('boiler-objective'), action=byId('boiler-act'), extra=byId('boiler-extra');
  const sub=byId('boiler-subtitle'), detail=byId('boiler-detail'), title=byId('boiler-title'), number=byId('boiler-chapter');
  let saved, pinned=false, lastSave=-1;
  try { const data=JSON.parse(localStorage.getItem(saveKey)); if(validBoiler(data)) saved=data; } catch { /* Session play still works. */ }
  let visuals, context, current, shared, parked, actionText, extraText, routeStamp, lastSeq, cue, index, delay, playedWindow=false, playedRide=false;
  let lastYaw, rejoinEscort=false, sinceGlass=0, sinceLid=0;
  let endingDrive=0, clock=0, active=false, homeSent=false;
  function save() {
    if (!saved) return;
    try { localStorage.setItem(saveKey,JSON.stringify(saved)); } catch { /* Keep session progress. */ }
  }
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
    pinned=false;active=false;routeStamp=undefined;endingDrive=0;actionText=extraText=null;
    if (tickets.open) tickets.close();
    silence();save();hud.hidden=true;world.classList.remove('boiler-active');
    visuals?.update(null);
  }
  byId('phone-boiler').addEventListener('click',()=>{
    byId('phone').close();
    if (network().active) {
      if (network().own?.boiler) {
        network().leaveBoiler();notice('Left Žika’s story.');
      } else network().startBoiler();
      return;
    }
    if (pinned) { suspend();navigation.clear();notice('Žika’s story is saved. Resume it from the phone.');return; }
    if (!saved && !unlocked()) { notice('Deliver the photo to Žika at the Outer Stambol Gate first.');return; }
    if (saved?.step==='done') { speak('home');pinned=true;return; }
    saved??=newBoiler();rejoinEscort=saved.step==='escort';save();startSolo();pinned=true;routeStamp=undefined;
  });
  function advance() {
    if (!context || !current) return;
    if (shared) {network().stepBoiler(current.step);return;}
    const line=stepBoiler(current,context,parked);
    if (!line) return;
    if (line==='hire') markPaid();
    if (line==='sit') sit();
    save();
    speak(line);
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
  extra.addEventListener('click',()=>{
    if (!extraText || shared) return;
    if (current.step==='arm') {
      current.pot=!current.pot;
    } else if (current.step==='sit' && !current.photo) {
      current.photo=true;notice('Vera’s second print is tucked inside Žika’s coat.');
    }
    save();
  });
  function update(dt,position,driving,speed,paused) {
    const mp=network();
    shared=mp.active;
    const state=shared?mp.own?.boiler:pinned?saved:null;
    if (!state) {
      if (active) suspend();
      lastSeq=undefined;current=null;homeSent=false;
      // The loose passenger window is audible from the opening drive until Žika fixes it.
      if (!shared && !paused && driving && Math.abs(speed)>2 && (!saved || !saved.fixed)) {
        sinceGlass+=dt;
        if(sinceGlass>6) {sound.storyFoley('window');sinceGlass=0;}
      }
      return;
    }
    active=true;hud.hidden=false;world.classList.add('boiler-active');
    current=state;context={x:position.x,z:position.z,driving};
    const ride=shared?mp.markers.cars.get(state.car)?.visual.car:car;
    parked=shared?state.parked:car.position;
    visuals??=createBoilerScene(scene,people,ground);
    if (shared && lastSeq!==state.seq) {
      if (state.cue && (lastSeq!==undefined || state.step==='done')) speak(state.cue);
      lastSeq=state.seq;
    }
    if (!paused) {
      clock+=dt;
      sinceLid+=dt;
      if (!shared && driving && ['shoes','chair','lena','tickets'].includes(state.step) && Math.abs(speed)>2 &&
        lastYaw!==undefined && Math.sin(car.rotation.y-lastYaw)>.01 && sinceLid>4) {
        sound.storyFoley('lid');sinceLid=0;
      }
      lastYaw=driving?car.rotation.y:undefined;
      dialogue(dt);
      if (!shared && !playedWindow && ['pot','shoes','chair'].includes(state.step) && driving && !cue) {
        if (!state.fixed && Math.abs(speed)>2) {sound.storyFoley('window');speak('window');state.fixed=true;save();}
        playedWindow=!!state.fixed;
      }
      if (!playedRide && driving && Math.abs(speed)>2 && !cue && state.step==='tickets') {speak('ride');playedRide=true;}
      if (!shared && state.step==='escort') {
        if (rejoinEscort && !driving && Math.hypot(position.x-zikaPoint(state)[0],position.z-zikaPoint(state)[1])<5) rejoinEscort=false;
        const result=rejoinEscort?undefined:walkBoiler(state,dt,context,state.pot);
        if (result) {sound.storyFoley('brake');speak(result);save();}
        else if (clock-lastSave>=1) {lastSave=clock;save();}
      }
      if (state.outcome && state.step!=='done' && !cue && driving && Math.abs(speed)>1) {
        endingDrive+=dt;
        if(endingDrive>3 && (!homeSent || endingDrive>8)) {
          if(shared) {mp.stepBoiler(state.step);homeSent=true;endingDrive=0;}
          else {state.step='done';speak('home');save();}
        }
      }
      if (state.step==='done' && !cue && !shared) {suspend();navigation.clear();return;}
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
    extraText=null;
    if(!shared && label && state.step==='arm') extraText=state.pot?'Leave the pot in the Yugo':'Carry Vera’s pot';
    if(!shared && label && state.step==='sit' && !state.photo) {
      try {if(localStorage.getItem('belgrade-dorcol-1998')==='1') extraText='Tuck the photo into his coat';} catch { /* Optional keepsake. */ }
    }
    action.hidden=!label;extra.hidden=!extraText;
    if(label) write(action,label);
    if(extraText) write(extra,extraText);
    write(title,guide.title);write(number,chapter(state)+' / 3');
    write(detail,rejoinEscort && !shared?'Return to Žika on the station forecourt to continue your walk.':state.step==='escort' && state.partner?'Give Lena both tickets to hold the coach while your partner walks with Žika.':
      state.step==='arm' && state.partner?'Meet Lena at the coach while your partner stays with Žika.':guide.detail);
    const atErrand=['hire','pot','shoes','chair','lena'].includes(cue);
    visuals.update(atErrand?{...state,step:cue}:state,position,ride,paused?0:dt,shared,state.pot);
  }
  return {update,act,suspend,get active(){return active;},get speaking(){return !!cue;},get ticketsOpen(){return tickets.open;},
    get action(){return actionText;},get goal(){
      if(!active || !current) return;
      return current.step==='escort' && !current.partner && current.walked<.99?zikaPoint(current):boilerGuide(current,parked).point;
    }};
}
