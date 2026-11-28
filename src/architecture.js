import * as THREE from 'three';
import { aroundOpening, intersectsOpening, panelOpenings } from './facade-openings.js';
import { addBalcony } from './frontages.js';

const { lerp } = THREE.MathUtils;

export function panelLayer() {
  const positions = [];
  const coordinates = [];
  const colors = [];
  function quad(vertices, map, shade = 1) {
    for (const index of [0, 1, 2, 0, 2, 3]) {
      positions.push(...vertices[index]);
      coordinates.push(...map[index]);
      if (shade.isColor) colors.push(shade.r,shade.g,shade.b);
      else colors.push(shade, shade, shade);
    }
  }
  return {
    add(plane, left, right, bottom, top, uv, reverse = false, lift = 0.11, shade = 1) {
      const vertices = [
        plane(left, bottom, lift), plane(right, bottom, lift),
        plane(right, top, lift), plane(left, top, lift),
      ];
      const map = reverse ? [uv[1], uv[0], uv[3], uv[2]] : uv;
      quad(vertices, map, shade);
    },
    addRecessed(plane, left, right, bottom, top, uv, reverse, openings, depth) {
      const lift = depth + 0.032;
      const point = (x, y, offset = lift) => plane(lerp(left, right, x), lerp(bottom, top, y), offset);
      const sample = (x, y) => [lerp(uv[0][0], uv[1][0], reverse ? 1 - x : x), lerp(uv[0][1], uv[3][1], y)];
      function face(x0, x1, y0, y1, offset, shade) {
        if (x1 - x0 < 0.0001) return;
        const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
        quad(corners.map(([x, y]) => point(x, y, offset)), corners.map(([x, y]) => sample(x, y)), shade);
      }
      const boundaries = Array.from(new Set([0, 1, ...openings.flatMap(({ bottom, top }) => [bottom, top])])).sort((a, b) => a - b);
      for (let row = 1; row < boundaries.length; row++) {
        const [y0, y1] = [boundaries[row - 1], boundaries[row]];
        let cursor = 0;
        for (const opening of openings) {
          if (opening.bottom >= y1 || opening.top <= y0) continue;
          face(cursor, opening.left, y0, y1, lift, 1);
          cursor = Math.max(cursor, opening.right);
        }
        face(cursor, 1, y0, y1, lift, 1);
      }
      for (const { left: x0, right: x1, bottom: y0, top: y1 } of openings) {
        face(x0, x1, y0, y1, 0.032, 0.85);
        const edges = [
          [[x0, y0], [x1, y0], 0.89, 0, -0.007],
          [[x1, y0], [x1, y1], 0.72, 0.007, 0],
          [[x1, y1], [x0, y1], 0.55, 0, 0.007],
          [[x0, y1], [x0, y0], 0.72, -0.007, 0],
        ];
        for (const [a, b, shade, dx, dy] of edges) {
          const aUV = sample(THREE.MathUtils.clamp(a[0] + dx, 0, 1), THREE.MathUtils.clamp(a[1] + dy, 0, 1));
          const bUV = sample(THREE.MathUtils.clamp(b[0] + dx, 0, 1), THREE.MathUtils.clamp(b[1] + dy, 0, 1));
          quad([point(...a), point(...b), point(...b, 0.032), point(...a, 0.032)], [aUV, bUV, bUV, aUV], shade);
        }
      }
    },
    render(scene, material) {
      if (!positions.length) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(coordinates, 2));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      scene.add(mesh);
    },
  };
}

// Measured railing and slab spans on the generated facade tiles.
const heritageBalconies = {
  0: [[0.38, 0.61, 0.66], [0.41, 0.63, 0.37]],
  2: [[0.29, 0.70, 0.435]],
  4: [[0.40, 0.61, 0.617]],
};
const modernBalconies = {
  0: [[0.30, 0.70, 0.225], [0.30, 0.70, 0.467], [0.30, 0.70, 0.704]],
  2: [[0.073, 0.24, 0.186], [0.073, 0.24, 0.427], [0.073, 0.24, 0.665],
    [0.77, 0.95, 0.169], [0.77, 0.95, 0.401], [0.77, 0.95, 0.659]],
};

export function addFacade(layer, { plane, height, length, id, edge, orientation, heritage, streetFacing, relief, stone, opening }) {
  const bays = Math.min(5, Math.max(1, Math.round(length / 17)));
  const tile = (id * 11 + Math.floor(id / 7) + edge * 13) % 6;
  const x = tile % 3 / 3;
  const split = heritage ? 0.5 : 0.485;
  const margin = 0.002;
  const crop = length < 5.5 ? 0.065 : 0;
  const left = x + margin + crop;
  const right = x + 1 / 3 - margin - crop;
  const lower = (tile < 3 ? split : 0) + margin;
  const upper = (tile < 3 ? 1 : split) - margin;
  const floors = Math.max(0, Math.round((height - (heritage ? 13.5 : 16)) / 3.65));
  const factor = height / ((heritage ? 3 : 4) + floors);
  const repeatLower = lerp(lower, upper, 0.35);
  const repeatUpper = lerp(lower, upper, heritage ? 0.64 : 0.58);
  const reverse = orientation < 0;
  const tileTop = tile < 3 ? 1 : split;
  const tileBottom = tile < 3 ? split : 0;
  const tileHeight = tileTop - tileBottom;
  const balconies = streetFacing && (heritage ? heritageBalconies : modernBalconies)[tile];

  for (let bay = 0; bay < bays; bay++) {
    const min = bay * length / bays;
    const max = (bay + 1) * length / bays;
    const panel = (bottom, top, v0, v1) => {
      const uv = [[left, v0], [right, v0], [right, v1], [left, v1]];
      const openings = streetFacing
        ? panelOpenings(heritage ? 'heritage' : 'modern', tile, (left - x) * 3, (right - x) * 3,
          (tileTop - v1) / tileHeight, (tileTop - v0) / tileHeight, reverse)
        : [];
      if (intersectsOpening(min, max, bottom, top, opening)) {
        const u = x => lerp(reverse ? right : left, reverse ? left : right, (x - min) / (max - min));
        const v = y => lerp(v0, v1, (y - bottom) / (top - bottom));
        aroundOpening(min, max, bottom, top, opening, (l, r, low, high) => {
          layer.add(plane, l, r, low, high, [[u(l), v(low)], [u(r), v(low)], [u(r), v(high)], [u(l), v(high)]],
            false, streetFacing ? (heritage ? .212 : .152) : .058);
        });
      } else if (openings.length) layer.addRecessed(plane, min, max, bottom, top, uv, reverse, openings, heritage ? 0.18 : 0.12);
      else layer.add(plane, min, max, bottom, top, uv, reverse, streetFacing ? (heritage ? 0.212 : 0.152) : 0.058);
      if (!balconies) return;
      for (const [from, to, floor] of balconies) {
        const v = tileTop - floor * tileHeight;
        if (v < v0 + 0.006 || v > v1 - 0.006) continue;
        const y = lerp(bottom, top, (v - v0) / (v1 - v0));
        if (y < 3.5) continue;
        const edge0 = (x + from / 3 - left) / (right - left);
        const edge1 = (x + to / 3 - left) / (right - left);
        const a = lerp(min, max, Math.max(0.015, reverse ? 1 - edge1 : edge0));
        const b = lerp(min, max, Math.min(0.985, reverse ? 1 - edge0 : edge1));
        if (b - a >= 0.95) addBalcony(relief, plane, a, b, y, heritage ? 0.69 : 0.92, stone);
      }
    };
    if (!floors) {
      panel(0, height, lower, upper);
      continue;
    }
    panel(0, factor, lower, repeatLower);
    for (let floor = 0; floor < floors; floor++) {
      panel(factor * (floor + 1), factor * (floor + 2), repeatLower, repeatUpper);
    }
    panel(factor * (floors + 1), height, repeatLower, upper);
  }
}

export function photoPanel(layer, { plane, left, right, bottom, top, corners, imageWidth, imageHeight, reverse }) {
  const [bl, br, tr, tl] = corners.map(([u, v]) => [u / imageWidth, 1 - v / imageHeight]);
  const uv = (u, v) => [0, 1].map(axis => lerp(lerp(bl[axis], br[axis], u), lerp(tl[axis], tr[axis], u), v));
  const tiles = 7;
  const sample = (u, v) => uv(reverse ? 1 - u : u, v);
  for (let row = 0; row < tiles; row++) {
    const v = row / tiles;
    const q = (row + 1) / tiles;
    for (let col = 0; col < tiles; col++) {
      const u = col / tiles;
      const p = (col + 1) / tiles;
      layer.add(plane, lerp(left, right, u), lerp(left, right, p), lerp(bottom, top, v), lerp(bottom, top, q),
        [sample(u, v), sample(p, v), sample(p, q), sample(u, q)], false, 0.115);
    }
  }
}

export function outlineProjection(start, end, ground, offset) {
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const dx = (end[0] - start[0]) / length;
  const dz = (end[1] - start[1]) / length;
  return {
    length, dx, dz,
    plane: (along, y, lift = 0) => [
      start[0] + dx * along - dz * (offset + lift),
      ground + y,
      start[1] + dz * along + dx * (offset + lift),
    ],
  };
}

export function hippedRoof(layer, ring, faces, y, depth, color, spacing = 5) {
  const info = ring.map(([x, z], i) => {
    const [xx, zz] = ring[(i + 1) % ring.length];
    const dx = xx - x;
    const dz = zz - z;
    return { x, z, dx, dz, size: dx * dx + dz * dz };
  }).filter(edge => edge.size > 0.001);
  if (!info.length) return;
  const height = ([x, z]) => {
    let nearest = Infinity;
    for (const edge of info) {
      const dx = x - edge.x;
      const dz = z - edge.z;
      const t = Math.min(1, Math.max(0, (dx * edge.dx + dz * edge.dz) / edge.size));
      nearest = Math.min(nearest, (dx - t * edge.dx) ** 2 + (dz - t * edge.dz) ** 2);
    }
    return Math.min(depth, Math.sqrt(nearest) * 0.66);
  };
  const point = vertex => [vertex[0], y + height(vertex), vertex[1]];
  const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  function surface(a, b, c) {
    const ab = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
    const bc = (b[0] - c[0]) ** 2 + (b[1] - c[1]) ** 2;
    const ca = (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2;
    const longest = Math.max(ab, bc, ca);
    if (longest > spacing * spacing) {
      if (longest === bc) [a, b, c] = [b, c, a];
      if (longest === ca) [a, b, c] = [c, a, b];
      const middle = midpoint(a, b);
      surface(a, middle, c);
      surface(middle, b, c);
    } else {
      layer.tri(point(a), point(b), point(c), color);
    }
  }
  for (const [a, b, c] of faces) surface(ring[a], ring[c], ring[b]);
}

function addMuseumLower(plane, length, height, layer) {
  const bays = Math.max(1, Math.round(length / 13));
  for (let bay = 0; bay < bays; bay++) {
    const crop = length < 5 ? 0.075 : 0;
    layer.add(plane, bay * length / bays, (bay + 1) * length / bays, 0.05, height * 0.43,
      [[0.004 + crop, 0.002], [0.329 - crop, 0.002], [0.329 - crop, 0.157], [0.004 + crop, 0.157]], false, 0.115);
  }
}

export function addMuseumSide({ plane, length, height, orientation, panels, trim, vasina, entrance }) {
  if (vasina) {
    const stone = new THREE.Color('#b6a686');
    const face = (left, right, bottom, top, color, lift) =>
      trim.quad(plane(left, bottom, lift), plane(right, bottom, lift),
        plane(right, top, lift), plane(left, top, lift), color);
    const hardscape = Math.max(0.4, height * 0.045);
    const columns = entrance ? 1 : Math.max(1, Math.round(length / 3.7));
    const [left, right] = entrance ? [0.003, 0.663] : [0.669, 0.995];
    const uv = [[left, 0.003], [right, 0.003], [right, 0.997], [left, 0.997]];
    for (let index = 0; index < columns; index++) {
      panels.museumVasina.add(plane, index * length / columns, (index + 1) * length / columns,
        hardscape, height - 0.15, uv, orientation < 0, 0.1);
    }
    face(0, length, -0.3, hardscape + 0.02, stone.clone().multiplyScalar(0.62), 0.1);
    const lines = [hardscape, height * 0.512, height * 0.956];
    for (const y of lines) {
      const lip = y > hardscape ? 0.27 : 0.19;
      face(0, length, y - 0.07, y + 0.06, stone, lip);
      trim.quad(plane(0, y - 0.07, 0.1), plane(length, y - 0.07, 0.1),
        plane(length, y - 0.07, lip), plane(0, y - 0.07, lip), stone);
    }
    return;
  }
  addMuseumLower(plane, length, height, panels.heritage);
  const bays = Math.max(1, Math.round(length / 15));
  for (let bay = 0; bay < bays; bay++) {
    photoPanel(panels.museum, {
      plane, left: bay * length / bays, right: (bay + 1) * length / bays,
      bottom: height * 0.43, top: height - 0.24,
      imageWidth: 800, imageHeight: 450,
      corners: [[116, 282], [308, 282], [308, 178], [116, 178]], reverse: orientation < 0,
    });
  }
}

export function addLandmark(layers, building, heightAt, shell, roofs, trim) {
  const { landmark, height } = building;
  const wall = new THREE.Color(landmark === 'museum' ? '#ba6e50' : '#d7cbad');
  const stone = new THREE.Color('#d2c3a4');
  const copper = new THREE.Color('#4b7566');
  const slate = new THREE.Color('#525954');
  const plan = {
    museum: [[130.3, 117.4], [167.9, 85.3]],
    theatre: [[188.0, 78.0], [208.1, 101.0]],
    rectorate: [[-3.2, -103.0], [-44.2, -144.2]],
  }[landmark];
  const middle = plan[0].map((value, i) => (value + plan[1][i]) / 2);
  const foundation = heightAt(middle[0], middle[1]);
  const { plane, length } = outlineProjection(...plan, foundation, 0.04);
  const face = (layer, left, right, bottom, top, color, lift) =>
    layer.quad(plane(left, bottom, lift), plane(right, bottom, lift),
      plane(right, top, lift), plane(left, top, lift), color);

  if (landmark === 'museum') {
    face(shell, 0, length, -0.2, height, wall, 0.1);
    addMuseumLower(plane, length, height, layers.heritage);
    for (const left of [0, length * 0.645]) {
      photoPanel(layers.museum, {
        plane, left, right: left + length * 0.355, bottom: height * 0.44, top: height - 0.65,
        imageWidth: 800, imageHeight: 450,
        corners: [[84, 302], [314, 301], [314, 170], [85, 170]],
        reverse: left > 0,
      });
    }
    for (const offset of [-3.2, -2.35, 2.35, 3.2]) {
      face(trim, length / 2 + offset - 0.17, length / 2 + offset + 0.17, height * 0.44, height - 0.65, stone, 0.44);
    }
    const door = new THREE.Color('#423d36');
    face(trim, length * 0.43, length * 0.57, 0.15, 4, door, 0.32);
    for (const band of [height * 0.47, height - 0.72, height - 0.23]) {
      face(trim, 0, length, band, band + 0.24, stone, 0.35);
    }
    // Three copper domes above the Republic Square façade.
    for (const t of [0.14, 0.5, 0.86]) {
      const radius = t === 0.5 ? 4.9 : 3.4;
      const point = plane(length * t, height - 0.7, -6.0);
      addDome(trim, point, radius, t === 0.5 ? 5.2 : 3.8, copper);
    }
  } else if (landmark === 'theatre') {
    face(shell, 0, length, -0.3, height, stone, 0.1);
    for (let row = 0.5; row < height * 0.48; row += 0.52) {
      face(trim, 0, length, row, row + 0.38, stone, 0.18);
    }
    photoPanel(layers.theatre, {
      plane, left: 0, right: length, bottom: height * 0.51, top: height - 0.2,
      imageWidth: 800, imageHeight: 600,
      corners: [[31, 291], [668, 267], [648, 162], [48, 175]],
    });
    for (const t of [0.18, 0.36, 0.54, 0.72]) {
      const center = length * t;
      face(trim, center - 1.28, center + 1.28, 0.3, 3.5, new THREE.Color('#403d34'), 0.24);
      face(trim, center - 1.48, center - 1.26, 0.3, 3.8, stone, 0.32);
      face(trim, center + 1.28, center + 1.50, 0.3, 3.8, stone, 0.32);
    }
    const canopy = new THREE.Color('#61726a');
    roofs.quad(plane(2, 4.65, 0.16), plane(length - 2, 4.65, 0.16),
      plane(length - 2, 4.12, 1.58), plane(2, 4.12, 1.58), canopy);
    face(trim, 2, length - 2, 4.0, 4.12, canopy, 1.58);
    const deck = [plane(5, height, -10), plane(length - 5, height, -10),
      plane(length - 5, height, -2.5), plane(5, height, -2.5)];
    const ridge = [plane(7, height + 4.4, -7), plane(length - 7, height + 4.4, -7)];
    roofs.quad(deck[0], deck[1], ridge[1], ridge[0], slate);
    roofs.quad(deck[2], deck[3], ridge[0], ridge[1], slate);
    roofs.tri(deck[0], ridge[0], deck[3], slate);
    roofs.tri(deck[1], deck[2], ridge[1], slate);
  } else {
    face(shell, 0, length, -0.3, height, stone, 0.1);
    photoPanel(layers.rectorate, {
      plane, left: length * 0.33, right: length * 0.69, bottom: 0.45, top: height + 1.0,
      imageWidth: 600, imageHeight: 800,
      corners: [[202, 492], [423, 502], [414, 119], [200, 183]],
    });
    for (const [left, right] of [[0, 0.33], [0.69, 1]]) {
      photoPanel(layers.rectorate, {
        plane, left: left * length, right: right * length, bottom: 0.6, top: height - 0.25,
        imageWidth: 600, imageHeight: 800,
        corners: [[449, 486], [530, 490], [517, 154], [447, 174]],
        reverse: left > 0,
      });
    }
    for (let x = 0.3; x < length - 0.7; x += 1.18) {
      const rise = x >= length * 0.33 && x <= length * 0.69 ? 0.96 : 0;
      face(trim, x, x + 0.56, height + rise - 0.03, height + rise + 0.48, stone, 0.18);
    }
  }
}

function addDome(target, center, radius, height, color) {
  const [x, y, z] = center;
  const sides = 24;
  const profile = [[0, 1], [0.16, 1], [0.47, 0.92], [0.71, 0.7], [0.81, 0.32], [0.96, 0.22], [1, 0]];
  const p = (rad, h, side) => {
    const a = side * Math.PI * 2 / sides;
    return [x + Math.cos(a) * radius * rad, y + h * height, z + Math.sin(a) * radius * rad];
  };
  for (let ring = 1; ring < profile.length; ring++) {
    const [h0, r0] = profile[ring - 1];
    const [h1, r1] = profile[ring];
    for (let side = 0; side < sides; side++) {
      target.quad(p(r0, h0, side), p(r0, h0, side + 1), p(r1, h1, side + 1), p(r1, h1, side), color);
    }
  }
}
