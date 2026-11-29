import { daySeconds, scheduledDistance } from './transit-schedule.js';

export function buildRailServices({ legs, journeys }) {
  const trains = new Map();
  for (const row of journeys) {
    const [number] = row;
    if (!trains.has(number)) trains.set(number, []);
    trains.get(number).push(row);
  }
  const services = [];
  for (const [number, rows] of trains) {
    let trip;
    for (const [, stock, leg, origin, destination, arrival, departure, end, days] of rows.sort((a, b) => a[6] - b[6])) {
      if (!trip || trip.destination !== origin || trip.calls.at(-1)[0] !== arrival) {
        trip = { number, stock, days, start: arrival, end, destination, calls: [[arrival, departure]],
          stops: [0], path: [], stations: [origin], bounds: [Infinity, -Infinity, Infinity, -Infinity] };
        services.push(trip);
      } else {
        trip.calls.at(-1)[1] = departure;
      }
      trip.destination = destination;
      trip.end = end;
      for (const [x, z, flag, y] of legs[leg]) {
        const before = trip.path.at(-1);
        const length = before ? Math.hypot(x - before.x, z - before.z) : 0;
        if (before && length < .005) {
          before.flag = flag;
          continue;
        }
        const [west, east, north, south] = trip.bounds;
        trip.bounds = [Math.min(west, x), Math.max(east, x), Math.min(north, z), Math.max(south, z)];
        trip.path.push({ x, z, y, flag, distance: (before?.distance ?? 0) + length });
      }
      trip.calls.push([end, end]);
      trip.stops.push(trip.path.at(-1).distance);
      trip.stations.push(destination);
    }
  }
  return services.filter(trip => trip.path.length > 1);
}

export function railPosition(path, distance) {
  let left = 1, right = path.length - 1;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (path[mid].distance <= distance) left = mid + 1;
    else right = mid;
  }
  const a = path[left - 1], b = path[left];
  const t = (distance - a.distance) / (b.distance - a.distance);
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  return { x: a.x + t * dx, y: a.y + t * dy, z: a.z + t * dz,
    yaw: Math.atan2(dx, dz), pitch: -Math.atan2(dy, Math.hypot(dx, dz)), underground: Boolean(a.flag & 1) };
}

export function runsOn(trip, weekday) {
  return Boolean(trip.days & (1 << weekday));
}

export function railMotion(trip, clock, fraction, start, end) {
  if (clock.date >= start && clock.date <= end && runsOn(trip, clock.weekday)) {
    const motion = scheduledDistance(trip, clock.seconds + fraction);
    if (motion) return motion;
  }
  if (clock.yesterday >= start && clock.yesterday <= end && runsOn(trip, (clock.weekday + 6) % 7)) {
    return scheduledDistance(trip, clock.seconds + daySeconds + fraction);
  }
}
