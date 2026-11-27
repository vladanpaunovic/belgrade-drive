import * as THREE from 'three';
import { boxRelief } from './frontages.js';
import { aroundOpening } from './facade-openings.js';

const glass = new THREE.Color('#4f5556');
const lobbyGlass = new THREE.Color('#313838');
const framing = new THREE.Color('#2f3030');
const gold = ['#946f36', '#b18a4b', '#9f783e', '#b99557'].map(color => new THREE.Color(color));
const windowTrim = new THREE.Color('#6a563d');

// The former Jugodrvo building has a dark curtain wall on Vasina and a gold
// diamond-panel end facing the National Theatre. See the Promat project photos.
const curtainWalls = new Set(['154.5,37.6,164.7,47.5', '164.7,47.5,175.7,58.3']);
const goldWalls = new Set(['175.7,58.3,181,63.5', '181,63.5,187.3,57.1', '187.3,57.1,191.7,61.4', '191.7,61.4,198,54.9']);

export function addCourtyardFacade({ relief, glazing, facades }, { a, b, plane, length, height, opening }) {
  const key = (a[0] < b[0] ? [a, b] : [b, a]).join(',');
  const curtain = curtainWalls.has(key);
  if (!curtain && !goldWalls.has(key)) return false;

  const face = (layer, x0, x1, y0, y1, depth, color) =>
    aroundOpening(x0, x1, y0, y1, opening, (l, r, low, high) =>
      layer.quad(plane(l, low, depth), plane(r, low, depth), plane(r, high, depth), plane(l, high, depth), color));
  const frame = (x0, x1, y0, y1, depth = 0.20, color = framing) =>
    aroundOpening(x0, x1, y0, y1, opening, (l, r, low, high) =>
      boxRelief(relief, plane, l, r, low, high, .045, depth, color));
  const canopy = 3.9;
  const groundBays = Math.max(2, Math.round(length / 2.3));
  face(glazing, 0, length, 0.02, canopy, 0.036, lobbyGlass);
  frame(0, length, 0.02, 0.26);
  frame(0, length, canopy - 0.22, canopy + 0.18, 0.32);
  for (let bay = 0; bay <= groundBays; bay++) {
    const x = bay * length / groundBays;
    frame(Math.max(0, x - 0.055), Math.min(length, x + 0.055), 0.22, canopy);
  }
  const floor = (height - canopy) / 7;
  if (curtain) {
    face(glazing, 0, length, canopy, height, 0.082, glass);
    for (let row = 1; row <= 7; row++) {
      const y = canopy + row * floor;
      frame(0, length, y - 0.19, y, 0.18);
    }
    for (let bay = 0; bay <= 8; bay++) {
      const x = bay * length / 8;
      frame(Math.max(0, x - 0.047), Math.min(length, x + 0.047), canopy, height - 0.05, 0.21);
    }
    for (const y of [canopy + floor * 1.6, canopy + floor * 4.8]) {
      const upper = y + floor * 1.65;
      relief.quad(plane(0, y - 0.12, 0.235), plane(length, upper - 0.12, 0.235),
        plane(length, upper + 0.12, 0.235), plane(0, y + 0.12, 0.235), framing);
    }
  } else {
    const columns = Math.ceil(length / 1.45);
    const tileHeight = (height - canopy) / 14;
    for (let row = 0; row < 14; row++) {
      const y = canopy + row * tileHeight;
      for (let column = 0; column < columns; column++) {
        const left = column * length / columns;
        const right = (column + 1) * length / columns;
        const a = plane(left, y, 0.078);
        const b = plane(right, y, 0.078);
        const c = plane(right, y + tileHeight, 0.078);
        const d = plane(left, y + tileHeight, 0.078);
        facades.tri(a, b, c, gold[(row + column) % gold.length]);
        facades.tri(a, c, d, gold[(row + column + 1) % gold.length]);
      }
    }
    for (let row = 0; row < 7; row++) {
      const y = canopy + (row + 0.25) * floor;
      for (const fraction of length > 8 ? [0.30, 0.70] : [0.57]) {
        const x = fraction * length;
        frame(x - 0.48, x + 0.48, y, y + 1.35, 0.18, windowTrim);
        face(glazing, x - 0.35, x + 0.35, y + 0.12, y + 1.25, 0.188, lobbyGlass);
        frame(x - 0.48, x + 0.48, y - 0.04, y + 0.1, 0.24, windowTrim);
      }
    }
  }
  return true;
}
