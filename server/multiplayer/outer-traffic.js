import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { motionStep } from '../../src/multiplayer-motion.js';
import { addressKey } from '../../src/navigation-search.js';
import { fleetVariants } from '../../src/traffic-routes.js';
import { vehicleSpecs } from '../../src/vehicles.js';
import { curbBreaks, travelEdges } from '../../src/curb-lanes.js';
import { meters, roadDistance } from './map.js';

const cellSize=64;
const spawnGap=165;
const spawnRange=230;
const carLimit=36;
const localLimit=5;
const cruise=9;
const roadWeights=new Set([104,110,115,120,135,136,150]);
const key=(x,z)=>x+','+z;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

let network;
function roadNetwork() {
  if (network) return network;
  const file=new URL('../../public/data/city/navigation-roads.json.gz',import.meta.url);
  const {names,nodes,ways,turns}=JSON.parse(gunzipSync(readFileSync(file)));
  const cells=new Map(),exits=new Map(),restrictions=new Map();
  const append=(table,id,row)=>{
    if (!table.has(id)) table.set(id,[]);
    table.get(id).push(row);
  };
  for (const [via,from,to,only] of turns) append(restrictions,key(via,from),[to,only]);
  for (const [id,[name,direction,weight,path]] of ways.entries()) {
    if (!names[name] || !roadWeights.has(weight)) {
      ways[id]=null;
      continue;
    }
    if (direction!==-1) append(exits,path[0],[id,0,1]);
    if (direction!==1) append(exits,path.at(-1),[id,path.length-1,-1]);
    let until=8;
    for (let i=1;i<path.length;i++) {
      const [x,z]=nodes[path[i-1]], b=nodes[path[i]];
      const length=Math.hypot(b[0]-x,b[1]-z);
      for (;until<length;until+=16) {
        const px=x+(b[0]-x)*until/length,pz=z+(b[1]-z)*until/length;
        append(cells,key(Math.floor(px/cellSize),Math.floor(pz/cellSize)),[px,pz,id,i-1]);
      }
      until-=length;
    }
  }
  return network={names,nodes,ways,cells,exits,restrictions};
}

export function curbTraversal(road, a, dx, dz, length, offset, oneWay) {
  const start=(a[0]-road.x)*road.dx+(a[1]-road.z)*road.dz;
  const direction=road.dx*dx+road.dz*dz;
  const laneOffset = along => {
    const [left,right]=travelEdges(road,start+along*direction);
    const center=(left+right)/2*Math.sign(direction);
    return center + (oneWay ? 0 : offset*(right-left)/road.width);
  };
  const cuts=curbBreaks(road).map(meter=>(meter-start)/direction)
    .filter(along=>along>1e-5 && along<length-1e-5).sort((a,b)=>a-b);
  const points=cuts.map(along=>{
    const side=laneOffset(along);
    return [a[0]+dx*along-dz*side,a[1]+dz*along+dx*side];
  });
  return {points,first:laneOffset(0),last:laneOffset(length)};
}

function makePath(map, outer, graph, [x,z,id,index], sign) {
  const {nodes,ways,names,exits,restrictions}=graph;
  const street=ways[id][0];
  const points=[];
  let a=[x,z], previous, covered=0, nextHousingCheck=115;
  for (let count=0;count<80 && covered<390;count++) {
    const [,oneWay,,path]=ways[id];
    const end=path[index+sign];
    const b=nodes[end];
    const span=distance(a,b);
    const length=Math.min(span,390-covered);
    if (length>=.15) {
      const dx=(b[0]-a[0])/span,dz=(b[1]-a[1])/span;
      const dot=previous ? previous.dx*dx+previous.dz*dz : 1;
      if (dot<.88) break;
      const sample=Math.min(length/2,24);
      const sx=a[0]+dx*sample, sz=a[1]+dz*sample;
      if (!outer(sx,sz)) break;
      const road=map.roadsAt(sx,sz).find(road=>!road.foot&&!road.bridge&&road.layer===0&&
        road.width>=5.5&&road.name===names[street]&&Math.abs(road.dx*dx+road.dz*dz)>.96&&roadDistance(road,sx,sz)<.65);
      if (!road) break;
      const lanes=road.lanes??1, halfLane=road.width/(2*lanes);
      const offset=oneWay ? road.width/2-halfLane
        : lanes>=4 && lanes%2===0 ? halfLane : Math.min(road.width*.25,2.15);
      // The joined offset keeps cars in their lane through bends and across way splits.
      const join=previous ? (previous.offset+offset)/(2*(1+dot)) : offset;
      let reach=length;
      for (; nextHousingCheck<=covered+length; nextHousingCheck+=85) {
        const d=nextHousingCheck-covered;
        if (map.inhabited(a[0]+dx*d,a[1]+dz*d)) continue;
        reach=d;
        break;
      }
      const section=road.curbLanes && curbTraversal(road,a,dx,dz,reach,offset,oneWay);
      if (section && !previous) {
        points.push([a[0]-dz*section.first,a[1]+dx*section.first]);
      } else {
        points.push([a[0]-(dz+(previous?.dz??0))*join,a[1]+(dx+(previous?.dx??0))*join]);
      }
      if (section) points.push(...section.points);
      previous={dx,dz,offset,endOffset:section ? section.last : offset,end:[a[0]+dx*reach,a[1]+dz*reach]};
      covered+=reach;
      if (reach<span || nextHousingCheck===covered) break;
    }
    const rules=restrictions.get(key(end,id))??[];
    const allowed=next=>rules.every(([to,only])=>only ? to===next : to!==next);
    if (path[index+2*sign]!==undefined && allowed(id)) index+=sign;
    else {
      const continuation=exits.get(end)?.find(([next,start,direction])=>{
        if (next===id || ways[next][0]!==street || !allowed(next) || !previous) return false;
        const toward=nodes[ways[next][3][start+direction]];
        const length=distance(b,toward);
        return length>.15 && ((toward[0]-b[0])*previous.dx+(toward[1]-b[1])*previous.dz)/length>.95;
      });
      if (!continuation) break;
      [id,index,sign]=continuation;
    }
    a=b;
  }
  if (covered<80) return;
  const {dx,dz,endOffset,end}=previous;
  points.push([end[0]-dz*endOffset,end[1]+dx*endOffset]);
  let length=0;
  const legs=[];
  for (let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i];
    const span=distance(a,b);
    if (span<.12) continue;
    legs.push({a,b,dx:(b[0]-a[0])/span,dz:(b[1]-a[1])/span,start:length,end:length+span});
    length+=span;
  }
  const crossWidth=map.roadsAt(...end).reduce((width,road)=>
    !road.foot&&!road.bridge&&road.layer===0&&Math.abs(road.dx*dx+road.dz*dz)<.82&&roadDistance(road,...end)<.8
      ? Math.max(width,road.width) : width,0);
  return {legs,length:length-3-crossWidth/2,streetKey:addressKey(names[street])};
}

function poseAt(path,along,index=0) {
  along=Math.min(along,path.length);
  while (along>path.legs[index].end) index++;
  const {a,dx,dz,start}=path.legs[index];
  const d=along-start;
  return {x:a[0]+dx*d,z:a[1]+dz*d,dx,dz,index};
}

function bodyBlocked(car,pose,blocked) {
  const {x,z,dx,dz}=pose;
  const {width,length}=car.spec;
  const r=width/2+.06;
  const end=length/2-width*.25;
  return blocked(x+dx*end,z+dz*end,r,car) || blocked(x-dx*end,z-dz*end,r,car) || blocked(x,z,r,car);
}

export function createOuterTraffic(map, proxy, firstIndex) {
  const graph=roadNetwork();
  const cars=new Map();
  const [west,east,north,south]=map.center.bounds;
  const outer=(x,z)=>x<west-30||x>east+30||z<north-30||z>south+30;
  let serial=Math.ceil(firstIndex/fleetVariants.length), cursor=0;
  let blocksRoad;
  function openDistance(path, along, front) {
    const closed = blocksRoad && path.legs.find(leg =>
      leg.end > along && blocksRoad(path.streetKey, leg.a, leg.b));
    return closed ? Math.max(along, Math.min(path.length, closed.start - front)) : path.length;
  }
  const variants=[0,1,5,7,9,14,15,17]; // Two existing detail models bound downloads across districts.
  function spawn(anchor,observers,blocked) {
    if (!outer(anchor.x,anchor.z) || !map.inhabited(anchor.x,anchor.z)) return;
    const local=[...cars.values()].filter(car=>meters(car,anchor)<spawnRange+30);
    if (local.length>=localLimit) return;
    const candidates=[];
    const {x,z}=anchor;
    const vx=Math.sin(anchor.heading)*Math.min(20,anchor.speed),vz=Math.cos(anchor.heading)*Math.min(20,anchor.speed);
    const {ways,nodes,cells}=graph;
    for (let i=Math.floor((x-spawnRange)/cellSize);i<=Math.floor((x+spawnRange)/cellSize);i++) {
      for (let j=Math.floor((z-spawnRange)/cellSize);j<=Math.floor((z+spawnRange)/cellSize);j++) {
        for (const seed of cells.get(key(i,j))??[]) {
          const [sx,sz,id,edge]=seed;
          const gap=Math.hypot(sx-x,sz-z);
          if (gap<spawnGap+5 || gap>spawnRange || !outer(sx,sz)) continue;
          if (local.some(car=>Math.hypot(car.x-sx,car.z-sz)<32)) continue;
          const [,dir,,path]=ways[id];
          const [a,b]=[nodes[path[edge]],nodes[path[edge+1]]];
          const length=distance(a,b);
          for (const sign of dir?[dir]:[-1,1]) {
            const dx=(b[0]-a[0])*sign/length,dz=(b[1]-a[1])*sign/length;
            const px=sx-x,pz=sz-z;
            const crossing=Math.abs(px*dz-pz*dx);
            const toward=px*dx+pz*dz<0;
            const rx=dx*cruise-vx,rz=dz*cruise-vz;
            const t=Math.max(7,Math.min(22,-(px*rx+pz*rz)/(rx*rx+rz*rz||1)));
            const score=Math.hypot(px+rx*t,pz+rz*t);
            if (score<145) candidates.push({seed,sign,score:score+crossing*.65+(gap-spawnGap)*.45+(toward?0:18)});
          }
        }
      }
    }
    candidates.sort((a,b)=>a.score-b.score);
    let attempts=0;
    for (const {seed,sign} of candidates) {
      if (observers.some(p=>Math.hypot(seed[0]-p.x,seed[1]-p.z)<spawnGap+5)) continue;
      if (++attempts>8) return;
      if (!map.inhabited(seed[0],seed[1])) continue;
      const [sx,sz,id,edge]=seed;
      const path=makePath(map,outer,graph,[sx,sz,id,edge+(sign<0?1:0)],sign);
      if (!path) continue;
      const pose=poseAt(path,0);
      const atEnd=poseAt(path,Math.min(path.length,180));
      if (meters(atEnd,anchor)>155 && meters(atEnd,{x:x+vx*12,z:z+vz*12})>145) continue;
      const index=serial*fleetVariants.length+variants[(serial+Math.floor(serial/variants.length))%variants.length];
      const car=proxy(pose.x,pose.z,Math.atan2(pose.dx,pose.dz),index);
      car.spec=vehicleSpecs(car.model);
      car.openUntil=openDistance(path,0,car.spec.length/2+.6);
      if (car.openUntil<Math.min(80,path.length)) continue;
      if (observers.some(p=>meters(p,car)<spawnGap) || bodyBlocked(car,pose,blocked)) continue;
      car.collider.push=()=>{car.wait=30;car.dynamics.speed*=.55;};
      Object.assign(car,{path,along:0,leg:0,wait:0,still:0});
      serial++;
      cars.set(car.id,car);
      return car;
    }
  }

  return {
    setClosures(blocker) {
      blocksRoad=blocker;
      for (const car of cars.values()) {
        car.openUntil=openDistance(car.path,car.along,car.spec.length/2+.6);
      }
    },
    refresh(observers,blocked,vehicles) {
      let changed=false;
      for (const car of cars.values()) {
        const outside=observers.every(p=>meters(p,car)>spawnGap);
        if (outside && (car.still>240 || observers.every(p=>meters(p,car)>290))) {
          cars.delete(car.id);
          vehicles.delete(car.id);
          changed=true;
        }
      }
      const tried=new Set();
      for (let i=0;i<Math.min(3,observers.length) && cars.size<carLimit;i++) {
        const anchor=observers[cursor++%observers.length];
        const cell=key(Math.floor(anchor.x/100),Math.floor(anchor.z/100));
        if (tried.has(cell)) continue;
        tried.add(cell);
        const car=spawn(anchor,observers,blocked);
        if (!car) continue;
        vehicles.set(car.id,car);
        changed=true;
      }
      return changed;
    },
    update(blocked, move = (car,pose) => { Object.assign(car,pose); return true; }) {
      for (const car of cars.values()) {
        const {path,along,leg,dynamics,openUntil}=car;
        if (along>=openUntil && !dynamics.speed) { car.still++; continue; }
        if (car.wait>0) car.wait--;
        const speed=dynamics.speed;
        const reach=car.spec.length/2+1+speed*speed/16;
        let clear=true;
        for (let d=car.spec.length/2+.6;d<=reach;d+=2) {
          const {x,z}=poseAt(path,along+d,leg);
          if (blocked(x,z,car.spec.width/2+.12,car)) { clear=false; break; }
        }
        const target=clear && !car.wait ? Math.min(cruise,Math.sqrt(12*(openUntil-along))) : 0;
        const nextSpeed=Math.max(0,speed+Math.max(-8*motionStep,Math.min(3*motionStep,target-speed)));
        const next=Math.min(openUntil,along+nextSpeed*motionStep);
        const pose=poseAt(path,next,leg);
        if (next>along && !bodyBlocked(car,pose,blocked)) {
          const facing=poseAt(path,next+1.5,pose.index);
          const direction=next+1.5<path.length ? Math.atan2(facing.x-pose.x,facing.z-pose.z) : Math.atan2(pose.dx,pose.dz);
          if (move(car,{x:pose.x,z:pose.z,heading:direction})) {
            Object.assign(car,{along:next,leg:pose.index,still:0});
            dynamics.speed=nextSpeed;
            continue;
          }
        }
        dynamics.speed=0;
        car.still++;
      }
    },
  };
}
