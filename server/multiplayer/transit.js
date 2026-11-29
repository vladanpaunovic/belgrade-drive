import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { belgradeTime, latitude, longitude } from '../../src/city-time.js';
import { vehicleBodyCollider } from '../../src/collision-shapes.js';
import { angleDelta } from '../../src/driving.js';
import { motionStep } from '../../src/multiplayer-motion.js';
import { CAF_URBOS, transitDimensions } from '../../src/transit-dimensions.js';
import { createScheduledFleet, scheduledPose, serviceDates } from '../../src/transit-schedule.js';

const data = new URL('../../public/data/', import.meta.url);
const maxSpeed = 25;
const range = 470;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const transitType = type => type === 0 || type === 3 || type === 11;

let scheduled;
function publishedSchedule() {
  return scheduled ??= {
    timetable: JSON.parse(readFileSync(new URL('transit.json', data))),
    fleet: createScheduledFleet(JSON.parse(gunzipSync(readFileSync(new URL('transit-fleet.json.gz', data))))),
  };
}

function scheduledTarget(fix, elapsed) {
  const pose = scheduledPose(fix, elapsed);
  return pose && { ...pose, heading: pose.yaw };
}

function liveTarget(report, previous) {
  const x = (report.lon - longitude) * 78830, z = (latitude - report.lat) * 111130;
  const travel = previous ? Math.hypot(x - previous.x, z - previous.z) : 0;
  const heading = Number.isFinite(report.bearing) ? Math.PI - report.bearing * Math.PI / 180 :
    travel > 3 ? Math.atan2(x - previous.x, z - previous.z) : previous?.heading ?? 0;
  const elapsed = previous ? (report.timestamp - previous.timestamp) / 1000 : 0;
  const estimatedRate = elapsed > 0 && travel > 0 ? travel / elapsed : previous?.travelRate ?? 0;
  const travelRate = Math.min(maxSpeed, report.speed > 0 ? report.speed : estimatedRate);
  return { ...report, x, z, heading, travelRate, model: report.type === 0 ? CAF_URBOS : undefined };
}

function continuous(from, to) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const travel = Math.hypot(dx, dz);
  const aligns = heading => dx * Math.sin(heading) + dz * Math.cos(heading) >= travel * .9;
  return travel < 125 && travel <= (to.timestamp - from.timestamp) / 1000 * maxSpeed + 3 &&
    (travel <= 16 || (aligns(from.heading) && aligns(to.heading)));
}

export function createCityTransit(feed, schedule = publishedSchedule) {
  const bodies = new Map();
  let nextSelection = -Infinity;
  let state = 'unconfigured', mode = null;
  let dates, date, epoch = 0;
  const near = (point, anchors) => anchors.some(anchor => distance(point, anchor) <= range);

  function select(now, anchors) {
    nextSelection = now + 250;
    const snapshot = feed.snapshot(now);
    state = snapshot.state;
    mode = state === 'live' || state === 'last-fix' ? state : null;
    if (mode) {
      const live = new Map();
      for (const report of snapshot.vehicles) {
        if (!transitType(report.type)) continue;
        const prior = bodies.get('live:' + report.id)?.target;
        const target = prior && prior.timestamp >= report.timestamp ? prior : liveTarget(report, prior);
        if (near(target, anchors) || near(bodies.get('live:' + report.id) ?? target, anchors)) {
          live.set('live:' + report.id, target);
        }
      }
      return live;
    }

    const { timetable, fleet } = schedule();
    const clock = belgradeTime(now);
    if (clock.date < timetable.start || clock.yesterday > timetable.end) return new Map();
    mode = 'scheduled';
    if (date !== clock.date) {
      date = clock.date;
      dates = serviceDates(timetable, clock);
    }
    const picks = new Map();
    for (const anchor of anchors) {
      const nearby = fleet(clock, dates, now, anchor, range);
      nearby.sort((a, b) => a.distance - b.distance);
      for (const { fix } of nearby.slice(0, 18)) picks.set(fix.id, fix);
    }
    // A delayed trip stays in the room while its simulated position is still relevant.
    for (const [id, body] of bodies) {
      if (body.target.shape && !picks.has(id) && near(body, anchors)) picks.set(id, body.target);
    }
    return picks;
  }

  return {
    bodies,
    update(now, observers, place, overlaps, move, add) {
      const projected = (pose, body) => ({...pose,...place({...pose,deck:body?.deck,y:body?.y},true)});
      if (now >= nextSelection) {
        const anchors = new Map();
        for (const body of observers) {
          const key = `${Math.floor(body.x / 90)},${Math.floor(body.z / 90)}`;
          if (!anchors.has(key)) anchors.set(key, body);
        }
        const wanted = anchors.size ? select(now, [...anchors.values()]) : new Map();
        for (const [id, body] of bodies) {
          if (wanted.has(id)) continue;
          body.active = false;
          bodies.delete(id);
        }
        for (const [id, target] of wanted) {
          let body = bodies.get(id);
          const pose = target.shape ? scheduledTarget(target, target.elapsed) : target;
          if (!pose) continue;
          if (body?.type !== target.type || body.model !== target.model) {
            if (body) { body.active = false; bodies.delete(id); }
            body = { ...projected(pose), ...transitDimensions(target.type, target.model),
              id, type: target.type, model: target.model, line: target.line, destination: target.destination,
              elapsed: target.elapsed, speed: 0, active: true, epoch: ++epoch, target };
            if (overlaps(body, body)) continue;
            body.collider = vehicleBodyCollider('transit', body);
            body.collider.velocity = () => [body.vx ?? 0, body.vz ?? 0];
            bodies.set(id, body);
            add(body);
          } else if (!target.shape && body.target !== target) {
            // A stale interval or ambiguous map correction is a new pose, never a physical sweep.
            body.teleport = body.teleport || !continuous(body.target, target);
            Object.assign(body, { target, line: target.line, destination: target.destination });
          }
        }
      }

      for (const body of bodies.values()) {
        const { target } = body;
        let advance = motionStep;
        let to;
        if (target.shape) {
          const planned = scheduledTarget(target, body.elapsed);
          advance *= Math.min(1, maxSpeed / (planned?.speed || maxSpeed));
          to = scheduledTarget(target, body.elapsed + advance);
          if (!to) {
            body.active = false;
            bodies.delete(body.id);
            continue;
          }
        } else if (body.teleport) {
          body.vx = body.vz = body.speed = 0;
          const pose = projected(target);
          if (!overlaps({ ...body, ...pose }, body)) {
            Object.assign(body, { x: pose.x, z: pose.z, heading: pose.heading, y: pose.y, deck: pose.deck,
              teleport: false, contact: undefined, epoch: ++epoch, vx: 0, vz: 0, speed: 0 });
            add(body);
          }
          continue;
        } else {
          const destination = projected(target, body);
          const gap = distance(body, destination);
          const fraction = gap ? Math.min(1, target.travelRate * motionStep / gap) : 1;
          const turn = angleDelta(target.heading, body.heading);
          to = { x: body.x + (destination.x - body.x) * fraction, z: body.z + (destination.z - body.z) * fraction,
            heading: body.heading + Math.max(-.07, Math.min(.07, turn * fraction)) };
        }
        if (target.shape) to = projected(to, body);
        body.vx = (to.x - body.x) / motionStep;
        body.vz = (to.z - body.z) / motionStep;
        const { contact, fraction } = move(body, to);
        if (target.shape) body.elapsed += advance * fraction;
        if (contact) body.vx = body.vz = 0;
        body.speed = Math.hypot(body.vx, body.vz);
      }
    },
    snapshot(anchor) {
      const nearby = [...bodies.values()].filter(body => distance(body, anchor) <= range)
        .sort((a, b) => distance(a, anchor) - distance(b, anchor));
      const vehicles = nearby.filter((body, i) => i < 18 || distance(body, anchor) < 45);
      return { state, mode, vehicles };
    },
  };
}
