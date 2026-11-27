import * as THREE from 'three';
import { signedDistance } from './city.js';

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const interpolate = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function pathClearance([x, z], paths) {
  let nearest = Infinity;
  for (const { a, dx, dz, length, width } of paths) {
    const along = THREE.MathUtils.clamp((x - a[0]) * dx + (z - a[1]) * dz, 0, length);
    nearest = Math.min(nearest, Math.hypot(x - a[0] - dx * along, z - a[1] - dz * along) - width / 2);
  }
  return nearest;
}

function section(a, b, width) {
  const length = distance(a, b);
  return { a, b, width, length, dx: (b[0] - a[0]) / length, dz: (b[1] - a[1]) / length };
}

export function landscapeAcademicPark(scene, map, ring, terrain, trees, canPlace, place, sidewalks, plants) {
  const paths = map.roads.filter(road => road.surface !== 'asphalt' &&
    road.points.some(([x, z]) => signedDistance(x, z, ring) < 3))
    .flatMap(({ points, width }) => points.slice(1).map((b, i) => section(points[i], b, width)))
    .filter(segment => segment.length > 0.05);
  const group = new THREE.Group();
  group.name = 'Akademski park';
  scene.add(group);
  const batches = new Map();
  const transform = new THREE.Object3D();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const shrub = new THREE.PlaneGeometry(1, 1);
  const bloom = new THREE.PlaneGeometry(1, 1);
  const materials = new Map([[box, new THREE.MeshStandardMaterial({ roughness: 0.92 })]]);
  for (const [i, card] of [shrub, bloom].entries()) {
    materials.set(card, new THREE.MeshStandardMaterial({
      map: plants[i], side: THREE.DoubleSide, roughness: 0.94,
      alphaTest: 0.29, alphaToCoverage: true,
    }));
  }
  function add(geometry, x, y, z, width, height, depth, yaw, color) {
    if (!batches.has(geometry)) batches.set(geometry, []);
    transform.position.set(x, y, z);
    transform.scale.set(width, height, depth);
    transform.rotation.set(0, yaw, 0);
    transform.updateMatrix();
    batches.get(geometry).push([transform.matrix.clone(), color]);
  }
  const h = (x, z) => terrain.height(x, z) + 0.08;
  function plant(card, x, z, width, height, yaw, color) {
    for (const offset of [0, Math.PI / 2]) {
      add(card, x, h(x, z) + height * 0.46, z, width, height, 1, yaw + offset, color);
    }
  }
  const blade = new THREE.BufferGeometry();
  const bladeVertices = [];
  for (let tuft = 0; tuft < 5; tuft++) {
    const angle = tuft * 2.399963;
    const x = Math.cos(angle), z = Math.sin(angle);
    const height = .066 + tuft * .012;
    bladeVertices.push(x * .027 - z * .008, 0, z * .027 + x * .008,
      x * .027 + z * .008, 0, z * .027 - x * .008, x * .086, height, z * .086);
  }
  blade.setAttribute('position', new THREE.Float32BufferAttribute(bladeVertices, 3));
  blade.computeVertexNormals();
  materials.set(blade, new THREE.MeshStandardMaterial({ roughness: .95, side: THREE.DoubleSide }));
  const groundColors = ['#5a633e', '#6d6947', '#665b3e', '#546347'];
  for (let x = -92; x < 84; x += 1.23) {
    for (let z = -304; z < -136; z += 1.19) {
      const px = x + Math.sin(z * 21.17 + x) * .50, pz = z + Math.sin(x * 13.5 - z) * .48;
      const patch = Math.sin(px * .41 + pz * .29) + .72 * Math.cos(pz * .89 - px * .23);
      if (patch < -.22 || signedDistance(px, pz, ring) > -1 || pathClearance([px, pz], paths) < .21) continue;
      const extent = .7 + .67 * Math.sin(px * 16.4 + pz) ** 2;
      const color = groundColors[Math.floor(Math.abs(Math.sin(pz + px * 2.83) * 284)) % groundColors.length];
      add(blade, px, terrain.height(px, pz) + .072, pz, extent, extent, extent, px * 3.76, color);
    }
  }
  const boundaries = [];
  const gates = paths.flatMap(({ a, b }) => {
    const start = signedDistance(...a, ring), end = signedDistance(...b, ring);
    if (Math.abs(start) < 0.8 && end < -1.25) return [a];
    if (Math.abs(end) < 0.8 && start < -1.25) return [b];
    return [];
  });
  // Follow the real enclosure. Interrupt the wall wherever mapped footways meet it.
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const panels = Math.ceil(distance(a, b) / 2.8);
    for (let j = 0; j < panels; j++) {
      const left = interpolate(a, b, j / panels), right = interpolate(a, b, (j + 1) / panels);
      const [x, z] = interpolate(left, right, 0.5);
      if (gates.some(point => distance([x, z], point) < 3.1) || !canPlace(x, z, 0.2)) continue;
      const segment = section(left, right, 0.39);
      boundaries.push(segment);
      const yaw = Math.atan2(segment.dx, segment.dz);
      const y = h(x, z);
      add(box, x, y + 0.19, z, 0.39, 0.38, segment.length, yaw, '#a08b70');
      add(box, x, y + 0.4, z, 0.44, 0.09, segment.length, yaw, '#bcab94');
      for (const rail of [0.64, 1.34]) add(box, x, y + rail, z, 0.055, 0.06, segment.length, yaw, '#394039');
      const bars = Math.ceil(segment.length / 0.26);
      for (let k = 0; k < bars; k++) {
        const [px, pz] = interpolate(left, right, k / bars);
        add(box, px, h(px, pz) + 0.94, pz, 0.032, 1.05, 0.032, yaw, '#343b35');
      }
      if (j % 3 === 0 && segment.length > 1.8) {
        const [px, pz] = left, py = h(px, pz);
        add(box, px, py + 0.77, pz, 0.4, 1.54, 0.4, yaw, '#ab9479');
        add(box, px, py + 1.57, pz, 0.48, 0.11, 0.48, yaw, '#c9b8a0');
      }
    }
  }
  const furniture = [];
  const clear = (x, z, gap) => signedDistance(x, z, ring) < -2 && canPlace(x, z, gap) &&
    trees.every(tree => Math.hypot(tree.x - x, tree.z - z) > gap + 0.65) &&
    furniture.every(p => distance([x, z], p) > gap + 1.3);
  let count = 0;
  const shrubColors = ['#d7dfc1', '#e5ebd8', '#c5ccab', '#f0ede0'];
  for (const path of paths) {
    if (path.length < 12) continue;
    const yaw = Math.atan2(path.dx, path.dz);
    if (signedDistance(...interpolate(path.a, path.b, 0.5), ring) < -3) {
      sidewalks.push({ points: [path.a, path.b], level: 0.105 });
    }
    for (let along = path.length * 0.5 % 12 + 5; along < path.length - 2; along += 19) {
      const side = count++ % 2 ? 1 : -1;
      const point = lateral => [path.a[0] + along * path.dx - side * path.dz * lateral,
        path.a[1] + along * path.dz + side * path.dx * lateral];
      const [x, z] = point(path.width / 2 + 1.06);
      if (!clear(x, z, 0.94) || pathClearance([x, z], paths) < 0.76) continue;
      place('bench', x, z, yaw + side * Math.PI / 2, 0.082);
      furniture.push([x, z]);
      const px = x + path.dx * 2.75, pz = z + path.dz * 2.75;
      if (clear(px, pz, 0.36) && pathClearance([px, pz], paths) > 0.45) {
        place(count % 3 ? 'lamp' : 'bin', px, pz, yaw, 0.082, count % 3 ? 0.78 : 0.92);
        furniture.push([px, pz]);
      }
      // Planted borders behind benches run parallel to the paths and follow their slope.
      const [bx, bz] = point(path.width / 2 + 3.2);
      for (let k = -4; k <= 4; k++) {
        const sx = bx + k * 0.75 * path.dx, sz = bz + k * 0.75 * path.dz;
        if (!clear(sx, sz, 0.44) || pathClearance([sx, sz], paths) < 1) continue;
        const seed = count * 11 + k + 4;
        add(box, sx, h(sx, sz), sz, 0.89, 0.045, 0.77, yaw, '#65513d');
        plant(shrub, sx, sz, 0.85, 0.62 + 0.13 * Math.sin(seed), yaw + seed * 0.39, shrubColors[seed % 4]);
        plant(bloom, sx + Math.cos(seed) * 0.29, sz + Math.sin(seed) * 0.31,
          0.65, 0.41, yaw + 0.55, '#f2ecd5');
      }
    }
  }
  // The western circular walk encloses a formal garden. Trace its inner edge
  // from the mapped loop so the border follows the slight asymmetry of the path.
  const loop = map.roads.find(({ points }) => points.length > 12 &&
    distance(points[0], points.at(-1)) < 0.1 && signedDistance(-39.7, -251, points) < -5);
  if (loop) {
    const center = [-39.7, -251];
    const soil = [];
    const soilPoint = point => [point[0], h(...point) + 0.002, point[1]];
    for (let i = 1; i < loop.points.length; i++) {
      const a = interpolate(center, loop.points[i - 1], 0.72);
      const b = interpolate(center, loop.points[i], 0.72);
      const corners = [interpolate(center, a, 1.045), interpolate(center, b, 1.045),
        interpolate(center, b, 0.815), interpolate(center, a, 0.815)].map(soilPoint);
      for (const index of [0, 1, 2, 0, 2, 3]) soil.push(...corners[index]);
      const segments = Math.max(1, Math.ceil(distance(a, b) / 0.58));
      for (let j = 0; j < segments; j++) {
        const [x, z] = interpolate(a, b, j / segments);
        const angle = Math.atan2(z - center[1], x - center[0]);
        plant(shrub, x, z, 0.87, 0.55 + 0.14 * Math.sin((i + j) * 1.19), angle, shrubColors[i % 4]);
        for (let row = 0; row < 2; row++) {
          const [fx, fz] = interpolate(center, [x, z], 0.93 - row * 0.065);
          if ((i + j + row) % 4 !== 0) plant(bloom, fx, fz, 0.80, 0.42, angle + row * 1.1, '#e4ead6');
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(soil, 3));
    geometry.computeVertexNormals();
    const bed = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      color: '#625747', roughness: 1, side: THREE.DoubleSide,
    }));
    bed.receiveShadow = true;
    group.add(bed);
  }
  for (const [geometry, entries] of batches) {
    const mesh = new THREE.InstancedMesh(geometry, materials.get(geometry), entries.length);
    entries.forEach(([matrix, color], index) => {
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, new THREE.Color(color));
    });
    mesh.castShadow = geometry !== blade;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return boundaries;
}
