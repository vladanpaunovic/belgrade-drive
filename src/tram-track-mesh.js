import { Color } from 'three';
import { drapePolygon } from './terrain-paint.js';
import { elevationBlendWidth } from './city-tile-data.js';

const trackBed = new Color('#8d8b83');
const steel = new Color('#626b73');
const groove = new Color('#212428');
const wire = new Color('#454648');
const railLevel = .178;
const contactHeight = 5.5;
const decode = ([x,z])=>[x/100,z/100];

function normal(a,b) {
  const dx = b[0]-a[0], dz = b[1]-a[1];
  const span = Math.hypot(dx,dz);
  return [-dz/span,dx/span];
}

export function addTramTracks(tracks, paths, details, height, step, core) {
  const [west,east,north,south] = core;
  for (const [contact,encoded,before,after] of tracks) {
    const points = encoded.map(decode);
    const sides = points.slice(1).map((point,i)=>normal(points[i],point));
    const miters = points.map((point,i)=>{
      const incoming = sides[i-1] ?? (before ? normal(decode(before),point) : sides[0]);
      const outgoing = sides[i] ?? (after ? normal(point,decode(after)) : sides.at(-1));
      const scale = Math.max(.65,1+incoming[0]*outgoing[0]+incoming[1]*outgoing[1]);
      return [(incoming[0]+outgoing[0])/scale,(incoming[1]+outgoing[1])/scale];
    });
    for (let i=1;i<points.length;i++) {
      const a = points[i-1], b = points[i];
      const inBlend = Math.max(a[0],b[0]) >= west-elevationBlendWidth && Math.min(a[0],b[0]) <= east+elevationBlendWidth &&
        Math.max(a[1],b[1]) >= north-elevationBlendWidth && Math.min(a[1],b[1]) <= south+elevationBlendWidth;
      const parts = inBlend ? Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/7) : 1;
      const offset = ([x,z],[nx,nz],side)=>[x+nx*side,z+nz*side];
      const ribbon = (layer,left,right,lift,shade)=>{
        const edge = side=>{
          const [ax,az] = offset(a,miters[i-1],side), [bx,bz] = offset(b,miters[i],side);
          return t=>{
            const x = ax+(bx-ax)*t, z = az+(bz-az)*t;
            return [x,height(x,z)+lift,z];
          };
        };
        const l = edge(left), r = edge(right);
        for (let n=0;n<parts;n++) {
          drapePolygon(layer,[l(n/parts),r(n/parts),r((n+1)/parts),l((n+1)/parts)],height,lift,shade,step);
        }
      };
      // The existing carriageway covers the bed at road crossings and on shared lanes.
      ribbon(paths,-1.34,1.34,.16,trackBed);
      // Gauge is measured between the inner running faces. The flangeways are shaded into the surface.
      for (const sign of [-1,1]) {
        const band = (from,to,lift,shade)=>ribbon(details,sign<0 ? -to : from,sign<0 ? -from : to,lift,shade);
        band(.455,.5,.174,groove);
        band(.5,.568,railLevel,steel);
      }
      if (contact) ribbon(details,-.012,.012,railLevel+contactHeight,wire);
    }
  }
}
