import { fleetVariants, segmentsFor, parkedPositions, makeGraph, lanePoint } from '../../src/traffic-routes.js';
import { makeDriveState, motionStep } from '../../src/multiplayer-motion.js';
import { vehicleSpecs } from '../../src/vehicles.js';
import { vehicleBodyCollider } from '../../src/collision-shapes.js';
import { createOuterTraffic } from './outer-traffic.js';
import { addressKey } from '../../src/navigation-search.js';
import { roadworkBlocker } from '../../src/roadworks.js';

export function createTraffic(map) {
  const cars=[];
  const roads=segmentsFor(map.center);
  const blocked=(x,z,r)=>Boolean(map.collide(x,z,r));
  const graph=makeGraph(roads,blocked);
  let signature='[]';
  let openGraph=graph;
  let closed=new Set();
  function proxy(x,z,heading,index) {
    const [model]=fleetVariants[index%fleetVariants.length];
    const spec=vehicleSpecs(model);
    const car={x,z,heading,width:spec.width,length:spec.length,height:spec.height,model,id:-1-index,owner:0,driver:0,passenger:0,dynamics:makeDriveState()};
    car.y=map.vehicleHeight?.(x,z,heading) ?? 0;
    car.collider=vehicleBodyCollider('vehicle',car);
    car.collider.velocity=()=>[Math.sin(car.heading)*car.dynamics.speed,Math.cos(car.heading)*car.dynamics.speed];
    return car;
  }
  for(const {x,z,angle} of parkedPositions(roads,blocked)) cars.push(proxy(x,z,angle,cars.length));
  const moving=[];
  for(const road of [...graph.values()].flat()) {
    if (road.length<37 || road.width<8 || !graph.has(road.b.join())) continue;
    const along=road.length*.47;
    const [x,z]=lanePoint(road,along);
    if(Math.hypot(x-166,z-65)<16 || cars.some(other=>Math.hypot(x-other.x,z-other.z)<8)) continue;
    if(moving.some(other=>Math.hypot(x-other.x,z-other.z)<35)) continue;
    const car=proxy(x,z,Math.atan2(road.dx,road.dz),cars.length);
    cars.push(car);
    Object.assign(car,{road,along,cruise:4.8+moving.length%4*.67,start:{x,z,heading:car.heading,road,along},turn:0});
    car.collider.push=()=>{car.wait=30; car.dynamics.speed*=.55;};
    moving.push(car);
    if(moving.length===12) break;
  }
  const outer=map.inhabited && createOuterTraffic(map,proxy,cars.length);
  return {
    cars,
    outer,
    setRoadworks(roadworks) {
      const next=JSON.stringify(roadworks);
      if(next===signature) return;
      signature=next;
      const blocks=roadworkBlocker(roadworks);
      outer?.setClosures(roadworks.length ? blocks : undefined);
      closed=new Set();
      openGraph=new Map();
      for(const [node,edges] of graph) {
        openGraph.set(node,edges.filter(edge=>{
          if(!blocks(addressKey(edge.name),edge.a,edge.b)) return true;
          closed.add(edge);
          return false;
        }));
      }
    },
    update(collide,walkers,move = (car,pose) => { Object.assign(car,pose); return true; }) {
      for(const car of moving) {
        const { x,z,heading }=car;
        const sin=Math.sin(heading),cos=Math.cos(heading);
        const blockedAhead=collide(x+sin*4.4,z+cos*4.4,1.03,car) || walkers.some(player=>
          !player.car && Math.hypot(x+sin*3.6-player.x,z+cos*3.6-player.z)<2.7);
        if(car.wait>0) car.wait--;
        const target=blockedAhead || car.wait>0 ? 0 : car.cruise;
        const speed=car.dynamics.speed;
        car.dynamics.speed=speed+Math.max(-8*motionStep,Math.min(3*motionStep,target-speed));
        let along=car.along+Math.max(0,car.dynamics.speed)*motionStep;
        let road=car.road;
        let turned=false;
        if (along>=car.road.length) {
          const outgoing=openGraph.get(car.road.b.join())??[];
          const onward=outgoing.filter(next=>next.b.join()!==car.road.a.join());
          const closureAtJunction=graph.get(car.road.b.join())?.some(edge=>closed.has(edge) && edge.b.join()!==car.road.a.join());
          const moves=onward.length || !closureAtJunction ? onward : outgoing;
          if(!moves.length) {
            const {x,z}=car.start;
            if(closed.has(car.start.road) || walkers.some(player=>Math.hypot(x-player.x,z-player.z)<70) || collide(x,z,1.7,car)) {
              car.dynamics.speed=0;
              continue;
            }
            if (move(car,car.start,true)) Object.assign(car,car.start);
            else car.dynamics.speed=0;
            continue;
          }
          const straight=moves.find(next=>next.dx*car.road.dx+next.dz*car.road.dz>.91);
          road=straight??moves[car.turn%moves.length];
          turned=!straight;
          along=.05;
        }
        const [nx,nz]=lanePoint(road,along);
        if(collide(nx,nz,.81,car) || !move(car,{x:nx,z:nz,heading:Math.atan2(road.dx,road.dz)})) {
          car.dynamics.speed=0;
          continue;
        }
        car.along=along;
        car.road=road;
        if (turned) car.turn++;
      }
    },
  };
}
