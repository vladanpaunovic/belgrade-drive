const feed = 'https://api.adsb.lol/v2/point/44.8175/20.458/35';
const interval = 180_000;
let snapshot;
let retryAt = 0;
let pending;

function aircraftFrom(row) {
  const callsign = typeof row.flight === 'string' ? row.flight.trim() : '';
  const feet = Number.isFinite(row.alt_geom) ? row.alt_geom : row.alt_baro;
  if (!/^[A-Z]{3}[A-Z0-9]{1,5}$/.test(callsign) || !/^(A[2-5])$/.test(row.category ?? '') ||
      (row.dbFlags & 1) || ![row.lat, row.lon, row.track, row.gs, feet, row.seen_pos].every(Number.isFinite) ||
      row.alt_baro === 'ground' || row.seen_pos > 30 || feet < 350 || row.gs < 65) return null;
  return {
    id: row.hex, callsign, lat: row.lat, lon: row.lon, feet, heading: row.track, knots: row.gs,
    climb: Number.isFinite(row.geom_rate) ? row.geom_rate : (row.baro_rate ?? 0),
    age: Math.max(0, row.seen_pos),
  };
}

async function fetchFlights() {
  let received;
  retryAt = Date.now() + interval;
  try {
    const response = await fetch(feed, { signal: AbortSignal.timeout(6500) });
    if (response.status === 429) {
      const delay = Number(response.headers.get('Retry-After'));
      if (delay > 0) retryAt = Math.max(retryAt, Date.now() + delay * 1000);
    }
    if (!response.ok) return;
    received = await response.json();
    if (!Number.isFinite(received.now) || !Array.isArray(received.ac) || Math.abs(Date.now() - received.now) > 90_000) return;
  } catch {
    return;
  }
  snapshot = { observedAt: received.now, aircraft: received.ac.map(aircraftFrom).filter(Boolean) };
}

export async function flightMiddleware(request, response, next) {
  if (request.url?.split('?')[0] !== '/api/flights') return next();
  if (request.method !== 'GET') {
    response.writeHead(405, { Allow: 'GET' }).end();
    return;
  }
  if (!pending && Date.now() >= retryAt) pending = fetchFlights().finally(() => { pending = undefined; });
  if (pending) await pending;
  const recent = snapshot && Date.now() - snapshot.observedAt < 6 * 60_000;
  response.writeHead(recent ? 200 : 503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(recent ? { ...snapshot, nextRefreshAt: retryAt } : { nextRefreshAt: retryAt }));
}
