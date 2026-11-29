import { spawn } from './route.js';

// Frequencies follow Serbian used-import rankings. Colors and condition vary within each model.
export const fleetVariants = [
  ['golf6', '#455769', .67, .64], ['polo', '#9f4748', .57, .44],
  ['passat', '#9eaaab', .81, .68], ['a4', '#343a3b', .74, .34],
  ['astra', '#67727b', .89, .72], ['golf6', '#b3b4af', .63, .25],
  ['octavia', '#52675d', .61, .54], ['polo', '#d4d3cc', .42, .24],
  ['punto', '#747a8c', .92, .82], ['golf6', '#444649', .68, .56],
  ['a4', '#7b858d', .83, .63], ['tiguan', '#384855', .19, .19],
  ['passat', '#687b70', .83, .55], ['astra', '#b7a68d', .82, .57],
  ['golf6', '#695052', .65, .47], ['polo', '#7a8490', .58, .76],
  ['octavia', '#d4d2ca', .58, .34], ['golf6', '#d2d3cf', .58, .21],
];

export function segmentsFor(map) {
  const result = [];
  for (const road of map.roads) {
    if (road.surface !== 'asphalt' || road.width < 6.6 || !road.name) continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const length = Math.hypot(b[0]-a[0],b[1]-a[1]);
      if (length < 0.2) continue;
      result.push({
        a, b, length, name: road.name, width: road.width, oneWay: road.oneWay, noParking: road.noParking,
        dx: (b[0] - a[0]) / length, dz: (b[1] - a[1]) / length,
      });
    }
  }
  return result;
}

function segmentGap(segment, x, z) {
  const { a, dx, dz, length } = segment;
  const t = Math.max(0,Math.min(length,(x-a[0])*dx+(z-a[1])*dz));
  return Math.hypot(a[0] + t * dx - x, a[1] + t * dz - z);
}

export function parkedPositions(segments, blocked) {
  const positions = [];
  for (const [i, road] of segments.entries()) {
    if (road.length < 27 || road.noParking) continue;
    const { a, dx, dz, width, length } = road;
    const offset = (width / 2 + 0.53) * (i % 3 ? 1 : -1);
    const along = length * (0.36 + (i % 6) * 0.05);
    const x = a[0] + along * dx + dz * offset;
    const z = a[1] + along * dz - dx * offset;
    if (Math.hypot(x - spawn[0], z - spawn[1]) < 10) continue;
    if ([0, -1.65, 1.65].some(v => blocked(x + dx * v, z + dz * v, 0.87))) continue;
    if (positions.some(p => Math.hypot(x - p.x, z - p.z) < 12)) continue;
    if (segments.some(other => other !== road && segmentGap(other, x, z) < other.width / 2 + 1.6)) continue;
    positions.push({ x, z, angle: Math.atan2(dx, dz) + (offset < 0 ? Math.PI : 0) });
  }
  // Keep the closest streets populated while bounding draw calls in the district.
  positions.sort((a, b) => Math.hypot(a.x - spawn[0], a.z - spawn[1]) - Math.hypot(b.x - spawn[0], b.z - spawn[1]));
  return positions.slice(0, 45);
}

export function makeGraph(roads, blocked) {
  const outgoing = new Map();
  const add = edge => {
    const key = edge.a.join();
    if (!outgoing.has(key)) outgoing.set(key, []);
    outgoing.get(key).push(edge);
  };
  for (const road of roads) {
    if ([road.a, road.b].some(([x, z]) => blocked(x, z, 0.78))) continue;
    add(road);
    if (!road.oneWay) add({ ...road, a: road.b, b: road.a, dx: -road.dx, dz: -road.dz });
  }
  return outgoing;
}

export function lanePoint(road, along) {
  const offset = road.oneWay ? 0.4 : Math.min(road.width * 0.295, 2.15);
  return [
    road.a[0] + road.dx * along - road.dz * offset,
    road.a[1] + road.dz * along + road.dx * offset,
  ];
}

