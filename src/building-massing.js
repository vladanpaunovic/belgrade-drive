import { polygonCollider } from './world-collision.js';

export const massingPoint = ([x,z]) => [x/4,z/4];

export function streamedBuildings(raw) {
  const omit = raw.buildingMassing?.omit;
  if (!omit?.length) return raw.buildings;
  const replaced = new Set(omit);
  return raw.buildings.filter((_, index) => !replaced.has(index));
}

export function* massingGround(raw) {
  for (const shape of raw.buildingMassing?.ground ?? []) {
    const [outer,...holes] = shape.map(ring=>ring.map(massingPoint));
    yield {shape:[outer,...holes], outer, collider:polygonCollider(outer,'building',holes)};
  }
}
