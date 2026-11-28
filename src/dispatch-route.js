const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const interpolate = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function nearbyRoads(segments, point) {
  const roads = [];
  for (const road of segments) {
    // This detour follows the unshifted waypoints rather than the room traffic lane path.
    if (road.curbLanes || road.mode !== 0 || road.layer !== 0 || road.width < 4.6 || road.startY !== undefined) continue;
    if (Math.min(distance(road.a, point), distance(road.b, point)) > 450) continue;
    roads.push(road, { ...road, a: road.b, b: road.a, dx: -road.dx, dz: -road.dz });
  }
  return roads;
}

export function findDispatchRoute(segments, point, affectedRoad, blocked) {
  const roads = nearbyRoads(segments, point);
  const turns = new Map();
  for (const road of roads) {
    const key = road.a.join(',');
    if (!turns.has(key)) turns.set(key, []);
    turns.get(key).push(road);
  }
  const candidates = roads.filter(road => road.length >= 8 && road.name && road.width < 12)
    .map(road => {
      const [x, z] = interpolate(road.a, road.b, 0.5);
      const lane = Math.min(road.width * .19, 1.5);
      const start = [x - road.dz * lane, z + road.dx * lane];
      const rank = distance(start, point) + (road.name === affectedRoad ? 80 : 0);
      return { road, start, rank };
    })
    .sort((a, b) => a.rank - b.rank);

  for (const { road, start } of candidates.slice(0, 28)) {
    if (blocked(...start, 1.7)) continue;
    const heading = Math.atan2(road.dx, road.dz);
    const queue = [{ road, path: [start], length: 0 }];
    const seen = new Set([road.a.join(',')]);
    for (const entry of queue) {
      const end = entry.road.b;
      const key = end.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      const origin = entry.path.at(-1);
      const length = entry.length + distance(origin, end);
      if (length >= 165) {
        const finish = interpolate(origin, end, (165 - entry.length) / distance(origin, end));
        if (!blocked(...finish, .8)) {
          const route = [...entry.path, finish];
          let meters = 0;
          for (let i = 1; i < route.length; i++) {
            const a = route[i - 1];
            const b = route[i];
            const leg = distance(a, b);
            if (meters + leg >= 65) {
              const approach = interpolate(a, b, (65 - meters) / leg);
              return {
                start: { x: start[0], z: start[1], heading },
                approach, finish,
                paths: [[...route.slice(0, i), approach], [approach, ...route.slice(i)]],
              };
            }
            meters += leg;
          }
        }
      }
      if (length >= 165) continue;
      for (const next of turns.get(key) ?? []) {
        if (next.name === affectedRoad && next.name !== entry.road.name) continue;
        queue.push({ road: next, path: [...entry.path, end], length });
      }
    }
  }
}
