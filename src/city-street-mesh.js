import * as THREE from 'three';
import {drapePolygon} from './terrain-paint.js';
import {stripeUV} from './road-surface.js';
import {batch} from './city.js';
import {panelLayer} from './architecture.js';
import {streetFrame,stopAmenities} from './street-fixtures.js';
import {addRealmBarriers} from './public-realm-mesh.js';
import {addParkingMeshes} from './parked-car-mesh.js';
import {addWireSpan} from './surcin-roadside.js';

const palette = Object.fromEntries(Object.entries({
  paint:'#e5dfc9',metal:'#646e70',roof:'#454f52',red:'#b53732',blue:'#245881',
  wood:'#a07f5b',concrete:'#bcb6a7',green:'#7e956b',lamp:'#e4ddc3',dark:'#262e2d',utility:'#928a7e',
}).map(([name,value])=>[name,new THREE.Color(value)]));
const glyphs = Array.from(" ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ČĆŠĐŽ-./()&’':+„”–");
const cols = 16, rows = Math.ceil(glyphs.length/cols);

export function stopSignMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = cols*32;
  canvas.height = rows*32;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle='#245881';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.font='bold 24px sans-serif';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillStyle='white';
  glyphs.forEach((g,i)=>ctx.fillText(g,(i%cols+.5)*32,(Math.floor(i/cols)+.5)*32,30));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide});
}

const blocks = [
  [0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[0,3,7,4],[1,5,6,2],
];
function addFeature(cell, feature, height, step, markings) {
  const [kind,x,z,,value] = feature;
  const xy = streetFrame(feature);
  const fixedY = feature.at(-1)?.y;
  const ground = fixedY ?? height(x,z);
  const point = (a,c,y,follow=false) => {
    const [px,pz] = xy(a,c);
    return [px,(follow ? fixedY ?? height(px,pz) : ground)+y,pz];
  };
  function box(a,c,y,w,d,h,color) {
    const vertices = [];
    for (const v of [-.5,.5]) for (const [u,s] of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]) {
      vertices.push(point(a+u*w,c+s*d,y+v*h));
    }
    for (const [i,j,k,l] of blocks) cell.body.quad(vertices[i],vertices[j],vertices[k],vertices[l],palette[color]);
  }
  const paint = corners => {
    const vertices=corners.map(([u,v])=>point(u,v,.212,true));
    drapePolygon(markings,vertices,fixedY===undefined ? height : ()=>fixedY,.212,palette.paint,step,stripeUV(vertices));
  };
  if (kind==='crossing') {
    const pattern=feature[5];
    if (pattern==='lines' || pattern==='ladder' || pattern==='dashes') {
      for (const a of [-1.5,1.5]) {
        const stride=pattern==='dashes' ? 1 : value;
        for (let c=-value/2+.15;c<value/2-.15;c+=stride) {
          const end=Math.min(value/2-.15,c+(pattern==='dashes' ? .55 : value));
          paint([[a,c],[a,end],[a+.14,end],[a+.14,c]]);
        }
      }
      if (pattern!=='ladder') return;
    }
    const stripes = Math.max(2,Math.floor((value-.4)/.94));
    for (let i=0;i<stripes;i++) {
      const c=(i+.5-stripes/2)*.94;
      paint([[-1.48,c-.25],[-1.48,c+.25],[1.48,c+.25],[1.48,c-.25]]);
    }
  } else if (kind==='turn') {
    const lanes = feature[5].split('|');
    lanes.forEach((lane,i)=>{
      const directions=lane.split(';'), side=(i+.5-lanes.length/2)*value/lanes.length;
      const arrow = corners=>paint(corners.map(([a,c])=>[a,c+side]));
      if (!directions.some(s=>s==='through'||s.includes('left')||s.includes('right'))) return;
      arrow([[-1.8,-.09],[-1.8,.09],[.55,.09],[.55,-.09]]);
      if (directions.includes('through')) arrow([[.4,-.43],[.4,.43],[1.7,0]]);
      for (const [turn,sign] of [['left',-1],['right',1]]) if (directions.some(s=>s.includes(turn))) {
        arrow([[-.4,0],[-.54,.12*sign],[.26,.77*sign],[.4,.61*sign]]);
        arrow([[-.12,.78*sign],[.73,1.0*sign],[.51,.30*sign]]);
      }
    });
  } else if (kind==='island') {
    const ring=value.map(([px,pz])=>new THREE.Vector2(px,pz));
    const vertices=value.map(([px,pz])=>[px,height(px,pz)+.32,pz]);
    for (const [a,b,c] of THREE.ShapeUtils.triangulateShape(ring,[])) cell.body.tri(vertices[a],vertices[c],vertices[b],palette.green);
    vertices.forEach((a,i)=>{
      const b=vertices[(i+1)%vertices.length];
      cell.body.quad(a,b,[b[0],b[1]-.18,b[2]],[a[0],a[1]-.18,a[2]],palette.concrete);
    });
  } else if (kind==='lamp') {
    box(0,0,3.35,.13,.13,6.7,'metal');
    box(0,-.54,6.65,.09,1.17,.10,'metal');
    box(0,-1.15,6.58,.30,.65,.14,'lamp');
  } else if (kind==='utility') {
    box(0,0,value/2,.22,.22,value+.08,'utility');
    box(0,0,value-.19,.10,1.1,.09,'utility');
    if (feature[5]) {
      const side = feature[5];
      box(0,side*.57,value-.73,.085,1.14,.08,'metal');
      box(0,side*1.15,value-.75,.24,.38,.10,'lamp');
    }
  } else if (kind==='bench') {
    box(0,0,.51,1.65,.48,.10,'wood');
    box(0,.23,.82,1.65,.075,.39,'wood');
    for (const a of [-.58,.58]) box(a,0,.25,.09,.39,.50,'metal');
  } else if (kind==='bin') {
    box(0,0,.48,.44,.44,.88,'metal');
    box(0,0,.94,.48,.48,.055,'dark');
  } else if (kind==='signal') {
    box(0,0,1.65,.14,.14,3.3,'metal');
    box(-.10,0,3.01,.22,.35,.90,'dark');
    for (let i=0;i<3;i++) box(-.22,0,3.27-i*.26,.04,.19,.17,i===0?'red':'roof');
  } else if (kind==='stop') {
    const shelter = Boolean(value);
    if (shelter) {
      box(0,0,.15,5.0,2.05,.20,'concrete');
      box(0,0,2.78,4.85,1.92,.14,'roof');
      for (const a of [-2.1,2.1]) box(a,.78,1.53,.10,.10,2.64,'metal');
    } else box(0,0,1.4,.12,.12,2.8,'metal');
    const flags=stopAmenities(feature);
    if (flags & 1) {
      const a=shelter?0:1.45, y=shelter ? .73 : .55;
      box(a,.36,y,2.25,.48,.10,'wood');
      for (const offset of [-.8,.8]) box(a+offset,.36,y/2,.12,.35,y,'metal');
    }
    if (flags & 2) box(shelter?2.75:-1,.36,.55,.44,.44,.85,'metal');
    const label = (feature[5] || 'BUS').toUpperCase();
    const text = [...(feature[6] && feature[6]!==label ? label+' / '+feature[6] : label)].slice(0,36);
    const width = shelter ? 4.65 : 1.5, top = shelter ? 2.98 : 2.87, depth = shelter ? -.97 : -.08;
    box(0,depth,top-.20,width,.07,.42,'blue');
    const step = Math.min(shelter ? .22 : .14,(width-.08)/text.length);
    text.forEach((ch,i)=>{
      const n=Math.max(0,glyphs.indexOf(ch)), u=(n%cols)/cols, v=1-(Math.floor(n/cols)+1)/rows;
      const a=(i-text.length/2)*step;
      cell.signs.add((h,y)=>point(-h,depth-.039,y),a,a+step,top-.36,top-.045,
        [[u,v],[u+1/cols,v],[u+1/cols,v+1/rows],[u,v+1/rows]]);
    });
  }
}

const cellSize = 192;
export function addStreetMeshes(group,features,height,materials,step,markings,barriers = [],parking = [],wires = []) {
  const cells = new Map();
  function cellAt(x,z) {
    const i=Math.floor(x/cellSize), j=Math.floor(z/cellSize);
    const key=i+','+j;
    if (!cells.has(key)) cells.set(key,{body:batch(0,undefined,false,barriers.length>0 || parking.length>0),signs:panelLayer(),center:[(i+.5)*cellSize,(j+.5)*cellSize]});
    return cells.get(key);
  }
  for (const feature of features) addFeature(cellAt(feature[1],feature[2]),feature,height,step,markings);
  for (const [[ax,az,ah],[bx,bz,bh],count] of wires) {
    const body = cellAt((ax+bx)/2,(az+bz)/2).body;
    addWireSpan(body,[ax,height(ax,az)+ah,az],[bx,height(bx,bz)+bh,bz],count);
  }
  addRealmBarriers(cellAt,barriers,height);
  addParkingMeshes(cellAt,parking,height,step);
  for (const cell of cells.values()) {
    const start=group.children.length;
    cell.body.addTo(group,materials.details);
    cell.stone?.addTo(group,materials.fortressStone);
    cell.signs.render(group,materials.stopText);
    for (const mesh of group.children.slice(start)) mesh.userData.streetCenter=cell.center;
  }
}

// Include the cell diagonal so a fixture at its far corner is visible at 240 metres.
export function showNearbyStreetMeshes(group,x,z) {
  for (const mesh of group.userData.streetMeshes) {
    const [cx,cz]=mesh.userData.streetCenter;
    mesh.visible = (cx-x)**2+(cz-z)**2 < (240+cellSize*Math.SQRT1_2+35)**2;
  }
}
