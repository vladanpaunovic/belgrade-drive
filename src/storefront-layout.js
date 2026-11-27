import * as THREE from 'three';
import { hasPhotographedFrontage } from './frontages.js';
import storefronts from './storefronts.json' with { type: 'json' };

export function locateStorefronts(buildings, ground) {
  const byId = new Map(buildings.map(building => [building.id, building]));
  const sites = [];
  for (const store of storefronts) {
    const building = byId.get(store.building);
    if (!building) continue;
    const { points } = building;
    const [from, to] = store.wall.map(point => point.join(','));
    const edge = points.findIndex((a, i) => {
      const b = points[(i + 1) % points.length].join(',');
      const start = a.join(',');
      return (start === from && b === to) || (start === to && b === from);
    });
    if (edge < 0) continue;
    const a = points[edge];
    const b = points[(edge + 1) % points.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const fraction = a.join(',') === from ? store.fraction : 1 - store.fraction;
    const orientation = THREE.ShapeUtils.isClockWise(points.map(point => new THREE.Vector2(...point))) ? 1 : -1;
    const x = THREE.MathUtils.lerp(a[0], b[0], fraction);
    const z = THREE.MathUtils.lerp(a[1], b[1], fraction);
    const nx = -(b[1] - a[1]) * orientation / length;
    const nz = (b[0] - a[0]) * orientation / length;
    const y = ground(x + nx * .62, z + nz * .62);
    const photo = hasPhotographedFrontage(building.id, edge, a, b);
    const half = (store.width ?? 0) * .5;
    const left = length * fraction - half;
    const right = length * fraction + half;
    const recess = !photo && (store.mount === 'awning' || store.mount === 'fascia') && left > .25 && right < length - .25;
    const opening = recess ? { left, right, bottom: y - .16, top: y + 2.93 } : undefined;
    sites.push({ ...store, x, y, z, nx, nz, edge, photo, opening });
  }
  return sites;
}

