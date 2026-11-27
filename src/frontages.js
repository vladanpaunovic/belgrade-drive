import * as THREE from 'three';
import { aroundOpening, panelOpenings } from './facade-openings.js';
import photoData from './photo-frontages.json' with { type: 'json' };

export const photoHeights = new Map([
  [38572597, 16.4],
  [393274190, 10.8],
  ...Object.entries(photoData.heights).map(([id, height]) => [Number(id), height]),
]);
export const photoRoofs = new Map(Object.entries(photoData.roofs ?? {}).map(([id, shape]) => [Number(id), shape]));

// Each entry identifies a street-facing edge of its OpenStreetMap building outline.
const frontages = new Map([
  [119738810, { 0: { tile: 0, stone: '#9d9380', band: 0.60, balconies: [[0.5, 0.65, 0.82], [0.29, 0.81, 0.23]] } }],
  [119738805, {
    0: { tile: 1, start: 0.44, end: 1, stone: '#887f6d', band: 0.44 },
    1: { tile: 1, start: 0, end: 0.44, stone: '#887f6d', band: 0.44 },
  }],
  [393270283, { 0: { tile: 2, stone: '#9ba09e', base: 1.55, band: 0.21 } }],
  [393274193, { 0: { tile: 3, stone: '#ada599', balconies: [[0.53, 0.33, 0.25], [0.54, 0.48, 0.28], [0.54, 0.65, 0.28], [0.55, 0.83, 0.71]] } }],
  [393274190, { 0: { tile: 4, stone: '#aba398', band: 0.44 } }],
  [38575521, { 0: { tile: 5, stone: '#9e9382', band: 0.21, balconies: [[0.49, 0.64, 0.14]] } }],
  [38572597, {
    0: { tile: 7, stone: '#a69c87', band: 0.48 },
    5: { tile: 6, start: 0.51, end: 1, stone: '#a69c87', band: 0.48, base: 0.55 },
    6: { tile: 6, start: 0, end: 0.51, stone: '#a69c87', band: 0.48, base: 0.55 },
  }],
  [393274443, { 1: { tile: 8, stone: '#a4a6a5', base: 1.25 } }],
]);

export const photoSheets = photoData.sheets;
const sheetLayout = new Map([
  ['photographed', { columns: 3, inset: 8 / 768 }],
  ...photoSheets.map(sheet => [sheet.key, sheet]),
]);

function assignedFrontage(id, edge, a, b) {
  // Match surveyed walls even when the outline starts at a different node after a map refresh.
  const forward = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]);
  const key = (forward ? [a, b] : [b, a]).join(',');
  return photoData.buildings[id]?.[key] ?? frontages.get(id)?.[edge];
}

export function hasPhotographedFrontage(id, edge, a, b) {
  return Boolean(assignedFrontage(id, edge, a, b));
}

export function photographicSurface(material) {
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float facadeLuma = dot(diffuseColor.rgb, vec3(.2126,.7152,.0722));
        float masonry = smoothstep(.035, .31, facadeLuma);
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(.61, roughnessFactor, masonry);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Convert small texture gradients into shallow relief in view space.
        vec3 across = dFdx(-vViewPosition), up = dFdy(-vViewPosition);
        vec3 a = cross(up, normal), b = cross(normal, across);
        float area = dot(across, a);
        vec3 grain = sign(area) * (dFdx(facadeLuma) * a + dFdy(facadeLuma) * b);
        grain *= (masonry * .018) / max(.00000001, abs(area));
        normal = normalize(normal - grain / max(1., length(grain) * 5.));
      `);
  };
  return material;
}

export function streetGlazing(material) {
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      gl_FragColor.a = .37;
    `);
  };
  return material;
}

export function frontageFoundation({ id, points }, elevation) {
  const surveyed = photoData.buildings[id];
  if (!surveyed) return undefined;
  let span = 0;
  let grade = 0;
  for (let edge = 0; edge < points.length; edge++) {
    const a = points[edge];
    const b = points[(edge + 1) % points.length];
    if (!assignedFrontage(id, edge, a, b)?.levelBase) continue;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    grade += length * elevation((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    span += length;
  }
  return span > 0 ? grade / span : undefined;
}

export function boxRelief(layer, plane, left, right, bottom, top, back, front, color) {
  const surface = (a, b, c, d) => layer.quad(a, b, c, d, color);
  const a = plane(left, bottom, back);
  const b = plane(right, bottom, back);
  const c = plane(right, top, back);
  const d = plane(left, top, back);
  const e = plane(left, bottom, front);
  const f = plane(right, bottom, front);
  const g = plane(right, top, front);
  const h = plane(left, top, front);
  surface(e, f, g, h);
  surface(a, e, h, d);
  surface(f, b, c, g);
  surface(h, g, c, d);
  surface(a, b, f, e);
}

const iron = new THREE.Color('#50483c');

export function addBalcony(relief, plane, left, right, y, front, stone) {
  const rail = front - 0.085;
  boxRelief(relief, plane, left, right, y - 0.16, y, 0.07, front, stone);
  boxRelief(relief, plane, left, right, y + 0.65, y + 0.69, rail, rail + 0.047, iron);
  boxRelief(relief, plane, left, right, y + 0.08, y + 0.115, rail, rail + 0.04, iron);
  for (const edge of [left, right - 0.036]) {
    boxRelief(relief, plane, edge, edge + 0.036, y + 0.65, y + 0.69, 0.18, rail, iron);
  }
  for (let post = left + 0.08; post < right; post += 0.23) {
    boxRelief(relief, plane, post, post + 0.025, y + 0.08, y + 0.66, rail, rail + 0.028, iron);
  }
}

export function addPhotographedFrontage(panels, relief, { id, edge, a, b, height, buildingHeight, length, plane, orientation }) {
  const spec = assignedFrontage(id, edge, a, b);
  if (!spec) return false;
  const { sheet = 'photographed', tile, start = 0, end = 1, base = 0.24, top = 1, band, levelBase, depth = 0.18, balconies = [] } = spec;
  // A single photograph spanning several edges needs one floor level, even on a sloped street.
  const photoBase = levelBase ? base + height - buildingHeight : base;
  const { columns, inset } = sheetLayout.get(sheet);
  const u = point => (tile % columns + inset + point * (1 - 2 * inset)) / columns;
  const v = point => 1 - (Math.floor(tile / columns) + inset + point * (1 - 2 * inset)) / columns;
  const uv = [[u(start), v(1)], [u(end), v(1)], [u(end), v(0)], [u(start), v(0)]];
  const reverse = orientation < 0;
  const openings = panelOpenings(sheet, tile, start, end, 0, 1, reverse);
  const photoTop = height * top - 0.10;
  const lift = openings.length ? depth + 0.032 : 0.106;
  if (openings.length) panels[sheet].addRecessed(plane, 0, length, photoBase, photoTop, uv, reverse, openings, depth);
  else panels[sheet].add(plane, 0, length, photoBase, photoTop, uv, reverse, lift);
  const stone = new THREE.Color(spec.stone);
  boxRelief(relief, plane, 0, length, Math.min(-0.12, photoBase - 0.1), photoBase + 0.01, 0.015,
    lift + 0.025, stone.clone().multiplyScalar(0.74));
  if (top === 1) {
    boxRelief(relief, plane, 0, length, height - 0.15, height + 0.06, 0.015, lift + 0.16, stone);
    boxRelief(relief, plane, 0, length, height - 0.32, height - 0.15, lift - 0.015, lift + 0.07, stone.clone().multiplyScalar(0.83));
  }
  if (band) {
    const y = photoBase + (height - photoBase) * band;
    boxRelief(relief, plane, 0, length, y, y + 0.11, 0.07, Math.max(0.28, lift + 0.06), stone);
  }
  for (const [center, level, span] of balconies) {
    const x = (orientation < 0 ? 1 - center : center) * length;
    const half = span * length / 2;
    const y = photoBase + (height - photoBase) * level;
    const left = Math.max(0.15, x - half);
    const right = Math.min(length - 0.15, x + half);
    if (right - left >= 0.45) addBalcony(relief, plane, left, right, y, 0.76, stone);
  }
  return top === 1;
}

export function addWallRelief(relief, { plane, length, height, stone, base, heritage, id, streetFacing, opening }) {
  if (length < 4.8) return;
  const cap = heritage ? 0.39 : 0.24;
  boxRelief(relief, plane, 0, length, height - 0.23, height + 0.06, 0.022, cap, stone);
  if (streetFacing) {
    boxRelief(relief, plane, 0, length, height - 0.37, height - 0.23, 0.02, cap - 0.035, stone.clone().multiplyScalar(0.81));
  }
  if (length < 6.2) return;
  const plinth = Math.min(0.73, height * 0.08);
  aroundOpening(0, length, -.07, plinth, opening, (l, r, low, high) =>
    boxRelief(relief, plane, l, r, low, high, .025, streetFacing ? .256 : .133, base));
  if (heritage && !streetFacing) {
    for (const fraction of height > 15 ? [0.22, 0.47, 0.75] : [0.31, 0.66]) {
      const y = height * fraction;
      boxRelief(relief, plane, 0, length, y - 0.09, y + 0.035, 0.048, 0.18, stone);
    }
  }
  if (length > 9 && id % 3 !== 0) {
    const x = id % 2 ? 0.29 : length - 0.44;
    const face = streetFacing ? (heritage ? 0.212 : 0.152) : 0.058;
    boxRelief(relief, plane, x, x + 0.077, plinth, height - 0.19, face, face + 0.11,
      new THREE.Color(heritage ? '#665a4f' : '#737774'));
  }
}
