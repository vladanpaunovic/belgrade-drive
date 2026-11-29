import { projectRoad } from './navigation-route.js';

export const routeColor = '#73dbf3';
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const bearing = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
const metersText = meters => meters >= 950 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters / 5) * 5} m`;

function prepareRoute({ path, streets, approach }, destination) {
  const steps = [];
  const progress = [0];
  let street = streets[0];
  for (let i = 1; i < path.length; i++) {
    progress.push(progress[i - 1] + distance(path[i - 1], path[i]));
    if (!streets[i] || streets[i] === street) continue;
    const incoming = bearing(path[Math.max(0, i - 2)], path[i]);
    const outgoing = bearing(path[i], path[Math.min(path.length - 1, i + 2)]);
    const change = Math.atan2(Math.sin(outgoing - incoming), Math.cos(outgoing - incoming));
    const turn = Math.abs(change) < .30 ? 'Continue on' : change > 0 ? 'Left onto' : 'Right onto';
    steps.push({ at: progress[i], label: `${turn} ${streets[i]}` });
    street = streets[i];
  }
  return { path, streets, approach, progress, steps, length: progress.at(-1), walk: distance(approach, [destination.x, destination.z]) };
}

function nearestPoint(route, point, cursor) {
  let nearest = { index: 0, along: 0, gap: distance(route.path[0], point) };
  const from = Math.max(0, cursor - 5);
  const to = Math.min(route.path.length - 1, cursor + 80);
  if (from > 0) nearest.gap = Infinity;
  for (let i = from; i < to; i++) {
    const { t, gap } = projectRoad(point, route.path[i], route.path[i + 1]);
    if (gap >= nearest.gap) continue;
    nearest = { index: i, gap, along: route.progress[i] + t * (route.progress[i + 1] - route.progress[i]) };
  }
  return nearest;
}

export function createNavigation(ui, origin, locations) {
  let worker;
  let requestId = 0;
  const pending = new Map();
  let destination, route;
  let revision = 0;
  let cursor = 0;
  let nextSample = 0;
  let offCourseSince;
  let rerouting = false;
  let parked = false;
  let arrived = false;
  let routeError = '';
  let roadworks = [];
  let roadworkSignature = '[]';
  let starting = false;

  function ask(message) {
    return new Promise((resolve, reject) => {
      if (!worker) {
        worker = new Worker(new URL('./navigation-worker.js', import.meta.url), { type: 'module' });
        worker.addEventListener('message', ({ data: { id, value, error } }) => {
          const job = pending.get(id);
          if (!job) return;
          pending.delete(id);
          if (error) job.reject(new Error(error));
          else job.resolve(value);
        });
        worker.addEventListener('error', () => {
          const error = new Error('Navigation could not start. Open the map and try again.');
          for (const job of pending.values()) job.reject(error);
          pending.clear();
          worker.terminate();
          worker = undefined;
        });
      }
      const id = ++requestId;
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, ...message });
    });
  }

  function setText(id, text) {
    if (ui[id].textContent !== text) ui[id].textContent = text;
  }

  async function directionsTo(place) {
    for (;;) {
      const current = roadworks;
      try {
        const result = await ask({ kind: 'route', origin: origin(), destination: place, roadworks: current });
        if (current === roadworks) return result;
      } catch (error) {
        if (current === roadworks) throw error;
      }
    }
  }

  function accept(place, directions) {
    destination = place;
    route = prepareRoute(directions, place);
    cursor = 0;
    nextSample = 0;
    offCourseSince = undefined;
    rerouting = parked = arrived = false;
    routeError = '';
    ui['gps-guide'].hidden = false;
    setText('gps-destination', place.name);
    setText('gps-maneuver', 'Follow the blue route');
    setText('gps-remaining', `${metersText(route.length)} to go`);
  }

  function clear() {
    revision++;
    destination = route = undefined;
    starting = false;
    rerouting = false;
    ui['gps-guide'].hidden = true;
  }
  ui['gps-cancel'].addEventListener('click', () => {
    clear();
    ui.world.focus({ preventScroll: true });
  });

  async function reroute(time) {
    rerouting = true;
    const version = revision;
    const place = destination;
    try {
      const directions = await directionsTo(place);
      if (version === revision) accept(place, directions);
    } catch {
      if (version !== revision) return;
      if (!route) {
        setText('gps-maneuver', 'No open driving route found');
        setText('gps-remaining', '');
      }
      offCourseSince = time + 5;
      routeError = 'Return to a mapped street';
      rerouting = false;
    }
  }

  function update(time, driving, position) {
    if (!route || arrived || time < nextSample) return;
    nextSample = time + .2;
    const point = [position.x, position.z];
    const target = [destination.x, destination.z];
    if (distance(point, target) <= (driving ? 16 : 10)) {
      arrived = true;
      setText('gps-maneuver', 'You’ve arrived');
      setText('gps-remaining', '');
      return;
    }
    if (!driving) {
      setText('gps-maneuver', parked ? 'Head to the address on foot' : 'Get back in the Yugo');
      setText('gps-remaining', parked ? metersText(distance(point, target)) : `${metersText(route.length - route.progress[cursor])} drive`);
      return;
    }
    const progress = nearestPoint(route, point, cursor);
    const remaining = route.length - progress.along;
    if (distance(point, route.approach) < 14 && remaining < 22) {
      parked = route.walk > 12;
      arrived = !parked;
      setText('gps-maneuver', parked ? 'Park here and continue on foot' : 'You’ve arrived');
      setText('gps-remaining', parked ? `${metersText(distance(point, target))} to the address` : '');
      return;
    }
    parked = false;
    if (progress.gap > 25) {
      offCourseSince ??= time;
      if (!starting && !rerouting && time - offCourseSince > 1.4) reroute(time);
      setText('gps-maneuver', rerouting ? 'Finding a way back to your route…' : routeError || 'You’re off your route');
      setText('gps-remaining', '');
      return;
    }
    offCourseSince = undefined;
    routeError = '';
    cursor = progress.index;
    const next = route.steps.find(step => step.at > progress.along + 4);
    const street = route.streets[cursor];
    setText('gps-maneuver', next?.label ?? (remaining < 60 ? 'Destination ahead' : street ? `Stay on ${street}` : 'Follow the blue route'));
    const turnDistance = next ? `${metersText(next.at - progress.along)} to turn · ` : '';
    setText('gps-remaining', `${turnDistance}${metersText(remaining)} to go`);
  }

  return {
    get destination() { return destination; },
    get route() { return route?.path; },
    get minimap() {
      if (!route) return undefined;
      return {
        path: arrived || parked ? [] : route.path.slice(Math.max(0, cursor - 1), cursor + 90),
        target: [destination.x, destination.z],
      };
    },
    setRoadworks(value) {
      const signature = JSON.stringify(value);
      if (signature === roadworkSignature) return;
      roadworkSignature = signature;
      roadworks = value;
      if (destination && !arrived && !parked) {
        route = undefined;
        setText('gps-maneuver', 'Checking roadworks for your route…');
        setText('gps-remaining', '');
        if (!starting && !rerouting) void reroute(nextSample);
      }
    },
    search(query) { return ask({ kind: 'search', query, origin: origin(), locations }); },
    async start(place) {
      const version = ++revision;
      rerouting = false;
      starting = true;
      try {
        const directions = await directionsTo(place);
        if (version === revision) accept(place, directions);
      } finally {
        if (version === revision) {
          starting = false;
          if (!route && destination) void reroute(nextSample);
        }
      }
    },
    clear,
    update,
  };
}
