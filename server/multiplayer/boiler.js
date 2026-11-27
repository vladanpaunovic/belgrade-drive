import { newBoiler, stepBoiler, walkBoiler } from '../../src/boiler-campaign.js';

// A crew keeps the same story through seat changes and reconnects.
export function sharedBoiler({ players, vehicles, send, fail, clock, busy }) {
  const crews=new Set();
  const tell=(p,msg)=>fail(p.ws,msg);
  function start(p) {
    if (p.boiler && p.boiler.state.step!=='done') return;
    const car=vehicles.get(p.car);
    const driver=players.get(car?.driver), runner=players.get(car?.passenger);
    if (!driver || !runner || Math.abs(car.dynamics.speed)>.7) return tell(p,'Park with a friend in your car to start Žika’s story.');
    if ([driver,runner].some(person=>(person.boiler && person.boiler.state.step!=='done') || busy(person))) return tell(p,'Finish your current crew job first.');
    for (const person of [driver,runner]) release(person);
    const crew={driver:driver.id,runner:runner.id,car:car.id,state:newBoiler(),seq:0,last:clock(),ready:0};
    crews.add(crew);
    driver.boiler=runner.boiler=crew;
  }
  function cue(crew,line) {
    crew.cue=line;
    crew.seq++;
    crew.ready=clock()+(line==='sit'?13000:900);
  }
  function act(p, expected) {
    const crew=p.boiler;
    if (!crew || crew.state.step!==expected || clock()<crew.ready) return;
    const s=crew.state, car=vehicles.get(crew.car);
    if (s.step==='caught' || s.step==='missed') {
      if (!car || p.car!==car.id || Math.abs(car.dynamics.speed)<1 || clock()-crew.ready<5000) return;
      s.step='done';
      cue(crew,'home');
      return;
    }
    const line=stepBoiler(s,{...p,driving:!!p.car},car,p.id!==crew.driver);
    if (line) cue(crew,line);
  }
  function tick() {
    const now=clock();
    for (const crew of crews) {
      const dt=Math.min(.25,Math.max(0,(now-crew.last)/1000));
      crew.last=now;
      const escort=players.get(crew.driver);
      if (!escort?.ws || !players.get(crew.runner)?.ws) continue;
      const line=walkBoiler(crew.state,dt,{x:escort.x,z:escort.z,driving:!!escort.car});
      if (line) cue(crew,line);
    }
  }
  function release(p) {
    const crew=p.boiler;
    if (!crew) return;
    for (const id of [crew.driver,crew.runner]) {
      const member=players.get(id);
      if (member?.boiler===crew) {
        delete member.boiler;
        if (member!==p && crew.state.step!=='done') send(member.ws,{t:'notice',message:'Your partner left Žika’s story.'});
      }
    }
    crews.delete(crew);
  }
  function snapshot(p) {
    const c=p.boiler;
    if (!c) return;
    const car=vehicles.get(c.car);
    return {...c.state,walked:Number(c.state.walked.toFixed(4)),seconds:Math.ceil(c.state.seconds),partner:c.runner===p.id,
      parked:car?{x:car.x,z:car.z}:null,car:c.car,seq:c.seq,cue:c.cue};
  }
  return {start,act,tick,release,snapshot};
}
