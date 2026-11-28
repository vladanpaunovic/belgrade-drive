import * as THREE from 'three';
import { loadModel } from './asset-models.js';
import { belgradeTime, latitude, longitude } from './city-time.js';
import { vehicleCollider } from './collision-shapes.js';
import { buildTram, makeTransitVehicle, transitSign } from './transit-models.js';
import { createScheduledFleet, daySeconds, scheduledPose, serviceDates } from './transit-schedule.js';

const maxFixAge = 90_000;
const types = [0, 3, 11];
const { clamp, lerp, smoothstep } = THREE.MathUtils;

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

function worldFix(report, last) {
  const x = (report.lon - longitude) * 78830;
  const z = (latitude - report.lat) * 111130;
  const travel = last ? Math.hypot(x - last.x, z - last.z) : 0;
  const elapsed = last ? (report.timestamp - last.timestamp) / 1000 : 0;
  const yaw = report.bearing !== null ? Math.PI - THREE.MathUtils.degToRad(report.bearing) :
    last && travel > 3 ? Math.atan2(x - last.x, z - last.z) : last?.yaw ?? 0;
  const speed = report.speed ?? (elapsed > 0 ? Math.min(25, travel / elapsed) : last?.speed ?? 0);
  return { ...report, x, z, yaw, speed };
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
  let fixes = new Map();
  let nearbyCounts = [0, 0, 0];
  let state = 'loading';
  let observedAt;
  let nextPollAt = 0;
  let selectAt = 0;
  let labelAt = 0;
  let polling = false;
  let timetable;
  let timetableDates;
  let timetableDate;
  let scheduledFleet;
  let displayMode;
  let fleetLimit = window.innerWidth < 650 ? 7 : 13;
  const maxDistance = 470;
  const caption = status.querySelector('strong');
  const details = status.querySelector('span');
  const planned = status.querySelector('small');
  window.addEventListener('resize', () => { fleetLimit = window.innerWidth < 650 ? 7 : 13; });

  afterFirstControl.then(() => {
    void fetch(`${import.meta.env.BASE_URL}data/transit.json`).then(response => {
      if (!response.ok) throw new Error('Timetable unavailable');
      return response.json();
    }).then(data => { timetable = data; }).catch(() => {});
    void fetch(`${import.meta.env.BASE_URL}data/transit-fleet.json.gz`).then(response => {
      if (!response.ok || !response.body) throw new Error('Scheduled fleet unavailable');
      if (response.headers.get('content-encoding') === 'gzip') return response.json();
      return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
    }).then(data => { scheduledFleet = createScheduledFleet(data); }).catch(() => {});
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

  async function refresh() {
    polling = true;
    nextPollAt = Date.now() + 15_000;
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}api/transit`, { signal: AbortSignal.timeout(9000) });
      if (!response.ok) throw new Error('Vehicle feed unavailable');
      const snapshot = await response.json();
      const updated = new Map();
      for (const report of snapshot.state === 'unconfigured' ? [] : snapshot.vehicles) {
        if (!types.includes(report.type)) continue;
        const prior = fixes.get(report.id);
        updated.set(report.id, prior && prior.timestamp >= report.timestamp ? prior : worldFix(report, prior));
      }
      state = snapshot.state;
      observedAt = snapshot.observedAt;
      fixes = updated;
      selectAt = 0;
      labelAt = 0;
      nextPollAt = Math.max(Date.now() + 1000, snapshot.nextRefreshAt || nextPollAt);
    } catch {
      state = fixes.size ? 'last-fix' : 'offline';
    } finally {
      polling = false;
    }
  }

  function selectVehicles(now, player) {
    selectAt = now + 250;
    const fresh = (state === 'live' || state === 'last-fix') && observedAt && now - observedAt < maxFixAge;
    let nearby = [];
    let mode = null;
    if (fresh) {
      for (const fix of fixes.values()) {
        if (now - fix.timestamp >= maxFixAge) continue;
        const distance = Math.hypot(fix.x - player.x, fix.z - player.z);
        if (distance <= maxDistance) nearby.push({ fix, distance });
      }
      mode = state;
    } else if (scheduledFleet && timetable) {
      const clock = timetableClock(now);
      if (clock.date >= timetable.start && clock.yesterday <= timetable.end) {
        mode = 'scheduled';
        nearby = scheduledFleet(clock, timetableDates, now, player, maxDistance);
      }
    }
    if (mode !== displayMode) {
      displayMode = mode;
      labelAt = 0;
    }
    nearby.sort((a, b) => a.distance - b.distance);
    nearbyCounts = types.map(type => nearby.filter(({ fix }) => fix.type === type).length);
    const selected = nearby.slice(0, fleetLimit).map(({ fix }) => fix);
    const wanted = new Map(selected.map(fix => [fix.id, fix]));
    for (const entry of pool) {
      if (wanted.get(entry.fix?.id)?.type === entry.type) continue;
      entry.fix = null;
      entry.body.visible = false;
    }
    for (const fix of selected) {
      prepareModel(fix.type);
      const source = sources.get(fix.type);
      if (!source) continue;
      let entry = pool.find(item => item.fix?.id === fix.id && item.type === fix.type);
      if (entry?.fix === fix) continue;
      entry ??= pool.find(item => !item.fix && item.type === fix.type);
      if (!entry) {
        entry = makeTransitVehicle(scene, source, fix.type);
        entry.collider = vehicleCollider('transit', entry.body, entry.width, entry.length);
        pool.push(entry);
      }
      if (entry.line !== fix.line || entry.destination !== fix.destination) {
        if (entry.sign) {
          entry.sign.map.dispose();
          entry.sign.dispose();
        }
        entry.sign = transitSign(fix.line, fix.destination);
        entry.front.material = entry.rear.material = entry.sign;
        entry.line = fix.line;
        entry.destination = fix.destination;
        entry.marker.line = fix.line;
      }
      if (fix.shape) {
        entry.fix = fix;
        continue;
      }
      const { position, rotation } = entry.body;
      const dx = fix.x - position.x;
      const dz = fix.z - position.z;
      const gap = Math.hypot(dx, dz);
      const aligns = yaw => dx * Math.sin(yaw) + dz * Math.cos(yaw) >= gap * .9;
      // Follow measured movement along the street. Apply ambiguous GPS corrections directly.
      const continuous = entry.body.visible && gap < 125 &&
        (gap <= 16 || (aligns(rotation.y) && aligns(fix.yaw)));
      entry.from = continuous ? { x: position.x, z: position.z, yaw: rotation.y } : fix;
      const elapsed = fix.timestamp - (entry.fix?.timestamp ?? fix.timestamp);
      entry.duration = gap <= 3 || !continuous ? 450 : clamp(elapsed, 850, 9_000);
      entry.fix = fix;
      entry.startedAt = now;
    }
  }

  function updateStatus(now, player) {
    labelAt = now + 2000;
    const summary = nearbyCounts.flatMap((count, i) => count
      ? [`${count} ${['tram', 'bus', 'trolleybus'][i]}${count === 1 ? '' : i === 0 ? 's' : 'es'}`] : []).join(' · ');
    caption.textContent = { live: 'Live transit', 'last-fix': 'Last GPS reports', scheduled: 'Scheduled transit' }[displayMode]
      ?? 'Public transport';
    details.textContent = displayMode ? summary ? `${summary} nearby` : 'No vehicles nearby'
      : availability[state] ?? availability.stale;
    status.title = displayMode === 'scheduled' ? 'Vehicles simulated from Belgrade’s published routes and timetable'
      : displayMode ? 'Vehicle positions from the configured GTFS Realtime feed' : '';
    if (!timetable) return;
    const clock = timetableClock(now);
    planned.textContent = scheduledDepartures(timetable, player, clock, timetableDates);
    planned.hidden = !planned.textContent;
  }

  const colliderAt = (x, z, radius) =>
    pool.find(entry => entry.body.visible && entry.solid && entry.collider.distance(x, z) < radius)?.collider;
  return {
    markers,
    colliderAt,
    blocked: (x, z, radius) => Boolean(colliderAt(x, z, radius)),
    update(player) {
      const now = Date.now();
      if (!polling && now >= nextPollAt) void refresh();
      if (now >= selectAt) selectVehicles(now, player);
      if (now >= labelAt) updateStatus(now, player);
      markers.length = 0;
      for (const entry of pool) {
        const { body, fix, from, marker } = entry;
        if (!fix || now - fix.timestamp >= maxFixAge) {
          body.visible = false;
          continue;
        }
        let pose;
        if (fix.shape) {
          pose = scheduledPose(fix, fix.elapsed + (now - fix.timestamp) / 1000);
          if (!pose) {
            body.visible = false;
            continue;
          }
        } else {
          const progress = clamp((now - entry.startedAt) / entry.duration, 0, 1);
          const t = entry.duration <= 850 ? smoothstep(progress, 0, 1) : progress;
          const turn = Math.atan2(Math.sin(fix.yaw - from.yaw), Math.cos(fix.yaw - from.yaw));
          pose = { x: lerp(from.x, fix.x, t), z: lerp(from.z, fix.z, t), yaw: from.yaw + turn * t,
            speed: now - fix.timestamp < 25_000 ? fix.speed : 0 };
        }
        const { x, z, yaw, speed } = pose;
        terrain.place(body, x, z, yaw, entry.type === 0 ? 9 : 2.8);
        body.visible = true;
        // Keep a correction from trapping the player inside a newly reported vehicle.
        entry.solid = entry.collider.distance(player.x, player.z) >= 1.35;
        marker.x = x;
        marker.z = z;
        marker.yaw = yaw;
        marker.speed = speed;
        markers.push(marker);
      }
    },
  };
}
