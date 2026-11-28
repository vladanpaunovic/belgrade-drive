import surveyed from './corridor-barriers.json' with {type:'json'};
import streets from './corridor-streets.json' with {type:'json'};

// Tile rows store a type and a half-metre polyline. Both simulations use the rendered width.
export const barrierWidths = [.2,.36,.86,.36,.36,.86,.38,.36,.38];

export function realmBarriers(realm, key) {
  const inferred = realm?.collectorFrontages?.barriers;
  const authored = surveyed[key];
  return inferred || authored ? [...(realm?.barriers ?? []), ...(inferred ?? []), ...(authored ?? [])] : realm?.barriers;
}

export function realmStreet(rows = [], key) {
  return streets[key]?.poles ? [...rows,...streets[key].poles] : rows;
}

export function realmStreetScenery(key) {
  return streets[key];
}

export function* barrierSegments([kind,points]) {
  for (let i=1;i<points.length;i++) {
    const [x,z] = points[i-1].map(value=>value/2);
    const [endX,endZ] = points[i].map(value=>value/2);
    const length = Math.hypot(endX-x,endZ-z);
    if (length < .25) continue;
    const dx = (endX-x)/length, dz = (endZ-z)/length;
    yield {kind,length,point:(along,across)=>[x+dx*along-dz*across,z+dz*along+dx*across]};
  }
}

export function* barrierFootprints(rows) {
  for (const row of rows) for (const {kind,length,point} of barrierSegments(row)) {
    const half = barrierWidths[kind]/2;
    yield [point(0,-half),point(length,-half),point(length,half),point(0,half)];
  }
}
