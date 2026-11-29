import { brankoDeckState, brankoSurface } from './branko-bridge.js';
import { fitPalaceGrade } from './palace-serbia-site.js';

const clamp = (value, max) => Math.max(0, Math.min(max, value));
const lerp = (a, b, t) => a + (b - a) * t;

export function elevationGrid({ west, north, step, columns, rows, values }) {
  return (x, z) => {
    const u = clamp((x - west) / step, columns - 1);
    const v = clamp((z - north) / step, rows - 1);
    const col = Math.min(columns - 2, Math.floor(u));
    const row = Math.min(rows - 2, Math.floor(v));
    const i = row * columns + col;
    return lerp(lerp(values[i], values[i + 1], u - col),
      lerp(values[i + columns], values[i + columns + 1], u - col), v - row);
  };
}

export function cityRaster(data, step, size, left, top) {
  const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0));
  const heights = new DataView(bytes.buffer);
  const max = size / step;
  const stride = max + 1;
  fitPalaceGrade(heights,left,top,step,stride);
  return (x, z) => {
    const u = clamp((x - left) / step, max), v = clamp((z - top) / step, max);
    const i = Math.min(Math.floor(u), max - 1), j = Math.min(Math.floor(v), max - 1);
    const start = (i + j * stride) * 2;
    const s = u - i, t = v - j;
    const a = heights.getInt16(start, true), b = heights.getInt16(start + 2, true);
    const c = heights.getInt16(start + stride * 2, true), d = heights.getInt16(start + stride * 2 + 2, true);
    // Match the terrain mesh's triangle interpolation.
    return .1 * (s + t <= 1 ? a + (b - a) * s + (c - a) * t : d + (c - d) * (1 - s) + (b - d) * (1 - t));
  };
}

export function cityHeight(center, tile, [west, east, north, south], x, z) {
  const altitude = center(x, z);
  if (!tile) return altitude;
  const distance = Math.hypot(Math.max(west - x, 0, x - east), Math.max(north - z, 0, z - south));
  const fraction = clamp(distance / 165, 1);
  return lerp(altitude, tile(x, z), fraction * fraction * (3 - 2 * fraction));
}

// Heading and the previously occupied deck disambiguate crossings with stacked roads.
export function vehicleBridge(roads, x, z, heading, priorY, groundY, deck) {
  const dx = Math.sin(heading), dz = Math.cos(heading);
  let match, best = Infinity;
  for (const road of roads) {
    if (road.startY === undefined || road.foot || (road.mode !== undefined && road.mode !== 0)) continue;
    const offsetX = x - road.a[0], offsetZ = z - road.a[1];
    const along = Math.max(0, Math.min(road.length, offsetX * road.dx + offsetZ * road.dz));
    const gap = Math.hypot(offsetX - along * road.dx, offsetZ - along * road.dz);
    if (gap > road.width / 2 + .22 || gap >= best) continue;
    if (road.branko) {
      if (road.branko === 'walk' || road.branko === 'stairs') continue;
      const y = brankoSurface(road, x, z, along / road.length, groundY);
      // A room snapshot's height also identifies the layer for transit and older car poses.
      const priorLayer = deck ?? (Number.isFinite(priorY) ? Math.abs(priorY - y) <= Math.abs(priorY - groundY) : undefined);
      if (!brankoDeckState({road, y}, groundY, heading, priorLayer)) continue;
      best = gap;
      match = {road, y};
      continue;
    }
    const y = road.startY + (road.endY - road.startY) * along / road.length;
    const onDeck = Number.isFinite(priorY) && Math.abs(y - priorY) <= 1.2 && Math.abs(y - groundY) > 1.2;
    if (!onDeck && (Math.abs(dx * road.dx + dz * road.dz) < .78 ||
      (Number.isFinite(priorY) && Math.abs(y - priorY) > 1.2))) continue;
    best = gap;
    match = { road, y };
  }
  return match;
}
