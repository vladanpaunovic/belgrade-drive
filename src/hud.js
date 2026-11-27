import { routeColor } from './navigation.js';

export const ui = Object.fromEntries([
  'world', 'map', 'street', 'waypoint', 'player-pin', 'mission-type', 'progress', 'city-sound',
  'destination', 'instruction', 'travel-mode', 'dashboard', 'instrument-cluster', 'speed', 'yugo-warnings',
  'motion-label', 'interact-label', 'camera', 'restart', 'city-mode', 'weather', 'phone-clock', 'transit-status', 'flight-mode', 'flight-status', 'flight-look',
  'phone', 'open-phone', 'close-phone', 'phone-map', 'phone-glass', 'open-player-setup',
  'fullscreen', 'fullscreen-label', 'fullscreen-feedback', 'fullscreen-tab',
  'cash-balance', 'open-wallet', 'wallet-board', 'wallet-balance', 'close-wallet',
  'wallet-jobs', 'wallet-parts', 'wallet-activity', 'wallet-hint', 'wallet-list', 'wallet-message',
  'phone-neighborhood', 'neighborhood-action', 'neighborhood-alternative', 'unpin-neighborhood',
  'neighborhood-subtitle', 'neighborhood-speaker', 'neighborhood-line',
  'park-walk', 'deliver-parcel', 'notice', 'sky-caption', 'brake-help', 'run-help', 'brake-touch',
  'courier-subtitle', 'courier-speaker', 'courier-line', 'courier-hint', 'courier-action',
  'courier-photo', 'courier-photo-note', 'courier-photo-image', 'courier-open-photo', 'courier-flip-photo', 'courier-close-photo',
  'street-action', 'street-action-label', 'street-action-touch', 'street-subtitle', 'street-speaker', 'street-line',
  'street-dispute', 'dispute-topic', 'dispute-source', 'dispute-speaker', 'dispute-line',
  'dispute-actions', 'dispute-reply', 'dispute-calm',
  'district-name', 'city-map', 'open-city-map', 'close-city-map', 'city-overview',
  'address-form', 'address-query', 'address-submit', 'address-results', 'address-status',
  'gps-guide', 'gps-maneuver', 'gps-remaining', 'gps-destination', 'gps-cancel',
  'city-navigate', 'map-selection', 'city-destination', 'city-drive', 'city-map-status', 'landmark-progress', 'map-central', 'map-whole', 'city-landmarks',
  'open-events', 'city-events', 'close-events', 'event-traffic', 'event-culture', 'event-feed-status',
  'event-list', 'event-info', 'event-place', 'event-title', 'event-dates', 'event-source',
  'event-instruction', 'event-start', 'event-error', 'event-action', 'leave-event',
  'open-satire', 'close-satire', 'satire-board', 'satire-roster', 'satire-progress', 'satire-board-status',
  'satire-cover', 'satire-area', 'satire-selected-title', 'satire-summary', 'satire-reference', 'satire-start',
  'main-objective', 'satire-objective', 'satire-title', 'satire-speaker', 'satire-hint',
  'satire-detail', 'satire-dialogue', 'satire-act', 'satire-leave',
  'shared-missions-open', 'shared-mission-action', 'shared-mission-alternative', 'shared-mission-route', 'shared-mission-leave',
].map(id => [id, document.getElementById(id)]));

const ink = '#1e2925';
const gold = '#ffc16b';
const mint = '#a0e3c6';

export function buildMinimap(map, drawCity) {
  const [west, east, north, south] = map.bounds;
  const margin = 195;
  const scale = 1.15;
  const layer = document.createElement('canvas');
  layer.width = Math.ceil((east - west + margin * 2) * scale);
  layer.height = Math.ceil((south - north + margin * 2) * scale);
  const base = layer.getContext('2d');
  base.scale(scale, scale);
  base.translate(margin - west, margin - north);

  function trace(ctx, points, close = false) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    if (close) ctx.closePath();
  }

  base.fillStyle = '#314437';
  for (const green of map.greens) {
    trace(base, green, true);
    base.fill();
  }

  base.lineJoin = 'round';
  base.lineCap = 'round';
  for (const { points, width, surface } of map.roads) {
    base.strokeStyle = surface === 'asphalt' ? '#778075' : '#485951';
    base.lineWidth = surface === 'asphalt' ? Math.max(2.5, width * 0.46) : 1.4;
    trace(base, points);
    base.stroke();
  }

  base.fillStyle = '#3d4840';
  for (const building of map.buildings) {
    trace(base, building.points, true);
    base.fill();
  }
  if (map.fountain) {
    base.beginPath();
    base.arc(map.fountain[0], map.fountain[1], 4.5, 0, Math.PI * 2);
    base.fillStyle = '#8bc8dd';
    base.fill();
  }

  const ctx = ui.map.getContext('2d');
  const width = ui.map.width;
  const height = ui.map.height;
  return (x, z, heading, route, target, transit, events = [], gps, friends = []) => {
    const focus = gps ? undefined : target;
    const anchor = focus ? [(focus[0] - x) * 0.19, (focus[1] - z) * 0.19] : [0, 0];
    const zoom = focus ? Math.min(
      0.94,
      (width / 2 - 16) / (Math.abs(focus[0] - x - anchor[0]) || 1),
      (height / 2 - 16) / (Math.abs(focus[1] - z - anchor[1]) || 1),
    ) : 0.94;
    const centerX = width / 2 - anchor[0] * zoom;
    const centerY = height / 2 - anchor[1] * zoom;
    const px = (x + margin - west) * scale;
    const py = (z + margin - north) * scale;
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.scale(zoom, zoom);
    ctx.translate(-x, -z);
    drawCity?.(ctx);
    ctx.restore();
    ctx.drawImage(layer, centerX - px * zoom / scale, centerY - py * zoom / scale, layer.width * zoom / scale, layer.height * zoom / scale);
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.scale(zoom, zoom);
    ctx.translate(-x, -z);

    if (!gps && target && route?.length) {
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      trace(ctx, route);
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#282519';
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.strokeStyle = gold;
      ctx.stroke();
    }
    if (target) {
      ctx.save();
      ctx.translate(...target);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = gold;
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
    }
    if (gps?.path.length > 1) {
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      trace(ctx, gps.path);
      ctx.lineWidth = 9;
      ctx.strokeStyle = '#132a31';
      ctx.stroke();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = routeColor;
      ctx.stroke();
    }
    if (gps?.target) {
      ctx.beginPath();
      ctx.arc(...gps.target, 6, 0, Math.PI * 2);
      ctx.fillStyle = routeColor;
      ctx.fill();
    }
    for (const { kind, point } of events) {
      if (Math.hypot(x - point[0], z - point[1]) > 320) continue;
      ctx.beginPath();
      ctx.arc(...point, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#202823';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = kind === 'traffic' ? '#ffd17b' : '#e5acec';
      ctx.stroke();
    }

    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const vehicle of transit) {
      const labelWidth = Math.max(21, ctx.measureText(vehicle.line).width + 7);
      const tram = vehicle.type === 0;
      ctx.fillStyle = tram ? '#523768' : '#174c5e';
      ctx.fillRect(vehicle.x - labelWidth / 2, vehicle.z - 8, labelWidth, 16);
      ctx.fillStyle = tram ? '#f6dcff' : '#cef2ff';
      ctx.fillText(vehicle.line, vehicle.x, vehicle.z + 0.5);
    }
    ctx.restore();
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(-heading);
    ctx.beginPath();
    ctx.moveTo(0, 11);
    ctx.lineTo(-7, -7);
    ctx.lineTo(0, -3);
    ctx.lineTo(7, -7);
    ctx.closePath();
    ctx.strokeStyle = '#121b17';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = mint;
    ctx.fill();
    ctx.restore();

    // Nearby players can share a car or spawn under the local player arrow.
    ctx.save();
    ctx.fillStyle = '#e3b6fc';
    ctx.strokeStyle = '#121b17';
    ctx.lineWidth = 2;
    for (const friend of friends) {
      const dx = (friend.x - x) * zoom;
      const dy = (friend.z - z) * zoom;
      const angle = Math.atan2(dy, dx);
      const distance = Math.max(19, Math.hypot(dx, dy));
      ctx.beginPath();
      ctx.arc(centerX + Math.cos(angle) * distance, centerY + Math.sin(angle) * distance, 4.5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  };
}

export function streetNear(roads, x, z) {
  let nearest = 35 ** 2;
  let label = 'Stari Grad';
  for (const { name, points } of roads) {
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1];
      const [bx, bz] = points[i];
      const dx = bx - ax;
      const dz = bz - az;
      const denominator = dx * dx + dz * dz;
      if (!denominator) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / denominator));
      const metric = (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2;
      if (metric < nearest) {
        nearest = metric;
        label = name;
      }
    }
  }
  return label;
}
