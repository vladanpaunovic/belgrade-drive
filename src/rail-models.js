import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Lengths are over couplers. Each cab has its own roof, windshield and nose profile.
export const railModels = {
  kiss: { label: 'Soko · Stadler KISS 410', cars: [26.6, 24.25, 24.25, 26.6], width: 2.8, height: 4.6,
    paint: '#e7e9e5', skirt: '#153f78', cab: '#163c73', accent: '#ad2131', nose: 2.15, decks: [1.63, 3.51], windows: 8, electric: true },
  tiger: { label: 'Soko · CRRC Tiger 411', cars: [27.1, 25.14, 25.14, 27.1], width: 3.0, height: 4.05,
    paint: '#e6e7e8', skirt: '#183463', cab: '#e1e4e8', accent: '#b62135', nose: 4.3, decks: [2.15], windows: 7, electric: true },
  flirt: { label: 'Stadler FLIRT 413.1', cars: [21.55, 18.8, 18.8, 21.55], width: 2.82, height: 4.12,
    paint: '#e5e8ea', skirt: '#1f3556', cab: '#b91e28', accent: '#a51e2c', nose: 2.7, decks: [2.19], windows: 5, electric: true },
  rvr: { label: 'BG:VOZ · RVR 412/416', cars: [25.54, 25.54, 25.54, 25.54], width: 3.1, height: 4.28,
    paint: '#1d639a', skirt: '#bfc6c5', cab: '#1d639a', accent: '#d8d7be', nose: .42, decks: [2.58], windows: 7, electric: true },
  diesel: { label: 'Metrovagonmash 711', cars: [23.85, 23.85], width: 3.04, height: 4.19,
    paint: '#ab2931', skirt: '#464e56', cab: '#b32a30', accent: '#e0e1df', nose: 1.22, decks: [2.55], windows: 6 },
  bar: { label: 'Lovćen · class 441 and coaches', cars: [15.47, 24.5, 24.5, 24.5, 24.5], width: 3.0, height: 4.18,
    paint: '#2e537e', skirt: '#26323a', cab: '#922a2e', accent: '#d7dadd', nose: .58, decks: [2.54], windows: 9, electric: true, hauled: true },
};

const paintMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .57, metalness: .19 });
const glassMaterial = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .22, metalness: .18, clearcoat: .75, clearcoatRoughness: .19 });
const lampMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
const rubber = '#202629';
const glass = '#26323e';
const badges = new Map();

function badge(text, color) {
  const id = text + color;
  if (badges.has(id)) return badges.get(id);
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 80;
  const context = canvas.getContext('2d');
  context.fillStyle = color;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = 'italic 900 53px system-ui';
  context.fillText(text, 192, 42, 365);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
  badges.set(id, material);
  return material;
}

const cabProfiles = {
  // Width at the front, crown drop, windshield rake, lower nose tuck, corner sweep.
  kiss: [.88, .40, 1.30, .41, .27],
  tiger: [.73, .36, 3.66, .80, .43],
  flirt: [.90, .24, 1.71, .52, .29],
  rvr: [.98, .10, .18, .10, .14],
  diesel: [.94, .18, .69, .26, .21],
  bar: [.98, .10, .23, .10, .19],
};
const hullFloor = .69;
const acrossCab = 16;
const alongCab = 20;

function smoothSurface(positions, indices, uv) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (uv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function breadth(y, roof) {
  const turn = y > roof - .52 ? (y - roof + .52) / .52 : y < 1.03 ? (1.03 - y) / (1.03 - hullFloor) : 0;
  const corner = y > roof - .52 ? .35 : .19;
  return 1 - corner * (1 - Math.sqrt(Math.max(0, 1 - turn * turn)));
}

function perimeter(levels) {
  return [
    ...levels.map(v => [-1, v]),
    ...Array.from({ length: acrossCab }, (_, i) => [-1 + 2 * (i + 1) / acrossCab, 1]),
    ...levels.slice(0, -1).reverse().map(v => [1, v]),
    ...Array.from({ length: acrossCab - 1 }, (_, i) => [1 - 2 * (i + 1) / acrossCab, 0]),
  ];
}

function hullSkin(rows) {
  const count = rows[0].length;
  const triangles = [];
  for (let i = 1; i < rows.length; i++) {
    for (let j = 0; j < count; j++) {
      const a = (i - 1) * count + j;
      const next = (i - 1) * count + (j + 1) % count;
      triangles.push(a, a + count, next, next, a + count, next + count);
    }
  }
  return smoothSurface(rows.flat(2), triangles);
}

function facePatch(point, left, bottom, right, top, corner = .15, lift = .018, levels) {
  const positions = [], triangles = [], uv = [];
  const rows = levels ? levels.length - 1 : Math.max(6, Math.ceil((top - bottom) * alongCab));
  const columns = Math.max(6, Math.ceil((right - left) * acrossCab / 2));
  for (let row = 0; row <= rows; row++) {
    const t = levels ? levels[row] : row / rows;
    const edge = corner ? Math.min(t, 1 - t) / corner : 1;
    const inset = edge < 1 ? corner * (1 - Math.sqrt(1 - (1 - edge) ** 2)) : 0;
    for (let column = 0; column <= columns; column++) {
      const x = column / columns;
      positions.push(...point(THREE.MathUtils.lerp(left, right, inset + x * (1 - inset * 2)),
        THREE.MathUtils.lerp(bottom, top, t), lift));
      uv.push(x, t);
      if (!row || !column) continue;
      const base = row * (columns + 1) + column;
      const before = base - (columns + 1);
      triangles.push(before - 1, before, base - 1, before, base, base - 1);
    }
  }
  return smoothSurface(positions, triangles, uv);
}

function faceBadge(point, text, left, bottom, right, top, color) {
  return new THREE.Mesh(facePatch(point, left, bottom, right, top, .02, .067), badge(text, color));
}

function makeCoach(model, stock, index) {
  const last = index === stock.cars.length - 1;
  const locomotive = stock.hauled && index === 0;
  const cab = index === 0 || (last && !stock.hauled);
  const length = stock.cars[index] - .42;
  const half = length / 2;
  const width = locomotive ? 3.1 : stock.width;
  const halfWidth = width / 2;
  const nose = cab ? stock.nose : .25;
  const roof = stock.height;
  const [cabWidth, drop, rake, chin, round] = cab ? cabProfiles[model] : [.95, .1, 0, 0, .015];
  const frontRoof = roof - drop;
  const roofCorner = .52 / (roof - hullFloor);
  const levels = [0, .04, .10, .20, .35, .50, .65, .8, ...Array.from({ length: 8 },
    (_, i) => 1 - roofCorner * (1 - i / 8)), 1].sort((a, b) => a - b);
  const ring = perimeter(levels);
  const body = (z, scale = 1, height = roof) => ring.map(([u, v]) => {
    const y = THREE.MathUtils.lerp(hullFloor, height, v);
    return [u * halfWidth * scale * breadth(y, height), y, z];
  });
  function frontPoint(u, v, lift = 0) {
    const y = THREE.MathUtils.lerp(hullFloor, frontRoof, v);
    const z = half - rake * v ** 3 - chin * (1 - v) ** 5 - round * Math.abs(u) ** 2 + lift;
    return [u * halfWidth * cabWidth * breadth(y, frontRoof), y, z];
  }
  const transition = body(half - nose);
  const end = ring.map(([u, v]) => frontPoint(u, v));
  const curves = Array.from({ length: 11 }, (_, index) => {
    const t = index / 10;
    const eased = t * t * (3 - 2 * t);
    return transition.map(([x, y, z], i) => [THREE.MathUtils.lerp(x, end[i][0], eased),
      THREE.MathUtils.lerp(y, end[i][1], eased), THREE.MathUtils.lerp(z, end[i][2], t)]);
  });
  const pieces = [[], [], []];
  function add(geometry, color, batch = 0) {
    if (geometry.index) {
      const flat = geometry.toNonIndexed();
      geometry.dispose();
      geometry = flat;
    }
    geometry.deleteAttribute('uv');
    const shaded = new THREE.Color(color);
    const values = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < values.length; i += 3) shaded.toArray(values, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
    pieces[batch].push(geometry);
  }
  function box(w, h, l, x, y, z, color, batch = 0) {
    add(new THREE.BoxGeometry(w, h, l).translate(x, y, z), color, batch);
  }
  const rear = body(-half, .95, roof - .14);
  add(hullSkin([rear, body(-half + .32), transition]), stock.paint);
  add(hullSkin(curves), cab ? stock.cab : stock.paint);
  add(facePatch(frontPoint, -1, 0, 1, 1, 0, 0, levels), cab ? stock.cab : stock.paint);
  const back = [0, (roof + hullFloor) / 2, -half, ...rear.flat()];
  const cap = rear.flatMap((_, i) => [0, i + 1, (i + 1) % rear.length + 1]);
  add(smoothSurface(back, cap), stock.paint);

  function sidePanel(side, depth, y, z, width, height, radius, color, batch = 0) {
    const w = width / 2, h = height / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-w + radius, -h);
    shape.lineTo(w - radius, -h);
    shape.quadraticCurveTo(w, -h, w, -h + radius);
    shape.lineTo(w, h - radius);
    shape.quadraticCurveTo(w, h, w - radius, h);
    shape.lineTo(-w + radius, h);
    shape.quadraticCurveTo(-w, h, -w, h - radius);
    shape.lineTo(-w, -h + radius);
    shape.quadraticCurveTo(-w, -h, -w + radius, -h);
    add(new THREE.ShapeGeometry(shape, 4).rotateY(side * Math.PI / 2)
      .translate(side * (halfWidth + depth), y, z), color, batch);
  }

  const sideLength = length - .4 - nose;
  const mid = (.4 - nose) / 2;
  for (const side of [-1, 1]) {
    const x = side * halfWidth;
    box(.025, .48, sideLength, x, 1.27, mid, stock.skirt);
    const bandY = model === 'rvr' ? 1.81 : model === 'bar' ? 2.56 : model === 'kiss' ? 2.78 : 1.67;
    box(.026, model === 'rvr' ? .085 : .19, sideLength, x, bandY, mid, stock.accent);
    if (model === 'kiss') {
      box(.027, 1.03, sideLength, x, 3.50, mid, stock.accent);
      box(.028, .20, sideLength, x, 2.99, mid, stock.skirt);
    } else if (model === 'tiger' || locomotive) {
      box(.027, .42, sideLength, x, roof - .71, mid, locomotive ? stock.cab : stock.accent);
    }
    const doors = locomotive ? [] : [-half + 2.55, half - nose - 1.36];
    for (const z of doors) {
      const doorBase = model === 'rvr' ? 1.43 : 1.02;
      box(.046, 1.94, 1.28, x, doorBase + .97, z, rubber);
      box(.055, 1.84, 1.16, x, doorBase + .97, z, model === 'kiss' ? stock.accent : stock.paint);
      sidePanel(side, .037, doorBase + 1.24, z, .77, .72, .10, glass, 1);
      box(.072, 1.82, .025, x, doorBase + .97, z, '#5d6165');
      box(.09, .075, 1.27, x, doorBase, z, '#afb4b6');
    }
    const count = locomotive ? 0 : stock.windows;
    for (const [deck, y] of stock.decks.entries()) {
      const first = -half + (deck === 1 ? 1.4 : 4.0);
      const end = half - nose - (deck === 1 ? .55 : 3);
      for (let i = 0; i < count; i++) {
        const spacing = (end - first) / count;
        const z = first + (i + .5) * spacing;
        const w = Math.min(spacing - .39, model === 'rvr' ? 1.59 : 2.15);
        sidePanel(side, .018, y, z, w + .075, deck > 0 ? .79 : .92, .12, rubber);
        sidePanel(side, .025, y, z, w, deck > 0 ? .70 : .83, .086, glass, 1);
        if (model === 'rvr') box(.057, .033, w, x, y + .15, z, '#aab8be');
      }
    }
    if (cab) sidePanel(side, .013, roof - 1.08, half - nose - .46, .88, .64, .11, glass, 1);
    if (locomotive) {
      for (let i = 0; i < 5; i++) {
        const z = -3.17 + i * 1.54;
        box(.037, 1.33, 1.24, x, 2.56, z, '#344c5b');
        for (let slat = 0; slat < 8; slat++) box(.046, .036, 1.12, x, 1.99 + slat * .15, z, '#77909b');
      }
    }
  }

  const frontMarks = [];
  if (cab) {
    const panel = (left, bottom, right, top, corner, color, batch = 0, lift = .021) =>
      add(facePatch(frontPoint, left, bottom, right, top, corner, lift), color, batch);
    const line = (u1, v1, u2, v2, radius, color, lift) => {
      const points = Array.from({ length: 5 }, (_, i) => new THREE.Vector3(...frontPoint(
        THREE.MathUtils.lerp(u1, u2, i / 4), THREE.MathUtils.lerp(v1, v2, i / 4), lift)));
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 6, radius, 5, false), color);
    };
    const oldCab = model === 'rvr' || locomotive;
    if (oldCab) {
      const trim = model === 'rvr' ? '#c6cfc3' : '#303336';
      for (const side of [-1, 1]) {
        const center = side * .411;
        panel(center - .369, .552, center + .369, .842, .09, trim);
        panel(center - .339, .568, center + .339, .826, .1, '#17232c', 1, .044);
        line(center - .209, .813, center - .06, .67, .011, '#202529', .073);
      }
      if (model === 'rvr') {
        for (const side of [-1, 1]) {
          line(0, .301, side * .39, .44, .028, '#e0d7b7', .04);
          line(side * .39, .44, side * .89, .44, .028, '#e0d7b7', .04);
        }
        panel(-.91, .104, .91, .225, .09, stock.skirt);
      } else {
        panel(-.84, .411, .84, .432, .10, '#d0cebe');
      }
    } else {
      const low = model === 'tiger' ? .565 : model === 'diesel' ? .508 : .48;
      const top = model === 'kiss' ? .997 : model === 'tiger' ? .956 : .930;
      const surround = model === 'tiger' ? .76 : .90;
      panel(-surround, low - .029, surround, top, .19, '#171f28');
      const glassTop = top - (model === 'kiss' ? .18 : .038);
      panel(-surround + .06, low, surround - .06, glassTop, .18, '#243743', 1, .045);
      for (const side of [-1, 1]) {
        line(side * .42, low + .031, side * .17, low + (glassTop - low) * .52, .012, '#1a2027', .075);
      }
      if (model === 'kiss') panel(-.080, .903, .080, .941, .26, '#fff1ca', 2, .060);
      if (model === 'flirt') panel(-.89, .235, .89, low - .005, .15, '#164587');
      if (model === 'kiss') panel(-.72, .218, .72, low - .012, .17, stock.accent);
      if (model === 'diesel') panel(-.84, .214, .84, .255, .14, stock.accent);
      if (model === 'tiger') {
        panel(-.89, .251, -.53, .433, .19, stock.accent);
        panel(.53, .251, .89, .433, .19, stock.accent);
        panel(-.74, .172, .74, .201, .18, stock.skirt);
      }
    }

    for (const side of [-1, 1]) {
      const center = side * (oldCab ? .653 : .677);
      const height = oldCab ? .225 : model === 'tiger' ? .326 : model === 'flirt' ? .315 : .262;
      const lamp = last ? '#e72b26' : '#fff1ca';
      if (oldCab) {
        const [x, y, z] = frontPoint(center, height, .035);
        add(new THREE.CylinderGeometry(.158, .141, .10, 22).rotateX(Math.PI / 2).translate(x, y, z), '#b4b9b5');
        add(new THREE.CylinderGeometry(.114, .114, .041, 22).rotateX(Math.PI / 2).translate(x, y, z + .055), lamp, 2);
      } else {
        panel(center - .202, height - .06, center + .202, height + .049, .24, '#141b20', 0, .04);
        panel(center - .133, height - .018, center + .133, height + .004, .24, lamp, 2, .055);
        if (model === 'flirt') panel(center - .10, height + .018, center + .05, height + .030, .22, '#d3dbdc', 2, .055);
      }
    }
    if (model === 'rvr') panel(-.068, .892, .068, .958, .28, '#fff0cb', 2, .05);

    const [couplerX, couplerY, couplerZ] = frontPoint(0, .064);
    box(.69, .32, .34, couplerX, couplerY, couplerZ - .04, rubber);
    box(.37, .20, .28, couplerX, couplerY - .06, couplerZ + .18, '#555955');
    if (oldCab) {
      for (const x of [-1.01, 1.01]) {
        add(new THREE.CylinderGeometry(.12, .12, .28, 14).rotateX(Math.PI / 2)
          .translate(x, .83, couplerZ), '#363c3e');
        box(.26, .22, .09, x, .83, couplerZ + .15, '#555c5e');
      }
    }
    if (typeof document !== 'undefined') {
      if (oldCab) frontMarks.push(faceBadge(frontPoint, model === 'rvr' ? '412' : '441', -.28, .302, .28, .414, '#edece3'));
      else frontMarks.push(faceBadge(frontPoint, model === 'kiss' || model === 'tiger' ? 'СОКО' : 'СРБИЈА ВОЗ',
        -.46, model === 'tiger' ? .423 : .343, .46, model === 'tiger' ? .530 : .466, model === 'tiger' ? '#223c67' : '#f0eee7'));
    }
  } else box(1.23, 2.2, .09, 0, 2.08, half, rubber);
  box(1.23, 2.2, .08, 0, 2.08, -half, rubber);
  box(.48, .23, length + .35, 0, .63, 0, '#303332');

  const wheelRadius = locomotive ? .625 : model === 'rvr' ? .48 : .43;
  const bogies = model === 'flirt' ? [
    ...(cab ? [half - 3.35] : []),
    ...(last ? [] : [-half - .21]),
  ] : locomotive ? [-3.85, 3.85] : [-half + 3, half - 3.35];
  const axleGap = locomotive ? 1.35 : .91;
  for (const z of bogies) {
    box(2.19, .41, 2.6, 0, .57, z, '#363b40');
    for (const axle of [-axleGap, axleGap]) {
      for (const x of [-.73, .73]) {
        add(new THREE.CylinderGeometry(wheelRadius, wheelRadius, .155, 14).rotateZ(Math.PI / 2)
          .translate(x, wheelRadius, z + axle), '#353b40');
        add(new THREE.CylinderGeometry(wheelRadius * .44, wheelRadius * .44, .174, 10).rotateZ(Math.PI / 2)
          .translate(x, wheelRadius, z + axle), '#666b69');
      }
    }
  }

  box(1.03, .26, 2.45, 0, roof + .02, -1.5, '#747979');
  if (stock.electric && (index === 1 || (locomotive && index === 0))) {
    const contact = 5.52;
    box(1.42, .15, 1.2, 0, roof + .04, 2.05, '#414845');
    for (const x of [-.37, .37]) {
      for (const [a, b] of [[[x, roof + .1, 1.6], [x, (contact + roof) / 2, 2.9]],
        [[x, (contact + roof) / 2, 2.9], [x, contact - .05, 1.92]]]) {
        const delta = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
        const center = new THREE.Vector3(...a).addScaledVector(delta, .5);
        const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize());
        add(new THREE.BoxGeometry(.045, delta.length(), .045)
          .applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(rotation)).translate(...center), '#3d4547');
      }
    }
    box(1.71, .049, .12, 0, contact, 1.92, '#292e31');
  }
  const group = new THREE.Group();
  if (frontMarks.length) group.add(...frontMarks);
  for (const [batch, material] of [paintMaterial, glassMaterial, lampMaterial].entries()) {
    if (!pieces[batch].length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(pieces[batch]), material);
    mesh.castShadow = batch === 0;
    mesh.receiveShadow = batch === 0;
    group.add(mesh);
    pieces[batch].forEach(geometry => geometry.dispose());
  }
  if (typeof document !== 'undefined') {
    const title = model === 'kiss' || model === 'tiger' ? 'СОКО' : model === 'rvr' ? 'БГ:ВОЗ' : 'СРБИЈА ВОЗ';
    for (const side of [-1, 1]) {
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(2.7, .56),
        badge(title, ['bar', 'rvr', 'diesel'].includes(model) ? '#f5f1e5' : '#153964'));
      mark.position.set(side * (halfWidth + .035), model === 'kiss' ? 2.5 : 1.74, -1.65);
      mark.rotation.y = side * Math.PI / 2;
      group.add(mark);
    }
  }
  if (last && !stock.hauled) group.rotation.y = Math.PI;
  return group;
}

export function buildRailConsist(model) {
  const stock = railModels[model];
  const cars = stock.cars.map((_, index) => makeCoach(model, stock, index));
  let offset = stock.cars[0] / 2;
  const offsets = stock.cars.map(length => {
    const center = offset - length / 2;
    offset -= length;
    return center;
  });
  return { cars, offsets };
}
