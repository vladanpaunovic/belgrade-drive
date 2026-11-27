import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const outerStambol = 967197275;
const clockTower = 518868353;
const museumGallery = 40298269;
const gateShop = 169922546;
const entrance = [-459.3, -545.1];
const passage = [-467.6, -544.6];
const gateDepth = Math.hypot(passage[0] - entrance[0], passage[1] - entrance[1]);
const gateYaw = Math.atan2(passage[0] - entrance[0], passage[1] - entrance[1]);
const openingHalf = 1.85;
const gateHalf = 5.95;

export const isFortressBuilding = ({ fortGate, id }) => fortGate || id === clockTower || id === museumGallery || id === gateShop;

function gatePoint(x, z) {
  const sin = Math.sin(gateYaw), cos = Math.cos(gateYaw);
  return [entrance[0] + x * cos + z * sin, entrance[1] - x * sin + z * cos];
}

function wallWidth({ high, retaining }) {
  return high ? 2.25 : retaining ? 0.8 : 1.5;
}

function wallRuns(map) {
  const runs = [];
  const throughGate = map.buildings.some(({ id }) => id === outerStambol);
  const sin = Math.sin(gateYaw), cos = Math.cos(gateYaw);
  const local = ([x, z]) => [cos * (x - entrance[0]) - sin * (z - entrance[1]),
    sin * (x - entrance[0]) + cos * (z - entrance[1])];
  for (const wall of map.fortWalls ?? []) {
    const { points } = wall;
    const margin = wallWidth(wall) / 2 + 0.12;
    const opening = openingHalf + margin;
    const add = (a, b) => {
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= 0.16) runs.push({ a, b, ...wall });
    };
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (!throughGate) {
        add(a, b);
        continue;
      }
      const origin = local(a), end = local(b);
      let enter = 0, exit = 1;
      for (const [axis, min, max] of [[0, -opening, opening], [1, -margin - 0.75, gateDepth + margin + 0.75]]) {
        const length = end[axis] - origin[axis];
        if (Math.abs(length) < 1e-7) {
          if (origin[axis] < min || origin[axis] > max) enter = Infinity;
          continue;
        }
        const t0 = (min - origin[axis]) / length;
        const t1 = (max - origin[axis]) / length;
        enter = Math.max(enter, Math.min(t0, t1));
        exit = Math.min(exit, Math.max(t0, t1));
      }
      if (enter >= exit) add(a, b);
      else {
        const at = t => [THREE.MathUtils.lerp(a[0], b[0], t), THREE.MathUtils.lerp(a[1], b[1], t)];
        add(a, at(enter));
        add(at(exit), b);
      }
    }
  }
  return runs;
}

export function fortressCollision(map) {
  const footprints = [];
  for (const wall of wallRuns(map)) {
    // Retaining faces are also mapped below walkways and bridges.
    if (wall.retaining || wall.high) continue;
    const { a, b } = wall;
    const width = wallWidth(wall) / 2;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const x = -(b[1] - a[1]) * width / length;
    const z = (b[0] - a[0]) * width / length;
    footprints.push([[a[0] + x, a[1] + z], [b[0] + x, b[1] + z],
      [b[0] - x, b[1] - z], [a[0] - x, a[1] - z]]);
  }
  if (map.buildings.some(({ id }) => id === outerStambol)) {
    for (const [left, right] of [[-gateHalf, -openingHalf], [openingHalf, gateHalf]]) {
      footprints.push([gatePoint(left, 0), gatePoint(right, 0), gatePoint(right, gateDepth), gatePoint(left, gateDepth)]);
    }
  }
  return footprints;
}

export function isThroughGate(building) {
  return building.id === outerStambol;
}

export function buildFortress(scene, map, terrain, textures) {
  const group = new THREE.Group();
  group.name = 'Belgrade Fortress';
  scene.add(group);
  const stone = new THREE.MeshStandardMaterial({
    map: textures.fortressStone, normalMap: textures.fortressStoneNormal,
    normalScale: new THREE.Vector2(0.74, 0.74), color: '#d4c5ac', roughness: 0.91,
    side: THREE.DoubleSide,
  });
  const cap = stone.clone();
  cap.color.set('#a79c85');
  const ashlar = stone.clone();
  ashlar.color.set('#ecdbbb');
  const brick = stone.clone();
  brick.color.set('#c5a189');
  const iron = new THREE.MeshStandardMaterial({ color: '#333833', roughness: 0.65, metalness: 0.35 });
  const roofMetal = new THREE.MeshStandardMaterial({ color: '#535b52', roughness: 0.69, metalness: 0.22 });
  const plaster = ashlar.clone();
  plaster.color.set('#fff0d7');
  const batches = new Map();
  function add(geometry, material) {
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geometry);
  }
  function brickBox(width, height, depth, x, y, z, yaw, material) {
    const box = new THREE.BoxGeometry(width, height, depth);
    const uv = box.getAttribute('uv');
    const faces = [[depth, height], [depth, height], [width, depth], [width, depth], [width, height], [width, height]];
    for (const [index, [u, v]] of faces.entries()) {
      for (let i = index * 4; i < index * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u / 2.4, uv.getY(i) * v / 2.0);
    }
    box.rotateY(yaw);
    box.translate(x, y, z);
    add(box.toNonIndexed(), material);
  }
  for (const wall of wallRuns(map)) {
    const height = wall.high ? 7.8 : wall.retaining ? 2.45 : 4.25;
    const width = wallWidth(wall);
    const [ax, az] = wall.a;
    const [bx, bz] = wall.b;
    const length = Math.hypot(bx - ax, bz - az);
    const sections = Math.ceil(length / 8);
    for (let j = 0; j < sections; j++) {
      const t = (j + 0.5) / sections;
      const x = THREE.MathUtils.lerp(ax, bx, t), z = THREE.MathUtils.lerp(az, bz, t);
      const y = terrain.height(x, z);
      const angle = Math.atan2(bx - ax, bz - az);
      brickBox(width, height + 0.9, length / sections + 0.09, x, y + height / 2 - 0.4, z, angle, stone);
      brickBox(width + 0.17, 0.21, length / sections + 0.1, x, y + height + 0.09, z, angle, cap);
    }
  }
  for (const building of map.buildings.filter(isFortressBuilding)) {
    const { points, id, height } = building;
    if (id === outerStambol) continue;
    const x = points.reduce((n, pt) => n + pt[0], 0) / points.length;
    const z = points.reduce((n, pt) => n + pt[1], 0) / points.length;
    const base = terrain.height(x, z) - 0.3;
    const wallHeight = id === clockTower ? height - 6.3 : id === museumGallery ? 4.7 : id === gateShop ? 3.7 : 5.7;
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const mesh = new THREE.ExtrudeGeometry(shape, { depth: wallHeight, bevelEnabled: false, steps: 1 });
    const uv = mesh.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.42, uv.getY(i) * 0.54);
    mesh.rotateX(-Math.PI / 2);
    mesh.translate(0, base, 0);
    mesh.clearGroups();
    add(mesh, id === museumGallery ? plaster : id === clockTower ? ashlar : brick);
    if (id === clockTower) {
      const roof = new THREE.LatheGeometry([[0, 0], [3.65, 0], [3.62, 0.38], [2.8, 1.7], [1.59, 3.35],
        [0.57, 4.4], [0.39, 5.2], [0.14, 5.65], [0, 6.3]].map(pair => new THREE.Vector2(...pair)), 8);
      add(roof.translate(x, base + wallHeight, z).toNonIndexed(), roofMetal);
      const dial = new THREE.MeshStandardMaterial({ color: '#ded7c8', roughness: 0.72, side: THREE.DoubleSide });
      for (const index of [0, 2, 4, 6]) {
        const a = points[index], b = points[(index + 2) % points.length];
        const px = (a[0] + b[0]) / 2, pz = (a[1] + b[1]) / 2;
        const yaw = Math.atan2(px - x, pz - z);
        const ox = Math.sin(yaw), oz = Math.cos(yaw);
        const y = base + wallHeight - 2.28;
        const face = (radius, lift, material) => add(new THREE.CircleGeometry(radius, 24).rotateY(yaw)
          .translate(px + ox * lift, y, pz + oz * lift).toNonIndexed(), material);
        face(1.11, 0.08, iron);
        face(0.98, 0.10, dial);
        for (let h = 0; h < 12; h++) {
          const angle = h * Math.PI / 6;
          brickBox(0.055, 0.10, 0.018, px + ox * 0.12 + Math.cos(yaw) * Math.sin(angle) * 0.81,
            y + Math.cos(angle) * 0.81, pz + oz * 0.12 - Math.sin(yaw) * Math.sin(angle) * 0.81, yaw, iron);
        }
        const hand = new THREE.BoxGeometry(0.059, 0.54, 0.02).translate(0, 0.21, 0).rotateZ(-0.74)
          .rotateY(yaw).translate(px + ox * 0.138, y, pz + oz * 0.138);
        add(hand.toNonIndexed(), iron);
        brickBox(0.053, 0.81, 0.02, px + ox * 0.14, y + 0.34, pz + oz * 0.14, yaw, iron);
      }
    }
  }

  const light = new THREE.PointLight('#ffca83', 0, 23, 2);
  if (map.buildings.some(({ id }) => id === outerStambol)) {
    const base = terrain.height(...entrance) - 0.12;
    const spring = 2.57;
    const top = 6.1;
    const shape = new THREE.Shape();
    shape.moveTo(-gateHalf, 0);
    shape.lineTo(-openingHalf, 0);
    shape.lineTo(-openingHalf, spring);
    for (let i = 1; i <= 20; i++) {
      const angle = Math.PI * (1 - i / 20);
      shape.lineTo(Math.cos(angle) * openingHalf, spring + Math.sin(angle) * openingHalf);
    }
    shape.lineTo(openingHalf, 0);
    shape.lineTo(gateHalf, 0);
    shape.lineTo(gateHalf, top);
    shape.lineTo(-gateHalf, top);
    shape.closePath();
    const arch = new THREE.ExtrudeGeometry(shape, { depth: gateDepth, bevelEnabled: false });
    const uv = arch.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.47, uv.getY(i) * 0.47);
    arch.clearGroups();
    add(arch.rotateY(gateYaw).translate(entrance[0], base, entrance[1]), brick);
    function trim(x, y, z, width, height, depth, material) {
      const [px, pz] = gatePoint(x, z);
      brickBox(width, height, depth, px, base + y, pz, gateYaw, material);
    }
    for (const face of [-0.15, gateDepth + 0.15]) {
      trim(0, top - 0.15, face, gateHalf * 2 + 0.35, 0.34, 0.39, ashlar);
      trim(0, top - 0.41, face, gateHalf * 2, 0.14, 0.29, cap);
      for (const side of [-1, 1]) {
        trim(side * (openingHalf + 0.25), spring / 2, face, 0.49, spring, 0.41, ashlar);
        trim(side * (gateHalf - 0.19), top / 2, face, 0.42, top, 0.33, ashlar);
      }
      const [x, z] = gatePoint(0, face);
      for (let i = 0; i < 15; i++) {
        const ring = new THREE.RingGeometry(openingHalf, openingHalf + 0.49, 4, 1,
          Math.PI * i / 15 + 0.01, Math.PI / 15 - 0.02);
        ring.rotateY(gateYaw).translate(x, base + spring, z);
        add(ring.toNonIndexed(), ashlar);
      }
      trim(0, 5.18, face, 0.77, 0.47, 0.36, ashlar);
    }
    trim(0, top, gateDepth / 2, 12.06, 0.23, gateDepth + 0.46, cap);
    for (const side of [-1, 1]) trim(side * 2.73, 3.17, -0.32, 0.19, 0.43, 0.23, iron);
    const [lx, lz] = gatePoint(0, 1.7);
    light.position.set(lx, base + 3.83, lz);
    group.add(light);
  }
  for (const [material, geometries] of batches) {
    const geometry = mergeGeometries(geometries);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    geometries.forEach(piece => piece.dispose());
  }
  return darkness => { light.intensity = darkness * 61; };
}
