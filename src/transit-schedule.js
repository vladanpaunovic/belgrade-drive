export const daySeconds = 86400;

export function serviceDates(data, clock) {
  const active = (day, weekday) => {
    const services = new Set();
    if (day < data.start || day > data.end) return services;
    for (const [id, calendar] of Object.entries(data.services)) {
      if (day >= calendar.start && day <= calendar.end && calendar.days[weekday]) services.add(id);
    }
    for (const [id, date, kind] of data.exceptions) {
      if (day !== date) continue;
      if (kind === 1) services.add(id);
      else services.delete(id);
    }
    return services;
  };
  return [active(clock.date, clock.weekday), active(clock.yesterday, (clock.weekday + 6) % 7)];
}

function firstAfter(values, time, value = x => x) {
  let left = 0;
  let right = values.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (value(values[mid]) <= time) left = mid + 1;
    else right = mid;
  }
  return left;
}

const arrival = call => typeof call === 'number' ? call : call[0];
const pathDistance = point => point[2];

export function scheduledDistance({ stops, calls }, time) {
  if (time < 0) return;
  const nextIndex = firstAfter(calls, time, arrival);
  if (nextIndex === 0 || nextIndex === calls.length) return;
  const call = calls[nextIndex - 1];
  const arrive = arrival(call);
  const nextArrival = arrival(calls[nextIndex]);
  const from = stops[nextIndex - 1];
  const to = stops[nextIndex];
  // Most equal arrival/departure times are rounded to minutes in the source.
  const leaves = typeof call !== 'number' ? call[1] :
    nextIndex === 1 ? arrive : arrive + Math.min(8, (nextArrival - arrive) / 3);
  const speed = time >= leaves && nextArrival > leaves ? (to - from) / (nextArrival - leaves) : 0;
  return { distance: from + speed * Math.max(0, time - leaves), speed };
}

export function scheduledPose(fix, time) {
  const motion = scheduledDistance(fix, time);
  if (!motion) return;
  const { distance, speed } = motion;
  const { shape } = fix;
  const segment = Math.min(shape.length - 1, firstAfter(shape, distance, pathDistance));
  const [x, z, start] = shape[segment - 1];
  const [endX, endZ, end] = shape[segment];
  const progress = Math.min(1, (distance - start) / (end - start));
  return { x: x + (endX - x) * progress, z: z + (endZ - z) * progress,
    yaw: Math.atan2(endX - x, endZ - z), speed };
}

export function createScheduledFleet({ shapes, routes, patterns }) {
  const paths = shapes.map(([bounds, points]) => {
    let distance = 0;
    const shape = points.map(([x, z], i) => {
      if (i) distance += Math.hypot(x - points[i - 1][0], z - points[i - 1][1]);
      return [x, z, distance];
    });
    return { bounds, shape, trips: [] };
  });
  for (const [index, [route, service, calls, starts]] of patterns.entries()) {
    const [path, line, type, destination, stops] = routes[route];
    paths[path].trips.push({ index, line, type, destination, stops, service, calls, starts,
      duration: arrival(calls.at(-1)) });
  }
  return (clock, dates, now, player, radius) => {
    const nearby = [];
    const seconds = clock.seconds + (now % 1000) / 1000;
    for (const { bounds: [west, east, north, south], shape, trips } of paths) {
      if (player.x < west - radius || player.x > east + radius ||
          player.z < north - radius || player.z > south + radius) continue;
      for (const [offset, services] of dates.entries()) {
        const local = seconds + offset * daySeconds;
        for (const { index, line, type, destination, stops, service, calls, starts, duration } of trips) {
          if (!services.has(service)) continue;
          for (let i = firstAfter(starts, local - duration); i < starts.length && starts[i] <= local; i++) {
            const elapsed = local - starts[i];
            const fix = { id: `schedule:${offset ? clock.yesterday : clock.date}:${index}:${starts[i]}`,
              line, type, destination, shape, stops, calls, elapsed, timestamp: now };
            const pose = scheduledPose(fix, elapsed);
            if (!pose) continue;
            const distance = Math.hypot(pose.x - player.x, pose.z - player.z);
            if (distance <= radius) nearby.push({ fix, distance });
          }
        }
      }
    }
    return nearby;
  };
}
