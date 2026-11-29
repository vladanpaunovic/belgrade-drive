import { loadModel } from './asset-models.js';
import { belgradeTime } from './city-time.js';
import { vehicleBodyCollider } from './collision-shapes.js';
import { buildTram, makeTransitVehicle, transitSign } from './transit-models.js';
import { daySeconds, serviceDates } from './transit-schedule.js';

import { appendMovement, sampleMovement } from './multiplayer-interpolation.js';
import { transitDimensions } from './transit-dimensions.js';

const types = [0, 3, 11];

function scheduledDepartures(data, player, clock, dates) {
  if (clock.date < data.start || clock.date > data.end) return 'Timetable out of date';
  let nearest;
  let nearestDistance = 135;
  for (const stop of data.stops) {
    const [, x, z] = stop;
    const distance = Math.hypot(x - player.x, z - player.z);
    if (distance < nearestDistance) {
      nearest = stop;
      nearestDistance = distance;
    }
  }
  if (!nearest) return '';

  const [name, , , departures] = nearest;
  const next = [];
  for (const [service, line, times] of departures) {
    const today = dates[0].has(service);
    const yesterday = dates[1].has(service) && times.at(-1) >= daySeconds;
    if (!today && !yesterday) continue;
    for (const departure of times) {
      const until = departure - clock.seconds;
      if (today && until >= 0 && until <= 5400) next.push({ line, wait: until });
      if (yesterday && until >= daySeconds && until <= daySeconds + 5400) {
        next.push({ line, wait: until - daySeconds });
      }
    }
  }
  next.sort((a, b) => a.wait - b.wait);
  return next.length
    ? `${name} · Scheduled ${next.slice(0, 2).map(({ line, wait }) => `${line} ${Math.ceil(wait / 60)} min`).join(' / ')}`
    : `${name} · No departures scheduled in 90 min`;
}

const availability = {
  loading: 'Connecting to vehicle feed…',
  unconfigured: 'Vehicle feed not connected',
  offline: 'Vehicle feed offline',
  stale: 'GPS reports expired',
  unmatched: 'GPS routes could not be matched',
};

export function createTransit(scene, terrain, status, afterFirstControl) {
  const pool = [];
  const markers = [];
  const sources = new Map();
  const vehicles = new Map();
  let nearbyCounts = [0, 0, 0];
  let state = 'loading';
  let displayMode;
  let labelAt = 0;
  let timetable;
  let timetableDates;
  let timetableDate;
  const caption = status.querySelector('strong');
  const details = status.querySelector('span');
  const planned = status.querySelector('small');

  afterFirstControl.then(() => {
    void fetch(`${import.meta.env.BASE_URL}data/transit.json`).then(response => {
      if (!response.ok) throw new Error('Timetable unavailable');
      return response.json();
    }).then(data => { timetable = data; }).catch(() => {});
  });

  function timetableClock(now) {
    const clock = belgradeTime(now);
    if (clock.date !== timetableDate) {
      timetableDate = clock.date;
      timetableDates = serviceDates(timetable, clock);
    }
    return clock;
  }

  let busRetryAt = 0;
  function prepareModel(type) {
    if (sources.has(type)) return;
    if (type === 0) {
      sources.set(type, buildTram());
    } else if (Date.now() >= busRetryAt) {
      busRetryAt = Infinity;
      void loadModel('city-bus.glb').then(model => {
        sources.set(3, model);
        sources.set(11, model);
      }).catch(() => { busRetryAt = Date.now() + 30_000; });
    }
  }

  function receive(snapshot, tick) {
    if (state !== snapshot?.state || displayMode !== snapshot?.mode) labelAt = 0;
    state = snapshot?.state ?? 'loading';
    displayMode = snapshot?.mode;
    const rows = snapshot?.vehicles ?? [];
    const wanted = new Set(rows.map(row => row[0]));
    for (const id of vehicles.keys()) if (!wanted.has(id)) vehicles.delete(id);
    nearbyCounts = types.map(type => rows.filter(row => row[5] === type).length);
    for (const row of rows) {
      const [id, x, z, heading, speed, type, , , y] = row;
      let entity = vehicles.get(id);
      if (!entity || entity.next[5] !== type) {
        const body = { ...transitDimensions(type) };
        const collider = vehicleBodyCollider('transit', body);
        collider.velocity = () => [Math.sin(body.heading) * body.speed, Math.cos(body.heading) * body.speed];
        entity = { body, collider, heightField: 8, epochField: 9 };
        vehicles.set(id, entity);
      }
      appendMovement(entity, tick, row);
      Object.assign(entity.body, { x, z, heading, y, speed });
      prepareModel(type);
    }
  }

  function updateStatus(now, player) {
    labelAt = now + 2000;
    const summary = nearbyCounts.flatMap((count, i) => count
      ? [`${count} ${['tram', 'bus', 'trolleybus'][i]}${count === 1 ? '' : i === 0 ? 's' : 'es'}`] : []).join(' · ');
    caption.textContent = { live: 'Transit from live reports', 'last-fix': 'Last GPS reports', scheduled: 'Scheduled transit' }[displayMode]
      ?? 'Public transport';
    details.textContent = displayMode ? summary ? `${summary} nearby` : 'No vehicles nearby'
      : availability[state] ?? availability.stale;
    status.title = displayMode === 'scheduled' ? 'Vehicles simulated from Belgrade’s published routes and timetable'
      : displayMode ? 'Simulated traffic based on the configured GTFS Realtime vehicle reports' : '';
    if (!timetable) return;
    const clock = timetableClock(now);
    planned.textContent = scheduledDepartures(timetable, player, clock, timetableDates);
    planned.hidden = !planned.textContent;
  }

  function colliderAt(x, z, radius, minY = -Infinity) {
    for (const { body, collider } of vehicles.values()) {
      if (body.y + body.height >= minY && collider.distance(x, z) < radius) return collider;
    }
  }

  return {
    markers,
    receive,
    colliders: function* () { for (const { collider } of vehicles.values()) yield collider; },
    colliderAt,
    blocked: (...args) => Boolean(colliderAt(...args)),
    update(player, tick, dt) {
      const now = Date.now();
      if (now >= labelAt) updateStatus(now, player);
      for (const entry of pool) {
        if (vehicles.get(entry.id)?.next[5] === entry.type) continue;
        entry.id = undefined;
        entry.body.visible = false;
      }
      markers.length = 0;
      for (const [id, entity] of vehicles) {
        const [, , , , , type, line, destination] = entity.next;
        const source = sources.get(type);
        if (!source) continue;
        let entry = pool.find(item => item.id === id) ?? pool.find(item => !item.id && item.type === type);
        if (!entry) {
          entry = makeTransitVehicle(scene, source, type);
          pool.push(entry);
        }
        entry.id = id;
        if (entry.line !== line || entry.destination !== destination) {
          if (entry.sign) {
            entry.sign.map.dispose();
            entry.sign.dispose();
          }
          entry.sign = transitSign(line, destination);
          entry.front.material = entry.rear.material = entry.sign;
          entry.line = line;
          entry.destination = destination;
        }
        const [x, z, yaw, speed, y] = sampleMovement(entity, tick, dt);
        terrain.place(entry.body, x, z, yaw, transitDimensions(type).halfAxle, 0, 0, 0, y);
        entry.body.visible = true;
        Object.assign(entry.marker, { x, z, yaw, speed, line });
        markers.push(entry.marker);
      }
    },
  };
}
