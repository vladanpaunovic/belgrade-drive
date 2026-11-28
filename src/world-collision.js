import { billboardColliders } from './billboard-sites.js';
import { circleCollider } from './collision-shapes.js';
import { fortressCollision, isThroughGate } from './fortress.js';

export function signedDistance(x, z, ring) {
  let inside = false;
  let nearest = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const [bx, bz] = ring[i];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
    const dx = bx - ax;
    const dz = bz - az;
    const squared = dx * dx + dz * dz;
    if (squared === 0) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / squared));
    nearest = Math.min(nearest, (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2);
  }
  return inside ? -Math.sqrt(nearest) : Math.sqrt(nearest);
}

export function polygonCollider(ring, kind = 'building', holes = []) {
  const distance = holes.length ?
    (x,z) => holes.reduce((gap,hole)=>Math.max(gap,-signedDistance(x,z,hole)),signedDistance(x,z,ring)) :
    (x,z) => signedDistance(x,z,ring);
  return {kind,distance};
}

export function staticColliders(map) {
  const buckets = new Map();
  const size = 24;
  const footprints = [
    ...map.buildings.filter(building => !isThroughGate(building)).map(({ points }) => points),
    ...fortressCollision(map),
  ];
  const colliders = [
    ...footprints.map(points => ({ points, collider: polygonCollider(points) })),
    ...billboardColliders,
  ];
  if (map.monument) colliders.push({ points: map.monument, collider: polygonCollider(map.monument, 'street') });
  for (const { points, collider } of colliders) {
    const xs = points.map(p => p[0]);
    const zs = points.map(p => p[1]);
    for (let x = Math.floor((Math.min(...xs) - 3) / size); x <= Math.floor((Math.max(...xs) + 3) / size); x++) {
      for (let z = Math.floor((Math.min(...zs) - 3) / size); z <= Math.floor((Math.max(...zs) + 3) / size); z++) {
        const key = `${x},${z}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(collider);
      }
    }
  }

  const fountain = map.fountain && circleCollider('street', ...map.fountain.slice(0, 2), .7);
  return (x, z, radius) => fountain?.distance(x, z) < radius ? fountain
    : buckets.get(`${Math.floor(x / size)},${Math.floor(z / size)}`)?.find(collider => collider.distance(x, z) < radius);
}

