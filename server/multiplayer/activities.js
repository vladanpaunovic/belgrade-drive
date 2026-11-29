import { vehicleSpecs } from '../../src/vehicles.js';
import { usceMeet, checkpointRun, zemunCafe, meetPaint } from '../../src/shared-places.js';

const gap = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

export function createActivities({ players, vehicles, send, fail, clock, stopHorn }) {
  let id=1;
  let convoy;
  const error=(player,message)=>fail(player.ws,message);
  const near=(player,spot,range)=>gap(vehicles.get(player.car)??player,spot)<=range;
  function handle(player,message) {
    const car=vehicles.get(player.car);
    switch(message.t) {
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
        stopHorn?.(players.get(car.driver));
        [car.driver,car.passenger]=[car.passenger,car.driver];
        for(const role of ['driver','passenger']) {
          const member=players.get(car[role]);
          member.role=role;
          member.inputs.length=0;
          member.seq=member.receivedSeq;
        }
        car.swap=undefined;
        break;
      }
    }
  }

  function tick() {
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
  }

  function extras(player) {
    const run=player.run;
    return {
      run: run ? {leg:run.leg,starts:run.starts,ready:clock()>=run.starts,done:run.done} : undefined,
      reward:player.meetReward||undefined, paint:player.paint?meetPaint:undefined,
    };
  }

  return { handle, extras, tick };
}
