import * as THREE from 'three';
import { batch } from './city.js';
import { barrierSegments, barrierWidths } from './realm-barriers.js';
import { drapePolygon } from './terrain-paint.js';

const colors = hexes => hexes.map(hex=>new THREE.Color(hex));
const walls = colors(['#b9ad92','#a39c8d','#b38a72','#968a7c']);
const leaves = colors(['#66794b','#7a8a59','#677b56','#84936a']);
const metal = new THREE.Color('#4c5351');
const [parking,paving,grass,garden,gravel,apron] = colors(['#797a74','#bbb4a8','#8d9c76','#87936c','#9f9482','#ada498']);
const surfaces = [parking,paving,grass,garden,gravel,apron];
const lifts = [.045,.073,-.015,-.007,.031,.058];

export function addRealmSurfaces(group,rows,height,materials,step) {
  const paved = batch(5,undefined,true), planted = batch(11,undefined,true);
  for (const [kind,rings] of rows) {
    const lift = lifts[kind];
    const loops = rings.map(ring=>ring.map(([x,z])=>new THREE.Vector2(x/2,z/2)));
    const triangles = THREE.ShapeUtils.triangulateShape(loops[0],loops.slice(1));
    const vertices = loops.flat().map(({x,y:z})=>[x,height(x,z)+lift,z]);
    const surface = kind===2 || kind===3 ? planted : paved;
    for (const [a,b,c] of triangles) drapePolygon(surface,[vertices[a],vertices[c],vertices[b]],height,lift,surfaces[kind],step);
  }
  planted.addTo(group,materials.grass);
  paved.addTo(group,materials.paths);
}

export function addRealmBarriers(cellAt,rows,height) {
  for (const row of rows) {
    const [,[[x,z]]] = row;
    const seed = (Math.imul(x,73856093)^Math.imul(z,19349663))>>>0;
    for (const {kind,length,point} of barrierSegments(row)) {
      const half = barrierWidths[kind]/2;
      const hedge = kind===2 || kind===5;
      const solid = kind===1 || kind===3;
      const plaster = walls[seed%walls.length];
      const pieces = Math.ceil(length/(hedge ? 1.65 : 9));
      const y = (u,v,dy) => {
        const [px,pz] = point(u,v);
        return [px,height(px,pz)+dy,pz];
      };
      for (let i=0;i<pieces;i++) {
        const start = i*length/pieces, end = (i+1)*length/pieces;
        const body = cellAt(...point((start+end)/2,0)).body;
        const strip = (left,right,width,topA,topB,bottom,shade,taper=1,topShade=shade,caps=false) => {
          const a=y(left,-width*taper,topA), b=y(right,-width*taper,topB);
          const c=y(right,width*taper,topB), d=y(left,width*taper,topA);
          const e=y(left,-width,bottom), f=y(right,-width,bottom), g=y(right,width,bottom), h=y(left,width,bottom);
          body.quad(a,d,c,b,topShade);
          body.quad(e,a,b,f,shade);
          body.quad(c,d,h,g,shade);
          if (caps || left===0) body.quad(a,e,h,d,shade);
          if (caps || right===length) body.quad(f,b,c,g,shade);
        };
        if (hedge) {
          const top = n=>.96+.18*Math.sin(seed+n*2.21);
          const peak = Math.max(top(i),top(i+1))+.13;
          const mid = (start+end)/2;
          strip(start,mid,half,top(i),peak,-.08,leaves[(seed+i)%3],.55,leaves[1+seed%3]);
          strip(mid,end,half,peak,top(i+1),-.08,leaves[(seed+i)%3],.55,leaves[1+seed%3]);
        } else if (solid) {
          const top = .77+(seed%5)*.13;
          strip(start,end,half*.88,top,top,-.1,plaster);
          strip(start,end,half,top+.06,top+.06,top-.04,walls[0]);
        } else {
          const base = kind===4 ? .32 : .05;
          const top = kind===4 ? 1.09 : 1.32;
          if (kind===4) strip(start,end,half*.83,base,base,-.08,plaster);
          const front = (along,dy)=>y(along,0,dy);
          for (const level of [Math.max(.22,base+.12),top-.06]) {
            body.quad(front(start,level),front(end,level),front(end,level+.051),front(start,level+.051),metal);
          }
          const slats = Math.ceil((end-start)/.72);
          for (let k=0;k<slats;k++) {
            const u = start+(k+.5)*(end-start)/slats;
            const v = u+.047;
            body.quad(front(u,base),front(v,base),front(v,top+.025),front(u,top+.025),metal);
          }
          const postColor = kind===4 ? plaster : metal;
          const post = (from,to)=>strip(from,to,half,top+.07,top+.07,-.08,postColor,1,postColor,true);
          const from = i===0 ? start : start+.12;
          post(from,Math.min(end,from+.21));
          if (i===pieces-1 && end-start>.75) post(end-.21,end);
        }
      }
    }
  }
}
