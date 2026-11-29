import { addressKey } from './navigation-search.js';
import { belgradeTime } from './city-time.js';

export function activeRoadworks(events, now = Date.now()) {
  const { date } = belgradeTime(now);
  return events.flatMap(({ roadwork }) =>
    roadwork && roadwork.start <= date && date <= roadwork.end ? [roadwork] : []);
}

export function roadworkBlocker(roadworks) {
  const byStreet = new Map();
  for (const { street, path } of roadworks) {
    const key = addressKey(street);
    if (!byStreet.has(key)) byStreet.set(key, []);
    const sections = byStreet.get(key);
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1];
      const dx = path[i][0] - x, dz = path[i][1] - z;
      const length = Math.hypot(dx, dz);
      if (length > 0) sections.push({ x, z, dx: dx / length, dz: dz / length, length });
    }
  }

  return (streetKey, a, b) => {
    const sections = byStreet.get(streetKey);
    if (!sections) return false;
    const vx = b[0] - a[0], vz = b[1] - a[1];
    const length = Math.hypot(vx, vz);
    if (!length) return false;
    return sections.some(({ x, z, dx, dz, length: span }) => {
      if (Math.abs(vx * dx + vz * dz) < length * .7) return false;
      const ax = a[0] - x, az = a[1] - z;
      const bx = b[0] - x, bz = b[1] - z;
      const start = ax * dx + az * dz, end = bx * dx + bz * dz;
      const overlap = Math.min(span, Math.max(start, end)) - Math.max(0, Math.min(start, end));
      if (overlap < Math.min(2, length * .5)) return false;
      const t = ((Math.max(0, Math.min(start, end)) + overlap / 2) - start) / (end - start);
      return Math.abs((ax + vx * t) * dz - (az + vz * t) * dx) <= 12;
    });
  };
}

export function nearRoadwork(works, position, radius) {
  return works.some(({ path }) => path.some(([x, z], i) => {
    const [endX, endZ] = path[i + 1] ?? path[i];
    const dx = endX - x, dz = endZ - z;
    const along = ((position.x - x) * dx + (position.z - z) * dz) / (dx * dx + dz * dz || 1);
    const t = Math.max(0, Math.min(1, along));
    return Math.hypot(position.x - x - t * dx, position.z - z - t * dz) < radius;
  }));
}
