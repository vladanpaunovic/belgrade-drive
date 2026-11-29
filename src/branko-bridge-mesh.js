import { Color } from 'three';
import { brankoAbutments, brankoPiers, brankoSurface } from './branko-bridge.js';

const steel = new Color('#728089');
const rail = new Color('#466b87');
const stone = new Color('#a19a8b');
const curb = new Color('#c0bdb2');
const white = new Color('#dcdad1');
const deckProfile = (_point, uv) => uv.push(0, 0);

function girderDepth(x) {
  const [west,east] = brankoPiers;
  if (x >= west && x <= east) return 3.5 + 5.2 * ((2*x-west-east)/(east-west))**2;
  const pier = x < west ? west : east;
  const end = x < west ? brankoAbutments[0] : brankoAbutments[1];
  return 1.15 + 7.55 * Math.max(0,1-Math.abs((x-pier)/(end-pier)))**1.5;
}

export function addBrankoDeck(road, asphalt, paths, details, roadColor, pathColor, ground) {
  const {a,b,dx,width,length,branko} = road;
  const half = width / 2;
  // A common transverse direction keeps the cross sections identical at OSM way ends.
  const sign = Math.sign(dx);
  const point = (t, side, lift = 0) => {
    const x = a[0] + (b[0]-a[0])*t;
    const z = a[1] + (b[1]-a[1])*t;
    return [x + sign*.07*side, brankoSurface(road,x,z,t) + lift, z + sign*side];
  };
  const strip = (mesh, from, to, left, right, lift, color) =>
    mesh.quad(point(from,left,lift),point(to,left,lift),point(to,right,lift),point(from,right,lift),color,mesh === asphalt ? deckProfile : undefined);
  const wall = (from,to,side,bottomA,bottomB,top,color) =>
    details.quad(point(from,side,bottomA),point(to,side,bottomB),point(to,side,top),point(from,side,top),color);
  const steps = Math.ceil(length/4);
  if (branko === 'stairs') {
    strip(paths,0,.12,-half,half,0,pathColor);
    strip(paths,.72,1,-half,half,0,pathColor);
    for (const side of [-1.3,1.3]) {
      const baseA = point(.10,side,-.15);
      const baseB = point(.73,side,0);
      baseB[1] = baseA[1];
      details.quad(baseA,baseB,point(.73,side,1.5),point(.10,side,1.5+road.endY-road.startY),stone);
      wall(.72,1,Math.sign(side)*half,0,0,.9,rail);
    }
    const roof = [point(.1,-1.3),point(.73,-1.3),point(.73,1.3),point(.1,1.3)];
    for (const corner of roof) corner[1] = road.endY+1.5;
    details.quad(...roof,rail);
    return;
  }
  const edge = half + 4.05;
  for (let i=0; i<steps; i++) {
    const from = i/steps, to = (i+1)/steps;
    const x0 = point(from,0)[0], x1 = point(to,0)[0];
    const depthA = girderDepth(x0), depthB = girderDepth(x1);
    strip(asphalt,from,to,-half,half,0,roadColor);
    strip(paths,from,to,half,edge,.12,pathColor);
    wall(from,to,half,0,0,.12,curb);
    wall(from,to,edge,-depthA,-depthB,.12,steel);
    wall(from,to,-half,-depthA,-depthB,0,steel);
    details.quad(point(from,-half,-depthA),point(from,edge,-depthA),
      point(to,edge,-depthB),point(to,-half,-depthB),steel);
    const opening = sign < 0 && x0 > -652 && x1 < -649 && Math.abs((x0+x1)/2+650.5) < 2;
    if (!opening) {
      strip(details,from,to,edge-.16,edge,.99,rail);
      wall(from,to,edge,.85,.85,.99,rail);
      wall(from,to,edge-.16,.85,.85,.99,rail);
      wall(from,Math.min(to,from+.08/length),edge,.12,.12,.88,rail);
    }
    wall(from,to,-half,.05,.05,.47,rail);
  }
  for (const lane of [-width/6,width/6]) {
    const near = Math.min(a[0],b[0]), far = Math.max(a[0],b[0]);
    for (let x=Math.floor(near/8)*8; x<far; x+=8) {
      const left = Math.max(near,x), right = Math.min(far,x+2.5);
      if (right <= left) continue;
      const t = (left-a[0])/(b[0]-a[0]), u = (right-a[0])/(b[0]-a[0]);
      strip(details,t,u,lane-.065,lane+.065,.021,white);
    }
  }
  for (const x of [...brankoPiers,...brankoAbutments,-1110,-1054,-553]) {
    const t = (x-a[0])/(b[0]-a[0]);
    if (t < 0 || t >= 1) continue;
    const bearing = point(t,0,-girderDepth(x)+.13);
    const riverPier = brankoPiers.includes(x);
    const historic = x === brankoAbutments[1];
    const pierLength = riverPier ? 6.4 : historic ? 4.2 : 3.0;
    const pierWidth = riverPier || historic ? 4.1 : 2.5;
    const top = [[-1,-1],[-1,1],[1,1],[1,-1]].map(([along,side])=>
      [bearing[0]+along*pierLength/2,bearing[1],bearing[2]+side*pierWidth/2]);
    const base = top.map(([px,,pz])=>[px,ground(px,pz)-.7,pz]);
    if (base.every(([,y])=>y>=bearing[1])) continue;
    for (let n=0; n<4; n++) {
      const next = (n+1)%4;
      details.quad(base[n],base[next],top[next],top[n],riverPier || historic ? stone : curb);
    }
  }
}
