import * as THREE from 'three';
import { batch } from './city.js';
import { barrierSegments, barrierWidths, retainingStone } from './realm-barriers.js';
import { drapePolygon } from './terrain-paint.js';

const colors = hexes => hexes.map(hex=>new THREE.Color(hex));
const walls = colors(['#9d8e7c','#8e887a','#aa826d','#888078']);
const gatePaint = colors(['#6d5e4e','#5e6f64','#64514b','#6a6d64']);
const coping = colors(['#aa6f56','#8b5e4e']);
const metal = new THREE.Color('#4c5351');
const [parking,paving,grass,garden,gravel,apron] = colors(['#797a74','#bbb4a8','#8d9c76','#87936c','#9f9482','#ada498']);
const treeSoil = new THREE.Color('#605643');
const stone = new THREE.Color('#a49c8b');
const surfaces = [parking,paving,grass,garden,gravel,apron,new THREE.Color('#83b659'),treeSoil];
const lifts = [.045,.073,-.015,-.007,.031,.058,.006,.143];

export function addRealmSurfaces(group,rows,height,materials,step,{paths,setts,verges},zemun) {
  const planted = batch(11,undefined,true);
  for (const [kind,rings] of rows) {
    const lift = lifts[kind];
    const loops = rings.map(ring=>ring.map(([x,z])=>new THREE.Vector2(x/2,z/2)));
    const triangles = THREE.ShapeUtils.triangulateShape(loops[0],loops.slice(1));
    const vertices = loops.flat().map(({x,y:z})=>[x,height(x,z)+lift,z]);
    const surface = kind===2 || kind===3 || kind===6 ? planted : kind===4 || kind===7 ? verges :
      kind===1 && zemun ? setts : paths;
    for (const [a,b,c] of triangles) drapePolygon(surface,[vertices[a],vertices[c],vertices[b]],height,lift,surfaces[kind],step);
  }
  planted.addTo(group,materials.grass);
}

export function addRealmBarriers(cellAt,rows,height) {
  for (const row of rows) {
    if (row[0] === 2 || row[0] === 5) continue;
    const [,[[x,z]],surveyHeight,surveyColor] = row;
    const seed = (Math.imul(x,73856093)^Math.imul(z,19349663))>>>0;
    for (const {kind,length,point} of barrierSegments(row)) {
      const half = barrierWidths[kind]/2;
      const solid = kind===1 || kind===6;
      const observedColor = surveyColor && new THREE.Color(surveyColor);
      const plaster = observedColor && kind !== 7 ? observedColor : walls[seed%walls.length];
      const pieces = Math.ceil(length/(kind===3 || kind===retainingStone ? 4.5 : 9));
      const y = (u,v,dy) => {
        const [px,pz] = point(u,v);
        return [px,height(px,pz)+dy,pz];
      };
      for (let i=0;i<pieces;i++) {
        const start = i*length/pieces, end = (i+1)*length/pieces;
        const cell = cellAt(...point((start+end)/2,0));
        const body = kind===retainingStone ? (cell.stone ??= batch(2.2)) : cell.body;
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
        if (kind===retainingStone) {
          const topAt = u=>surveyHeight + .08*Math.sin((x/2+u)*.58) + .055*Math.cos(z/2+u*.91);
          strip(start,end,half,topAt(start),topAt(end),-.14,stone,.92);
        } else if (solid) {
          const top = surveyHeight ?? (kind===6 ? .65 : .8)+(seed%5)*.11;
          strip(start,end,half*.79,top,top,-.1,plaster);
          strip(start,end,half*.94,top+.055,top+.055,top-.025,
            observedColor || (kind===6 ? coping[seed%coping.length] : walls[(seed+1)%walls.length]));
        } else if (kind===7) {
          const top = surveyHeight ?? 1.24+(seed%3)*.08;
          const paint = observedColor || gatePaint[seed%gatePaint.length];
          strip(start+.25,end-.25,.064,top,top,.08,paint);
          strip(start,start+.25,half,top+.13,top+.13,-.06,plaster,1,plaster,true);
          strip(end-.25,end,half,top+.13,top+.13,-.06,plaster,1,plaster,true);
          const seam = (start+end)/2;
          strip(seam-.02,seam+.02,.077,top,top,.08,metal);
          strip(start+.25,end-.25,.079,top-.23,top-.23,top-.27,metal);
        } else {
          const plinth = kind===3 || kind===4 || kind===8;
          const base = kind===3 ? .24 : kind===4 ? .32 : kind===8 ? .68 : .05;
          const top = surveyHeight ?? (plinth ? 1.09 : 1.32);
          if (plinth) strip(start,end,half*.83,base,base,-.08,plaster);
          const front = (along,dy)=>y(along,0,dy);
          for (const level of [Math.max(.22,base+.12),top-.06]) {
            body.quad(front(start,level),front(end,level),front(end,level+.051),front(start,level+.051),metal);
          }
          const slats = kind===3 ? 0 : Math.ceil((end-start)/.72);
          for (let k=0;k<slats;k++) {
            const u = start+(k+.5)*(end-start)/slats;
            const v = u+.047;
            body.quad(front(u,base),front(v,base),front(v,top+.025),front(u,top+.025),metal);
          }
          const postColor = plinth ? plaster : metal;
          const post = (from,to)=>strip(from,to,half,top+.07,top+.07,-.08,postColor,1,postColor,true);
          const from = i===0 ? start : start+.12;
          post(from,Math.min(end,from+.21));
          if (i===pieces-1 && end-start>.75) post(end-.21,end);
        }
      }
    }
  }
}
