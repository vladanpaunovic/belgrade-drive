import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const data = new URL('../public/data/city/',import.meta.url);
const load = file => JSON.parse(readFileSync(new URL(file,data)));
const districts = {surcin:'Surčin',obrenovac:'Obrenovac',barajevo:'Barajevo',grocka:'Grocka',mladenovac:'Mladenovac'};

export function sampleResidentialRoute(district,{names,nodes,ways}) {
  const {locations,tileSize,tiles} = load('manifest.json');
  const [,cx,cz] = locations.find(([name])=>name===districts[district]) ?? [];
  assert(Number.isFinite(cx),`Unknown scenery district: ${district}`);
  const buildings = [];
  const radius = 1100;
  for (let iz = Math.floor((cz-radius)/tileSize); iz <= Math.floor((cz+radius)/tileSize); iz++) {
    for (let ix = Math.floor((cx-radius)/tileSize); ix <= Math.floor((cx+radius)/tileSize); ix++) {
      const key = ix+'_'+iz;
      if (!tiles.includes(key)) continue;
      for (const [height,,[first],landmark,,form = 0] of load(key+'.json').buildings) {
        if (!landmark && height >= 4 && height <= 11 && (form & 7) <= 2) buildings.push(first.map(n=>n/2));
      }
    }
  }
  const candidates = [];
  for (const [name,direction,weight,points] of ways) {
    if (!names[name] || direction || (weight !== 135 && weight !== 136)) continue;
    for (let i = 1; i < points.length; i++) {
      const a = nodes[points[i-1]], b = nodes[points[i]];
      const dx = b[0]-a[0], dz = b[1]-a[1], length = Math.hypot(dx,dz);
      const x = (a[0]+b[0])/2, z = (a[1]+b[1])/2;
      if (length < 60 || Math.hypot(x-cx,z-cz) > radius) continue;
      const nearby = buildings.filter(([px,pz])=>{
        const ox = px-x, oz = pz-z;
        return Math.abs(ox*dx+oz*dz) < length*25 && Math.abs(ox*dz-oz*dx) < length*29;
      });
      if (nearby.length < 4) continue;
      const rank = (Math.imul(points[i-1]+20261128,2654435761) ^ Math.imul(points[i],1597334677)) >>> 0;
      candidates.push({rank,name:districts[district],points:[a,b],streets:[names[name]],
        captureMeters:length/2-10});
    }
  }
  candidates.sort((a,b)=>a.rank-b.rank);
  assert(candidates.length,`No ordinary residential street found near ${districts[district]}`);
  return candidates[0];
}
