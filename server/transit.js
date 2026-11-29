import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import GTFS from 'gtfs-realtime-bindings';

const interval = 15_000;
const maxAge = 90_000;
const futureTolerance = 10_000;
const { FeedMessage, FeedHeader, TripDescriptor } = GTFS.transit_realtime;

function recent(timestamp, now) {
  return Number.isFinite(timestamp) && timestamp >= now - maxAge && timestamp <= now + futureTolerance;
}

function readPositions(feed, index, now) {
  if (feed.header.incrementality !== FeedHeader.Incrementality.FULL_DATASET) {
    throw new Error('Expected a full GTFS Realtime snapshot');
  }
  const observedAt = Number(feed.header.timestamp) * 1000;
  if (!recent(observedAt, now)) return { state: 'stale' };
  const vehicles = new Map();
  let reports = 0;
  let positions = 0;
  let recentReports = 0;
  for (const entity of feed.entity) {
    const fix = entity.vehicle;
    if (!fix || entity.isDeleted) continue;
    reports++;
    if (!fix.position || fix.trip?.scheduleRelationship === TripDescriptor.ScheduleRelationship.CANCELED) continue;
    positions++;
    const timestamp = Object.hasOwn(fix, 'timestamp') ? Number(fix.timestamp) * 1000 : observedAt;
    if (!recent(timestamp, now) || timestamp > observedAt + futureTolerance) continue;
    recentReports++;
    const trip = Object.hasOwn(index.trips, fix.trip?.tripId) ? index.trips[fix.trip.tripId] : null;
    const routeId = fix.trip?.routeId || trip?.[0];
    if (!Object.hasOwn(index.routes, routeId)) continue;
    const [line, type] = index.routes[routeId];
    const { latitude: lat, longitude: lon } = fix.position;
    if (!(lat >= 44.2 && lat <= 45.2 && lon >= 19.9 && lon <= 21)) continue;
    const id = fix.vehicle?.id || entity.id;
    if (!id || (vehicles.get(id)?.timestamp ?? 0) >= timestamp) continue;
    const { bearing, speed } = fix.position;
    vehicles.set(id, {
      id, timestamp, lat, lon, line, type, destination: trip?.[0] === routeId ? trip[1] : '',
      bearing: Object.hasOwn(fix.position, 'bearing') && bearing >= 0 && bearing < 360 ? bearing : null,
      speed: Object.hasOwn(fix.position, 'speed') && speed >= 0 && speed < 65 ? speed : null,
    });
  }
  if (positions && !recentReports) return { state: 'stale' };
  if (feed.entity.length && !reports) throw new Error('Expected GTFS Realtime VehiclePositions');
  if (recentReports && !vehicles.size) return { state: 'unmatched' };
  return { state: 'live', observedAt, vehicles: [...vehicles.values()] };
}

export function createTransitFeed({ TRANSIT_VEHICLE_POSITIONS_URL: url, TRANSIT_API_TOKEN: token }) {
  let index;
  let latest = null;
  let state = url ? 'offline' : 'unconfigured';
  let nextRefreshAt = 0;
  let pending;

  async function refresh() {
    nextRefreshAt = Date.now() + interval;
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(6500) });
      if (response.status === 429 || response.status === 503) {
        const retryAfter = response.headers.get('Retry-After');
        if (retryAfter) {
          const seconds = Number(retryAfter);
          const resume = Number.isFinite(seconds) ? Date.now() + seconds * 1000 : Date.parse(retryAfter);
          if (Number.isFinite(resume)) nextRefreshAt = Math.max(nextRefreshAt, resume);
        }
      }
      if (!response.ok) throw new Error('Vehicle positions unavailable');
      const feed = FeedMessage.decode(new Uint8Array(await response.arrayBuffer()));
      index ??= JSON.parse(gunzipSync(readFileSync(new URL('./data/transit-index.json.gz', import.meta.url))));
      const result = readPositions(feed, index, Date.now());
      state = result.state;
      if (state === 'live') {
        if (!latest || result.observedAt >= latest.observedAt) latest = result;
        else state = 'stale';
      }
    } catch {
      state = 'offline';
    }
  }

  function snapshot(now = Date.now()) {
    const observedAt = latest?.observedAt ?? null;
    const usable = recent(observedAt, now);
    const vehicles = usable ? latest.vehicles.filter(fix => recent(fix.timestamp, now)) : [];
    const displayState = usable && state !== 'live' ? 'last-fix' : !usable && state === 'live' ? 'stale' : state;
    return { state: displayState, observedAt, vehicles, nextRefreshAt: nextRefreshAt || now + maxAge };
  }

  function poll() {
    if (url && !pending && Date.now() >= nextRefreshAt) {
      pending = refresh().finally(() => { pending = undefined; });
    }
    return pending;
  }

  return { poll, snapshot };
}

export function createTransitMiddleware(env, feed = createTransitFeed(env)) {
  return async (request, response, next) => {
    if (request.url?.split('?')[0] !== '/api/transit') return next();
    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' }).end();
      return;
    }
    await feed.poll();
    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(feed.snapshot()));
  };
}
