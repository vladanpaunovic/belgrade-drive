import { courierJobs } from './courier-jobs.js';
import { courierClip, courierScenes } from './courier-lines.js';
import { jobPay } from './economy.js';
import { eventPlaces } from './event-places.js';
import { studentChapter } from './miki-story.js';
import { academicPark, kinoteka, kolarac, kolaracToPark, radeToCinema } from './neighborhood-sites.js';
import { neighborhoodClip, neighborhoodLines } from './neighborhood-lines.js';
import { parkWalk, stops } from './route.js';
import { satireCases } from './satire-cases.js';
import { rainStop } from './shared-places.js';

const walk = (name, at, label, hint, extra) => ({ kind:'walk', name, at, label, hint, ...extra });
const road = (name, path, hint, extra) => ({ kind:'drive', name, at:path.at(-1), via:path.slice(0,-1), hint, ...extra });
const actor = (name, asset) => ({ name, asset });
const recording = (scenes,clip,key,index) => ({line:scenes[key][index][1],clip:clip(key,index)});

const photo = {
  id:'photo', title:'A photo for Žika', outcome:'Žika can send his granddaughter a photo from home.',
  pay:jobPay.photo, payout:'story:photo',
  stages:[
    road(stops[0].name,stops[0].path,stops[0].instruction),
    walk('Akademski park gate',[-19.65,-178.4],'Take the second print','Meet Vera on foot at the park gate.',{
      actor:actor('Vera','commuter'), ...recording(courierScenes,courierClip,'print',0), object:'proof',
    }),
    road(stops[1].name,stops[1].path,stops[1].instruction),
    walk(stops[2].name,[-476,-541.4],'Hand over photo',stops[2].instruction,{
      actor:actor('Žika','local'), via:stops[2].path,
      ...recording(courierScenes,courierClip,'handoff',2),
    }),
  ],
};

const komsiluk = {
  id:'komsiluk', title:'Two seats by the aisle', outcome:'Luka saved the row. Rade knows where to find you.',
  stages:[
    walk(kolarac.name,kolarac.point,'Take the tickets','Find Jelena by the programme board at Kolarac.',{
      actor:actor('Jelena','walker'), ...recording(neighborhoodLines,neighborhoodClip,'tickets',0),
    }),
    walk(academicPark.name,academicPark.point,'Give Rade the tickets','Find Rade near Dositej’s monument.',{
      actor:actor('Rade','rade'), via:kolaracToPark, ...recording(neighborhoodLines,neighborhoodClip,'invite',0),
    }),
    walk(kinoteka.name,kinoteka.point,'Reserve the seats','Ask Luka to save Rade’s usual row at Kinoteka.',{
      actor:actor('Luka','neighbor'), via:radeToCinema, ...recording(neighborhoodLines,neighborhoodClip,'reserve',0),
    }),
    walk(kinoteka.name,kinoteka.point,'Leave the spare for someone','Leave the spare at the box office, or keep it for a friend.',{
      actor:actor('Luka','neighbor'), alternative:{label:'Keep the spare',outcome:'You have a spare for a friend. Rade’s seat is saved.'},
    }),
  ],
};

const park = {
  id:'park', title:'Akademski park walk', outcome:'You reached the circular garden.',
  stages:parkWalk.map(stop=>walk(stop.name,stop.path.at(-1),'',stop.instruction,{via:stop.path.slice(0,-1)})),
};

const rain = {
  id:'rain', title:'Rain pickup', outcome:'Vera’s bags are out of the rain.',
  stages:[walk(rainStop.name,[rainStop.x,rainStop.z],'Collect the bags',
    'Meet Vera on foot under the museum canopy.',{
      actor:actor('Vera','commuter'), reach:10, line:'Eto, suve kese. Vi možete kući da se sušite.',
    })],
};

const deliveries = courierJobs.map((job,index)=>({
  id:`delivery:${index}`, title:job.title, pay:job.amount, repeatable:true,
  outcome:`The ${job.parcel} got to ${job.place.name}.`,
  stages:[
    {kind:'trunk', name:'Your car', label:`Collect ${job.parcel}`, hint:`Park and take the ${job.parcel} from the back of your car.`},
    road(job.place.name,job.road,`Drive the ${job.parcel} to ${job.place.name}.`),
    walk(job.place.name,job.place.point,`Hand over ${job.parcel}`,`Take the ${job.parcel} to the person waiting on the pavement.`,{
      actor:actor('Volunteer','commuter'),
    }),
  ],
}));

const political = [...satireCases,studentChapter].map(episode=>({
  id:episode.id,title:episode.title,outcome:episode.outcome,episode,
  pay:episode===studentChapter ? 0 : jobPay.satire,payout:`satire:${episode.id}`,
  stages:episode.stages.map(stage=>({
    ...stage, name:stage.label, at:stage.at??stage.options?.[0].at??episode.actor,
    actor:stage.kind==='talk'?actor(episode.name,episode===studentChapter?'commuter':`satire/${episode.id}.glb`):undefined,
    hint:stage.hint??`Find ${episode.name} near ${episode.area} and speak on foot.`,
    drop:stage.to==='fixture'?[episode.actor[0]-1.55,episode.actor[1]+.85]:undefined,
  })),
}));

export const sharedMissions = new Map(
  [photo,komsiluk,park,rain,...deliveries,...political].map(mission=>[mission.id,mission]),
);
export const deliveryMission = job=>deliveries[courierJobs.indexOf(job)]?.id;

export function cityEventMission(event, diversion) {
  const place=eventPlaces[event.place];
  const traffic=event.kind==='traffic';
  if (!place || (traffic && !diversion)) return;
  return {
    id:`event:${event.id}`,title:traffic?`Diversion · ${place.name}`:event.title,pay:jobPay[event.kind],
    payout:`event:${event.id}`,event:event.id,
    outcome:traffic?'Dispatch confirmed the diversion.':'The volunteer has programmes for visitors.',
    stages:traffic ? [
      road('Check the approach',diversion.paths[0],'Follow the diversion and cross the checkpoint at 30 km/h or less.',{speed:30/3.6}),
      road('Radio in',diversion.paths[1],'Stop at the second checkpoint and report to dispatch.',{kind:'report',label:'Report diversion',speed:.65}),
    ] : [
      {kind:'trunk',name:'Your car',label:'Collect programmes',hint:'Park and take the programmes from the back of your car.'},
      walk(place.name,place.point,'Hand over programmes','Find the volunteer outside the venue.',{actor:actor('Volunteer','commuter')}),
    ],
  };
}

export function missionTrunk(car, length) {
  const distance=length/2+.65;
  return [car.x-Math.sin(car.heading)*distance,car.z-Math.cos(car.heading)*distance];
}

export const missionGap = (body,[x,z]) => Math.hypot(body.x-x,body.z-z);
