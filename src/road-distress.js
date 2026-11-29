import { travelEdges } from './curb-lanes.js';
import { spatialIndex } from './spatial-index.js';

const spacing = 20;
const shoulder = 3.35;
export const distressAttributeScale = 128;
export const maxDistressOffset = 32767 / distressAttributeScale;
const hash = (x,z,salt) => {
  let n = Math.imul(x,0x1f123bb5) ^ Math.imul(z,0x5f356495) ^ salt;
  n = Math.imul(n ^ (n >>> 16),0x7feb352d);
  n = Math.imul(n ^ (n >>> 15),0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 0x100000000;
};

export function roadDistressSites(road, {from = 0, to = 1, clear, junctions} = {}) {
  const { a,b,dx,dz,width,length,along = 0,lanes,form = 0 } = road;
  if (width < 4.5 || road.startY !== undefined || road.layer || road.branko || form & 64) return [];
  const first = Math.max(from*length+shoulder, junctions?.has(a) ? 8 : 0);
  const last = Math.min(to*length-shoulder, junctions?.has(b) ? length-8 : length);
  if (last <= first) return [];

  const wide = width >= 9 || lanes >= 3;
  const sites = [];
  for (let slot = Math.floor((first+along)/spacing); slot*spacing < last+along; slot++) {
    const middle = (slot+.5)*spacing-along;
    const x = a[0]+dx*middle, z = a[1]+dz*middle;
    const district = hash(Math.floor(x/88),Math.floor(z/88),0x4518ab71);
    const seed = hash(Math.floor(x),Math.floor(z),0x1bbe2841);
    const meter = middle + (seed-.5)*8;
    if (meter < first || meter > last || seed < (wide ? .85 : district < .6 ? .79 : .39)) continue;
    const sideChoice = hash(Math.floor(x),Math.floor(z),0x6e015137);
    const count = lanes > 1 ? lanes : 2;
    const lane = sideChoice < .5 ? 0 : count-1;
    const laneEdges = distance => {
      const [left,right] = travelEdges(road,distance);
      const laneWidth = (right-left)/count;
      return [left+laneWidth*lane,left+laneWidth*(lane+1)];
    };
    const [l0,r0] = laneEdges(meter-shoulder), [l1,r1] = laneEdges(meter+shoulder);
    const left = Math.max(l0,l1), right = Math.min(r0,r1);
    if (right-left < 2.2) continue;
    const side = (left+right)/2 + (right-left-2.2)*(sideChoice-.5)*.42;
    const cx = a[0]+dx*meter-dz*side, cz = a[1]+dz*meter+dx*side;
    if (clear && !clear(cx,cz)) continue;
    sites.push({ from:(meter-shoulder)/length, to:(meter+shoulder)/length, meter, side,
      x:cx, z:cz, seed:hash(Math.floor(x),Math.floor(z),0x83ada9e7) });
  }
  return sites;
}

export function clearOfTramTracks(tracks) {
  const index = spatialIndex(24);
  const clearance = 4.1;
  for (const [, encoded] of tracks) {
    const points = encoded.map(([x,z])=>[x/100,z/100]);
    for (let i=1;i<points.length;i++) {
      const a = points[i-1], b = points[i];
      const dx = b[0]-a[0], dz = b[1]-a[1];
      const length = Math.hypot(dx,dz);
      if (length) index.insert({a,dx:dx/length,dz:dz/length,length},[a,b],clearance);
    }
  }
  return (x,z) => !index.at(x,z).some(({a,dx,dz,length})=>{
    const px = x-a[0], pz = z-a[1];
    const t = Math.max(0,Math.min(length,px*dx+pz*dz));
    return (px-dx*t)**2 + (pz-dz*t)**2 < clearance**2;
  });
}
