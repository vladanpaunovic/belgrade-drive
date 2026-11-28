import * as THREE from 'three';
import { boxRelief } from './frontages.js';

const concrete = new THREE.Color('#88847a');
const wire = new THREE.Color('#3c3b37');
const {clamp,lerp} = THREE.MathUtils;

// Vojvođanska's 2010 street view shows poles on the grass strips beside separate paths.
// Fit representative roadside details to the shipped carriageway and keep clear of mapped access.
export function surcinRoadside(tile,size) {
  if (tile.key !== '-10_1' && tile.key !== '-9_1') return;
  const roads = tile.segments.filter(road=>road.name === 'Vojvođanska' && road.mode === 0);
  const points = (step,start,offset,clearance) => {
    const result = [];
    for (let x=start; x< -13110; x+=step) {
      if (x < tile.left || x >= tile.left+size) continue;
      const road = roads.find(({a,b})=>x >= Math.min(a[0],b[0]) && x < Math.max(a[0],b[0]));
      if (!road) continue;
      const u = (x-road.a[0])/(road.b[0]-road.a[0]);
      const z = lerp(road.a[1],road.b[1],u)+offset(x);
      if (tile.buildingIndex.at(x,z).some(b=>b.distance(x,z)<clearance)) continue;
      if (tile.roadIndex.at(x,z).some(s=>{
        const t = clamp((x-s.a[0])*s.dx+(z-s.a[1])*s.dz,0,s.length);
        return Math.hypot(x-s.a[0]-s.dx*t,z-s.a[1]-s.dz*t) < s.width/2+clearance;
      })) continue;
      result.push([x,z]);
    }
    return result;
  };
  return {
    poles: points(30,-14590,()=>-8.2,.85),
    trees: points(37,-14514,x=>Math.sin(x*.019)>0 ? -11.5 : 10.5,2.2),
  };
}

export function addOverheadWires(layer,poles,height) {
  let previous;
  for (const [x,z] of poles) {
    const top = height(x,z)+7.4;
    const plane = (u,y,d)=>[x+u,y,z+d];
    boxRelief(layer,plane,-.099,.099,top-7.47,top,-.099,.099,concrete);
    boxRelief(layer,plane,-.075,.075,top-.28,top-.19,-.57,.57,concrete);
    if (previous && x-previous[0] <= 62) {
      const [fromX,fromY,fromZ] = previous;
      for (const side of [-.46,.46]) {
        const point = u=>[lerp(fromX,x,u),lerp(fromY,top,u)-.15-Math.sin(Math.PI*u)*.43,lerp(fromZ,z,u)+side];
        for (let i=0;i<5;i++) {
          const a = point(i/5), b = point((i+1)/5);
          const raised = ([px,py,pz])=>[px,py+.045,pz];
          layer.quad(a,b,raised(b),raised(a),wire);
        }
      }
    }
    previous = [x,top,z];
  }
}
