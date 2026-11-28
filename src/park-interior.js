import { signedDistance } from './world-collision.js';

const stripHeight = 48;
const treeClearance = 4;
const prepared = new WeakMap();

// Ground samples need the side of the park boundary. Tree samples also need
// four metres of clearance. Edges farther away in z cannot affect either test.
function prepareRing(ring) {
  if (ring.length <= 12) return (x,z) => signedDistance(x,z,ring);
  const strips = new Map();
  for (let i = 0, j = ring.length-1; i < ring.length; j=i++) {
    const [ax,az] = ring[j], [bx,bz] = ring[i];
    const dx = bx-ax, dz = bz-az, lengthSquared = dx*dx+dz*dz;
    if (!lengthSquared) continue;
    const edge = { ax,az,bz,dx,dz,lengthSquared };
    const first = Math.floor((Math.min(az,bz)-treeClearance)/stripHeight);
    const last = Math.floor((Math.max(az,bz)+treeClearance)/stripHeight);
    for (let row=first; row<=last; row++) {
      if (!strips.has(row)) strips.set(row,[]);
      strips.get(row).push(edge);
    }
  }
  return (x,z) => {
    const edges = strips.get(Math.floor(z/stripHeight));
    if (!edges) return Infinity;
    let inside = false, nearSquared = Infinity;
    for (const {ax,az,bz,dx,dz,lengthSquared} of edges) {
      const px = x-ax, pz = z-az;
      if ((az>z) !== (bz>z) && x < dx*pz/dz+ax) inside = !inside;
      const t = Math.max(0, Math.min(1,(px*dx+pz*dz)/lengthSquared));
      nearSquared = Math.min(nearSquared,(px-t*dx)**2+(pz-t*dz)**2);
    }
    return (inside ? -1 : 1)*Math.sqrt(nearSquared);
  };
}

export function parkInterior(rings) {
  let contains = prepared.get(rings);
  if (!contains) {
    const [outer,...holes] = rings.map(prepareRing);
    contains = (x,z,forTree=false) => {
      const clearance = forTree ? treeClearance : 0;
      return outer(x,z) < -clearance && holes.every(hole => hole(x,z) >= clearance);
    };
    prepared.set(rings,contains);
  }
  return contains;
}
