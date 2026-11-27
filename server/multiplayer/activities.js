import { sharedBoiler } from './boiler.js';
import { vehicleSpecs } from '../../src/vehicles.js';
import { courierPickup, courierHandoff, usceMeet, checkpointRun, zemunCafe, rainStop, meetPaint } from '../../src/shared-places.js';

const gap = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

export function createActivities({ players, vehicles, send, fail, clock, bulletin }) {
  const jobs = new Map();
  const campaign=sharedBoiler({players,vehicles,send,fail,clock,busy:p=>p.job && jobs.get(p.job)?.stage!=='done'});
  let id=1;
  let convoy;
  const error=(player,message)=>fail(player.ws,message);
  const near=(player,spot,range)=>gap(vehicles.get(player.car)??player,spot)<=range;
  function update(job,message) {
    for(const pid of [job.driver,job.runner]) {
      const player=players.get(pid);
      if(player) send(player.ws,{t:'notice',message});
    }
  }

  function handle(player,message) {
    const car=vehicles.get(player.car);
    const job=jobs.get(player.job);
    switch(message.t) {
      case 'boiler-start': return campaign.start(player);
      case 'boiler-step': return campaign.act(player,message.step);
      case 'boiler-leave': return campaign.release(player);
      case 'courier-start': {
        if ([car?.driver,car?.passenger].some(id=>players.get(id)?.boiler && players.get(id).boiler.state.step!=='done')) return error(player,'Finish Žika’s story first.');
        if (job && job.stage!=='done') return error(player,'Finish your current courier job first.');
        if (!car?.driver || !car.passenger || Math.abs(car.dynamics.speed)>.65) {
          return error(player,'Meet in a parked car with a driver and a passenger.');
        }
        if (!near(player,courierPickup,44)) return error(player,'Meet Vera in Dorćol first. Pin the pickup on your map.');
        const driver=players.get(car.driver), runner=players.get(car.passenger);
        if ([driver,runner].some(p=>jobs.has(p?.job)&&jobs.get(p.job).stage!=='done')) {
          return error(player,'Your partner is already on a delivery.');
        }
        if (job) release(player);
        const next={id:id++,stage:'pickup',driver:car.driver,runner:car.passenger,car:car.id,transported:false};
        jobs.set(next.id,next);
        driver.job=runner.job=next.id;
        update(next,'Vera: „Za Zemun. Polako, nije televizor. Al’ nemoj da prospeš.”');
        break;
      }
      case 'courier-step': {
        if (!job || job.stage==='done') return error(player,'Start the Dorćol delivery first.');
        if (player.id!==job.runner || player.car) return error(player,'The passenger needs to step out and handle the parcel.');
        const delivery=job.stage==='delivery';
        const target=delivery?courierHandoff:courierPickup;
        const van=vehicles.get(job.car);
        const driver=players.get(job.driver);
        if (!near(player,target,9)) return error(player,`Get closer to ${target.name}.`);
        if (!van || !driver || gap(van,target)>45 || Math.abs(van.dynamics.speed)>.65 ||
          !near(driver,target,48)) return error(player,'Your driver needs to park nearby.');
        if (delivery && !job.transported) return error(player,'Ride together to Zemun with the parcel.');
        job.stage=delivery?'done':'delivery';
        update(job,delivery?'Mile: „Stigla kafa. Eto, most ipak radi.”':
          'Vera: „Vozač neka gleda put, ti gledaj mapu. Nemoj obrnuto.”');
        break;
      }
      case 'courier-guide': {
        if (!job || job.stage==='done' || job.runner!==player.id) return error(player,'The navigator can share this route.');
        job.guided=job.stage;
        const driver=players.get(job.driver);
        send(driver?.ws,{t:'notice',message:`${player.name} pinned the next stop on your map.`});
        break;
      }
      case 'meet-inspect': {
        if (!near(player,usceMeet,65)) return error(player,'Look for the car meet at Ušće.');
        if (player.car) return error(player,'Step out of the car to look around.');
        const parked=[...vehicles.values()].filter(vehicle=>vehicle.owner && near(player,vehicle,5.5) &&
          Math.abs(vehicle.dynamics.speed)<.65).sort((a,b)=>gap(a,player)-gap(b,player))[0];
        if (!parked) return error(player,'Walk within a few metres of a parked classic.');
        const owner=players.get(parked.owner);
        const paint=owner?.paint?' · Ušće steel blue':'';
        send(player.ws,{t:'notice',message:`${vehicleSpecs(parked.model).name} · ${owner?.name??'Guest'}${paint}`});
        break;
      }
      case 'convoy': {
        if (!car || player.role!=='driver' || !near(player,usceMeet,69) || Math.abs(car.dynamics.speed)>.8) {
          return error(player,'Park a classic at Ušće and take the driver’s seat.');
        }
        if (!convoy || convoy.until<clock()) convoy={id:id++, starts:clock()+10_000,until:clock()+12*60_000};
        if (convoy.starts<=clock()) return error(player,'A checkpoint run is already on the road.');
        player.run={id:convoy.id,leg:0,car:car.id,done:false,starts:convoy.starts};
        send(player.ws,{t:'notice',message:'Ušće checkpoint run starts in a few seconds. Your friends can join from Together.'});
        break;
      }
      case 'meet-paint': {
        if (!player.meetReward) return error(player,'Finish an Ušće checkpoint run to earn this paint.');
        if (car && Math.abs(car.dynamics.speed)>.65) return error(player,'Stop before changing paint.');
        player.paint=!player.paint;
        send(player.ws,{t:'notice',message:player.paint?'Your car is now Ušće steel blue.':'Your car is back to its factory colour.'});
        break;
      }
      case 'cafe-meet': {
        if (player.car || !near(player,zemunCafe,11)) return error(player,'Meet on foot at Masarikov trg in Zemun.');
        const guest=[...players.values()].find(person=>person!==player && person.ws && !person.car &&
          near(person,zemunCafe,14) && gap(person,player)<7);
        if (!guest) return error(player,'Ask a friend to walk over to the table.');
        if (clock()<(guest.coffeeUntil??0) || clock()<(player.coffeeUntil??0)) return;
        guest.coffeeUntil=player.coffeeUntil=clock()+18_000;
        send(player.ws,{t:'notice',message:'Mile: „Dve domaće. U Zemunu se kafa pije dok se ne ohladi.”'});
        send(guest.ws,{t:'notice',message:`${player.name}: „I čašu vode. Da imamo šta da čekamo.”`});
        break;
      }
      case 'rain-start': {
        if (!bulletin?.current().wetJob) return error(player,'You can help Vera when the bulletin confirms heavy rain.');
        player.rain='pickup';
        send(player.ws,{t:'notice',message:'Vera: „Skupila sam kese. Pokupi ih pod nadstrešnicom kod muzeja.”'});
        break;
      }
      case 'rain-step': {
        if (player.rain!=='pickup' || player.car || !near(player,rainStop,10)) return error(player,'Collect the bags on foot under the museum canopy.');
        player.rain='done';
        send(player.ws,{t:'notice',message:'Vera: „Eto, suve kese. Ti možeš kući da se sušiš.”'});
        break;
      }
      case 'swap-seats': {
        if (!car?.driver || !car.passenger || Math.abs(car.dynamics.speed)>.65) {
          return error(player,'Park with both seats occupied to swap roles.');
        }
        const other=player.id===car.driver?car.passenger:car.driver;
        if (car.swap?.player!==other || car.swap.until<clock()) {
          car.swap={player:player.id,until:clock()+20_000};
          send(players.get(other)?.ws,{t:'notice',message:'Your partner wants to swap seats. Accept in Together.'});
          send(player.ws,{t:'notice',message:'Swap requested. Your partner has 20 seconds to accept.'});
          return;
        }
        [car.driver,car.passenger]=[car.passenger,car.driver];
        for(const role of ['driver','passenger']) {
          const member=players.get(car[role]);
          member.role=role;
          member.inputs.length=0;
          member.seq=member.receivedSeq;
        }
        if (job?.car===car.id && job.stage!=='done') {
          [job.driver,job.runner]=[job.runner,job.driver];
          update(job,'You swapped jobs. The passenger has the parcel.');
        }
        car.swap=undefined;
        break;
      }
    }
  }

  function tick() {
    campaign.tick();
    if (convoy) {
      const now=clock();
      for(const player of players.values()) {
        const run=player.run;
        if(!run || run.done || run.id!==convoy.id || now<run.starts) continue;
        if(now>convoy.until) {
          player.run=undefined;
          continue;
        }
        const car=vehicles.get(run.car);
        if (car?.driver!==player.id || gap(car,checkpointRun[run.leg])>14) continue;
        if (++run.leg===checkpointRun.length) {
          run.done=true;
          player.meetReward=true;
          send(player.ws,{t:'notice',message:'You earned Ušće steel blue. Paint your car from the Together menu.'});
        }
      }
    }
    for(const job of jobs.values()) {
      const car=vehicles.get(job.car);
      if (job.stage==='delivery' && !job.transported && car?.driver===job.driver && car.passenger===job.runner
        && gap(car,courierPickup)>85) job.transported=true;
    }
  }

  function extras(player) {
    const run=player.run;
    return {
      boiler:campaign.snapshot(player),
      run: run ? {leg:run.leg,starts:run.starts,ready:clock()>=run.starts,done:run.done} : undefined,
      reward:player.meetReward||undefined, rain:player.rain, paint:player.paint?meetPaint:undefined,
    };
  }

  function status(player) {
    const job=jobs.get(player.job);
    if (!job) return;
    return { stage:job.stage, runner:job.runner===player.id, guided:job.guided===job.stage, partner:players.get(job.runner===player.id?job.driver:job.runner)?.name };
  }

  function release(player) {
    campaign.release(player);
    const job=jobs.get(player.job);
    if(!job) return;
    const other=players.get(player.id===job.runner?job.driver:job.runner);
    if (other) {
      other.job=undefined;
      if (job.stage!=='done') send(other.ws,{t:'notice',message:'Your partner left the city. The delivery ended.'});
    }
    player.job=undefined;
    jobs.delete(job.id);
  }

  function mayDrive(player,car) {
    const job=jobs.get(player.job);
    return job?.car===car.id && job.driver===player.id;
  }
  return { handle, status, extras, release, tick, mayDrive, assignedCar:player=>jobs.get(player.job)?.car };
}
