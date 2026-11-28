import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { signedDistance } from './city.js';
import { circleCollider, segmentCollider } from './collision-shapes.js';
import { addStorefronts } from './shopfronts.js';
import { streetFurniture } from './street-furniture.js';
import { stops } from './route.js';
import { landscapeAcademicPark } from './park-landscape.js';
import { treeCardSpans } from './urban-canopy.js';
import { cafePoint, cafeSeats } from './cafe-props.js';
import { spatialIndex } from './spatial-index.js';

const modelHeights = {
  lamp: 5.5, bench: 0.86, cafe: 0.9, bin: 0.86, planter: 0.51, manhole: 0.045,
};
const obstacleRadii = { lamp: 0.13, bench: 0.48, cafe: 0.55, bin: 0.34, planter: 0.42 };
const museumRailing = [[164.6, 70.8], [143.8, 47.5]];
const transform = new THREE.Object3D();
const instanceMatrix = new THREE.Matrix4();
const detailRoute = stops.flatMap(stop => stop.path);
const distance = (x, z, [a, b]) => Math.hypot(x - a, z - b);
const routeDistance = (x, z) => Math.min(...detailRoute.map(point => distance(x, z, point)));

function piecesFor(model, height) {
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = height / (bounds.max.y - bounds.min.y);
  const base = new THREE.Matrix4().makeScale(scale, scale, scale);
  base.setPosition(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  const pieces = [];
  model.traverse(node => {
    if (node.isMesh && node.visible) {
      pieces.push({
        geometry: node.geometry,
        material: node.material,
        offset: new THREE.Matrix4().multiplyMatrices(base, node.matrixWorld),
      });
    }
  });
  return pieces;
}

function instanceProps(scene, pieces, positions, castShadow = true) {
  const group = new THREE.Group();
  if (!positions.length) return group;
  for (const { geometry, material, offset, depthMaterial } of pieces) {
    const batch = new THREE.InstancedMesh(geometry, material, positions.length);
    batch.castShadow = castShadow;
    batch.receiveShadow = true;
    if (depthMaterial) batch.customDepthMaterial = depthMaterial;
    positions.forEach(({ x, y, z, yaw, scale = 1, color }, index) => {
      transform.position.set(x, y, z);
      transform.rotation.set(0, yaw, 0);
      transform.scale.setScalar(scale);
      transform.updateMatrix();
      batch.setMatrixAt(index, instanceMatrix.multiplyMatrices(transform.matrix, offset));
      if (color) batch.setColorAt(index, color);
    });
    group.add(batch);
  }
  scene.add(group);
  return group;
}

function segmentData({ a, b, length, ...road }) {
  return { ...road, a, b, length, dx: (b[0] - a[0]) / length, dz: (b[1] - a[1]) / length };
}

function roadGap(road, x, z) {
  const { a, dx, dz, length, width } = road;
  const t = THREE.MathUtils.clamp((x - a[0]) * dx + (z - a[1]) * dz, 0, length);
  return Math.hypot(a[0] + t * dx - x, a[1] + t * dz - z) - width / 2;
}

function roadPoint(road, along, across) {
  const { a, dx, dz } = road;
  return [a[0] + dx * along - dz * across, a[1] + dz * along + dx * across];
}

const inKalemegdan = (x, z) => x > -627 && x < -290 && z > -639 && z < -391;

function plantParkTrees(map, terrain, trees, treeColors, canPlace, academicPark) {
  const paths = map.roads.filter(road => road.surface !== 'asphalt').flatMap(({ points, width }) =>
    points.slice(1).flatMap((b, i) => {
      const a = points[i];
      const length = distance(...a, b);
      return length > 0.05 ? [segmentData({ a, b, length, width })] : [];
    }));
  const [west, east, north, south] = map.bounds;

  for (const ring of map.greens) {
    const spacing = ring === academicPark ? 10.5 : 15;
    const xs = ring.map(point => point[0]);
    const zs = ring.map(point => point[1]);
    const minX = Math.max(west - 22, Math.min(...xs));
    const maxX = Math.min(east + 22, Math.max(...xs));
    const minZ = Math.max(north - 22, Math.min(...zs));
    const maxZ = Math.min(south + 22, Math.max(...zs));
    if (maxX - minX < 28 || maxZ - minZ < 28) continue;
    for (let row = Math.ceil(minZ / spacing); row * spacing < maxZ; row++) {
      for (let column = Math.ceil(minX / spacing); column * spacing < maxX; column++) {
        const seed = Math.abs(row * 31 + column * 101);
        const x = column * spacing + Math.sin(seed * 22.1) * 3.9;
        const z = row * spacing + Math.cos(seed * 17.4) * 3.9;
        if (signedDistance(x, z, ring) > -4 || !canPlace(x, z, 2.1)) continue;
        if (trees.some(tree => Math.hypot(tree.x - x, tree.z - z) < (ring === academicPark ? 7.4 : 9))) continue;
        if (paths.some(path => roadGap(path, x, z) < 1.9)) continue;
        const mature = ring === academicPark || inKalemegdan(x, z);
        trees.push({
          x, y: terrain.height(x, z) + 0.056, z, yaw: seed * 2.4,
          scale: mature ? 2.6 + seed % 8 * 0.19 : 1.38 + seed % 9 * 0.1, color: treeColors[seed % treeColors.length],
        });
      }
    }
  }
}

function dressFortressPaths(scene, terrain, promenades, trees, spots, canPlace, place, sidewalks) {
  for (const [x, z] of [[-304.6, -404.1], [-295.4, -409.9]]) {
    if (canPlace(x, z, 0.5)) place('lamp', x, z, 0.59, 0.112, 0.88);
  }
  const approach = promenades.map(segmentData).filter(road => road.name === 'Kalemegdan veliki' && road.width >= 3.5);
  for (const [i, path] of approach.entries()) {
    if (path.length < 10) continue;
    const yaw = Math.atan2(path.dx, path.dz);
    sidewalks.push({ points: [roadPoint(path, path.length * 0.15, -0.85), roadPoint(path, path.length * 0.88, -0.85)], level: 0.132 });
    for (let along = 5.5; along < path.length - 4; along += 13) {
      for (const side of [-1, 1]) {
        const [x, z] = roadPoint(path, along + side * 0.42, side * (path.width / 2 + 1.02));
        if (!canPlace(x, z, 0.53) || trees.some(tree => Math.hypot(x - tree.x, z - tree.z) < 0.95) ||
          spots.lamp.some(lamp => Math.hypot(x - lamp.x, z - lamp.z) < 5.5)) continue;
        const lamp = side < 0 || (i + Math.floor(along / 13)) % 2 === 0;
        place(lamp ? 'lamp' : 'bench', x, z, lamp ? yaw : yaw + side * Math.PI / 2, 0.112, lamp ? 0.82 : 0.97);
      }
    }
  }
  const signX = -303.2;
  const signZ = -419.4;
  if (!canPlace(signX, signZ, 0.68)) return null;
  const sign = new THREE.Group();
  sign.position.set(signX, terrain.height(signX, signZ) + 0.10, signZ);
  sign.rotation.y = 0.58;
  const finish = new THREE.MeshStandardMaterial({ color: '#343c32', roughness: 0.79, metalness: 0.26 });
  function support(w, h, d, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), finish);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    sign.add(mesh);
  }
  for (const side of [-1, 1]) support(0.105, 1.85, 0.105, side * 0.74, 0.92, 0);
  support(1.65, 0.94, 0.095, 0, 1.57, 0);
  support(1.83, 0.10, 0.24, 0, 2.07, 0);
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 432;
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#e8dfc3';
  pen.fillRect(0, 0, 768, 432);
  pen.fillStyle = '#2a382c';
  pen.fillRect(0, 0, 768, 146);
  pen.fillStyle = '#faecce';
  pen.font = 'bold 77px Georgia';
  pen.fillText('КАЛЕМЕГДАН', 44, 105);
  pen.fillStyle = '#29362e';
  pen.font = 'bold 47px Georgia';
  pen.fillText('Belgrade Fortress', 44, 218);
  pen.font = '34px sans-serif';
  pen.fillText('Outer Stambol Gate  ↖', 44, 295);
  pen.fillText('Mali Kalemegdan  ↑', 44, 363);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.54, 0.866),
    new THREE.MeshStandardMaterial({ map, roughness: 0.87 }));
  face.position.set(0, 1.57, 0.055);
  sign.add(face);
  scene.add(sign);
  return { x: signX, z: signZ, radius: 0.77 };
}

function foliageCard(width, height, map, angle, lift, cutoff) {
  const geometry = new THREE.PlaneGeometry(width, height);
  const material = new THREE.MeshStandardMaterial({
    map, side: THREE.DoubleSide, alphaTest: cutoff, alphaToCoverage: true,
    roughness: 0.96, emissive: '#415041', emissiveIntensity: 0.1,
  });
  return { geometry, material, offset: new THREE.Matrix4().makeRotationY(angle).setPosition(0, lift, 0) };
}

function lindenCrown(map, time, wind) {
  const layers = [
    { count: 6, radius: 1.19, y: 3.03, width: 1.75, height: 1.48 },
    { count: 5, radius: .95, y: 3.72, width: 1.8, height: 1.40 },
    { count: 4, radius: .55, y: 4.36, width: 1.48, height: 1.25 },
  ];
  const branches = [];
  for (const [layer, { count, radius, y, width, height }] of layers.entries()) {
    for (let index = 0; index < count; index++) {
      const theta = index * Math.PI * 2 / count + layer * .93;
      const size = .82 + .24 * Math.sin(theta * 2.65 + layer) ** 2;
      const geometry = new THREE.PlaneGeometry(width * size, height * size, 2, 2);
      geometry.rotateZ(.37 * Math.sin(theta * 2.4));
      geometry.rotateX(-.49 + .51 * Math.cos(theta * 1.3 + layer));
      geometry.rotateY(theta + .19);
      geometry.translate(Math.sin(theta) * radius, y + .23 * Math.sin(theta * 1.75), Math.cos(theta) * radius);
      branches.push(geometry);
    }
  }
  const geometry = mergeGeometries(branches);
  for (const branch of branches) branch.dispose();
  const material = new THREE.MeshStandardMaterial({
    map, side: THREE.DoubleSide, alphaTest: .48, alphaToCoverage: true, roughness: .86,
    emissive: '#477047', emissiveIntensity: .19,
  });
  const depthMaterial = new THREE.MeshDepthMaterial({
    map, side: THREE.DoubleSide, alphaTest: .56, depthPacking: THREE.RGBADepthPacking,
  });
  for (const meshMaterial of [material, depthMaterial]) {
    meshMaterial.onBeforeCompile = shader => {
      shader.uniforms.treeTime = time;
      shader.uniforms.treeWind = wind;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        uniform float treeTime;
        uniform vec2 treeWind;
      `).replace('#include <begin_vertex>', `#include <begin_vertex>
        float phase = dot(instanceMatrix[3].xz, vec2(.17,.39)) + position.x * 1.4 + position.y * .31;
        vec2 motion = vec2(sin(treeTime * 1.45 + phase), cos(treeTime * 1.1 + phase));
        transformed.xz += (motion * .029 + treeWind * (.63 + motion.x * .49)) * smoothstep(1.8, 4.8, position.y);
      `);
    };
  }
  return { geometry, material, depthMaterial, offset: new THREE.Matrix4() };
}

function makeTrees(scene, model, cards, linden, positions) {
  const height = 4.55;
  const hiPieces = piecesFor(model, height);
  const lowPieces = cards.map((map, i) =>
    foliageCard(4.91 * treeCardSpans[i][1]/384, 4.91, map, i * Math.PI / 2, height / 2, 0.43));
  const time = { value: 0 };
  const wind = { value: new THREE.Vector2() };
  const crown = [lindenCrown(linden, time, wind)];
  const cells = new Map();
  const size = 22;
  for (const tree of positions) {
    const column = Math.floor(tree.x / size);
    const row = Math.floor(tree.z / size);
    const key = `${column},${row}`;
    if (!cells.has(key)) cells.set(key, { x: (column + 0.5) * size, z: (row + 0.5) * size, trees: [] });
    cells.get(key).trees.push(tree);
  }
  const groups = Array.from(cells.values(), ({ x, z, trees }) => ({
    x, z, mature: trees.some(tree => tree.scale > 2.5),
    detail: instanceProps(scene, hiPieces, trees), cards: instanceProps(scene, lowPieces, trees),
    canopy: instanceProps(scene, crown, trees.filter(tree => tree.scale >= .82)),
  }));
  const maxDistance = window.innerWidth < 650 ? 32 : 49;
  return (position, elapsed, windX, windZ) => {
    time.value = elapsed;
    wind.value.set(windX * .015, windZ * .015).clampLength(0, .105);
    for (const { x, z, mature, detail, cards, canopy } of groups) {
      const distance = Math.hypot(x - position.x, z - position.z);
      detail.visible = distance < (mature ? maxDistance * .85 : maxDistance);
      cards.visible = !detail.visible;
      canopy.visible = distance < (mature ? 132 : 88);
    }
  };
}

function addCafeUmbrella(scene, x, y, z, yaw) {
  const umbrella = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.031, 2.54, 10),
    new THREE.MeshStandardMaterial({ color: '#4c4941', metalness: 0.53, roughness: 0.67 }),
  );
  pole.position.y = 1.27;
  umbrella.add(pole);
  const cloth = ['#ad9670', '#b5a17f'].map(color =>
    new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.93 }));
  const sides = 8;
  const canopy = new THREE.ConeGeometry(1.28, 0.32, sides, 1, true);
  canopy.clearGroups();
  for (let section = 0; section < sides; section++) canopy.addGroup(section * 3, 3, section % 2);
  const shade = new THREE.Mesh(canopy, cloth);
  shade.position.y = 2.48;
  shade.castShadow = true;
  shade.receiveShadow = true;
  umbrella.add(shade);
  umbrella.position.set(x, y, z);
  umbrella.rotation.y = yaw;
  scene.add(umbrella);
}

function addMuseumRailing(scene, elevation) {
  const [start, end] = museumRailing.map(point => new THREE.Vector2(...point));
  const count = 13;
  const color = new THREE.MeshStandardMaterial({ color: '#303a3b', roughness: 0.81, metalness: 0.48 });
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const rails = new THREE.InstancedMesh(geometry, color, count * 4 + 1);
  const top = new THREE.Vector3();
  const bottom = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let index = 0;
  function bar(from, to, width) {
    const direction = new THREE.Vector3().subVectors(to, from);
    transform.position.copy(from).lerp(to, 0.5);
    transform.scale.set(width, direction.length(), width);
    transform.quaternion.setFromUnitVectors(up, direction.normalize());
    transform.updateMatrix();
    rails.setMatrixAt(index++, transform.matrix);
  }
  const previousTop = new THREE.Vector3();
  const previousBottom = new THREE.Vector3();
  for (let i = 0; i <= count; i++) {
    const { x, y: z } = start.clone().lerp(end, i / count);
    const ground = elevation(x, z) + 0.17;
    bottom.set(x, ground, z);
    top.set(x, ground + 0.91, z);
    bar(bottom, top, 0.085);
    if (i) {
      bar(previousTop, top, 0.045);
      bar(previousBottom, top, 0.025);
      bar(previousTop, bottom, 0.025);
    }
    previousTop.copy(top);
    previousBottom.copy(bottom);
  }
  rails.castShadow = true;
  rails.receiveShadow = true;
  scene.add(rails);
}

function streetLights(scene, positions, model) {
  const bulbs = new Set();
  model.traverse(node => {
    if (node.material?.name === 'street_lamp_01_glass') bulbs.add(node.material);
  });
  for (const bulb of bulbs) bulb.emissive.set('#ffc77c');
  const lights = Array.from({ length: 2 }, () => new THREE.PointLight('#ffcb86', 0, 24, 2));
  scene.add(...lights);
  return (player, darkness) => {
    for (const bulb of bulbs) bulb.emissiveIntensity = darkness * 1.1;
    let first, second;
    let distance1 = 40;
    let distance2 = 40;
    if (darkness > 0.015) {
      for (const position of positions) {
        const gap = Math.hypot(player.x - position.x, player.z - position.z);
        if (gap < distance1) {
          second = first;
          distance2 = distance1;
          first = position;
          distance1 = gap;
        } else if (gap < distance2) {
          second = position;
          distance2 = gap;
        }
      }
    }
    [first, second].forEach((spot, index) => {
      const light = lights[index];
      light.intensity = spot ? 112 * darkness : 0;
      if (spot) light.position.set(spot.x, spot.y + 5.17 * spot.scale, spot.z);
    });
  };
}

function addStreetFurniture(scene, streets, promenades, stores, ground, available, addSolid) {
  const kit = streetFurniture();
  const placements = new Map(Object.keys(kit).map(kind => [kind, []]));
  function place(kind, x, z, yaw, clearX, clearZ) {
    const { radius } = kit[kind];
    if (!available(x, z, radius) || !available(clearX, clearZ, .36)) return false;
    placements.get(kind).push({ x, y: ground(x, z) + .014, z, yaw });
    addSolid('street', x, z, radius);
    return true;
  }
  for (const store of stores) {
    if (!store.opening && !store.terrace && store.mount !== 'blade') continue;
    const { x, z, nx, nz, width = 2 } = store;
    const yaw = Math.atan2(nx, nz);
    const kind = store.interior === 'sweets' ? 'cartons' :
      store.mount === 'blade' || store.interior === 'books' ? 'bicycle' : 'menu';
    for (const side of [1, -1]) {
      const along = side * (kind === 'menu' ? width * .4 : width * .5 + .54);
      const out = kind === 'bicycle' ? .98 : .85;
      const px = x + nz * along + nx * out;
      const pz = z - nx * along + nz * out;
      const clearance = kind === 'bicycle' ? 1.24 : .91;
      if (place(kind, px, pz, yaw + (kind === 'bicycle' ? Math.PI / 2 : .12 * side), px + nx * clearance, pz + nz * clearance)) break;
    }
  }
  for (const [index, road] of streets.entries()) {
    if (!road.name || road.length < 21 || (index % 5 && index % 11)) continue;
    const side = index % 2 ? 1 : -1;
    const along = road.length * (index % 3 ? .66 : .37);
    const outer = side * (road.width / 2 + 2.09);
    const [x,z] = roadPoint(road, along, outer);
    if (routeDistance(x,z) > 108) continue;
    const [px,pz] = roadPoint(road, along, outer - side * .88);
    const kind = index % 5 ? 'cartons' : 'cabinet';
    place(kind, x, z, Math.atan2(road.dx,road.dz) - side * Math.PI / 2, px, pz);
  }
  for (const [index, road] of promenades.map(segmentData).entries()) {
    if (road.length < 16 || road.name !== 'Kneza Mihaila' || index % 3 === 1) continue;
    const side = index % 2 ? 1 : -1;
    const offset = side * (road.width * .5 - .46);
    for (const spacing of [-.83, .83]) {
      const along = road.length * .72 + spacing;
      const [x,z] = roadPoint(road, along, offset);
      const [px,pz] = roadPoint(road, along, offset - side * .74);
      place('bollard', x, z, 0, px, pz);
    }
  }
  for (const [kind, positions] of placements) {
    const group = instanceProps(scene, kit[kind].pieces, positions);
    group.name = `Street details: ${kind}`;
  }
}

export function dressStreets(scene, map, terrain, blocked, layout, source, treeCards, linden, plants) {
  const roads = layout.segments.map(segmentData);
  const storefrontSites = layout.storefronts;
  const spots = Object.fromEntries(Object.keys(modelHeights).map(name => [name, []]));
  const treeColors = ['#ffffff', '#ebf2d8', '#d9e9cb', '#f5edd4'].map(hex => new THREE.Color(hex));
  // The central garden point identifies the outer park independently of OSM export order.
  const academicPark = map.greens.find(ring => signedDistance(-6, -206, ring) < -27);
  const trees = map.trees.map(([x, z], i) => ({
    x, y: terrain.height(x, z) + 0.05, z, yaw: i * 2.4,
    scale: inKalemegdan(x, z) || academicPark && signedDistance(x, z, academicPark) < 0
      ? 2.65 + i % 8 * 0.16 : 0.92 + i % 9 * 0.075, color: treeColors[i % treeColors.length],
  }));
  const sidewalks = [];
  const roadIndex = spatialIndex(32);
  const placementMargin = 2.1;
  for (const road of roads) roadIndex.insert(road, [road.a, road.b], road.width / 2 + placementMargin);
  const canPlace = (x, z, radius) => !blocked(x, z, radius) &&
    (radius <= placementMargin ? roadIndex.at(x, z) : roads).every(road => roadGap(road, x, z) > radius);

  function place(name, x, z, yaw, level, scale = 1) {
    spots[name].push({ x, y: terrain.height(x, z) + level, z, yaw, scale });
  }

  function placeTerrace(x, z, yaw, level, scale) {
    place('cafe', x, z, yaw, level, scale);
    spots.cafe.at(-1).terrace = true;
  }

  function terraceSpace(x, z) {
    return canPlace(x, z, 1.12) && spots.cafe.every(cafe => distance(x, z, [cafe.x, cafe.z]) > 2.6);
  }
  for (const { x, z, nx, nz, terrace } of storefrontSites) {
    if (!terrace) continue;
    const yaw = Math.atan2(nx, nz);
    for (const [along, out] of terrace) {
      const tx = x + nz * along + nx * out;
      const tz = z - nx * along + nz * out;
      if (!terraceSpace(tx, tz)) continue;
      placeTerrace(tx, tz, yaw, 0.13, 0.86);
      addCafeUmbrella(scene, tx, terrain.height(tx, tz) + 0.13, tz, yaw);
    }
  }

  for (const [x, z, angle, width] of layout.posts) {
    const px = x - Math.cos(angle) * (width / 2 + 0.56);
    const pz = z + Math.sin(angle) * (width / 2 + 0.56);
    if (canPlace(px, pz, 0.24)) place('lamp', px, pz, angle + Math.PI / 2, 0.25);
  }
  for (const [i, road] of roads.entries()) {
    if (road.width < 6 || road.length < 20 || !road.name) continue;
    const angle = Math.atan2(road.dx, road.dz);
    const [x, z] = roadPoint(road, road.length * (0.31 + i % 4 * 0.12), (i % 2 ? -1 : 1) * road.width * 0.18);
    if (!blocked(x, z, 0.6) && i % 3 !== 1) place('manhole', x, z, angle, 0.152);
    const nearRoute = routeDistance(x, z) < 73;
    for (const side of [-1, 1]) {
      const across = side * (road.width / 2 + 1.13);
      const points = [0.26, 0.45, 0.66, 0.83].map(t => roadPoint(road, road.length * t, across));
      const margin = 0.45;
      if (points.every(([px, pz]) => canPlace(px, pz, margin))) sidewalks.push({ points });
      if (!nearRoute && i % 3 !== 0 && road.width < 8.4) continue;
      const [sx, sz] = roadPoint(road, road.length * (side < 0 ? 0.5 : 0.58), side * (road.width / 2 + 2.45));
      if (!canPlace(sx, sz, 0.48) || spots.lamp.some(pole => Math.hypot(sx - pole.x, sz - pole.z) < 2)) continue;
      const facing = angle + side * Math.PI / 2;
      if ((i + side) % 4 === 0) {
        place('bin', sx, sz, facing, 0.045, 0.9);
      } else if (canPlace(sx, sz, 0.85) && spots.cafe.every(cafe => distance(sx, sz, [cafe.x, cafe.z]) > 1.7)) {
        const name = ['planter', 'bench', 'cafe'][i % 3];
        place(name, sx, sz, facing, 0.045, name === 'cafe' ? 0.78 : 1);
        if (name === 'planter') trees.push({
          x: sx, y: terrain.height(sx, sz) + 0.49, z: sz, yaw: facing, scale: 0.49, color: treeColors[i % treeColors.length],
        });
      }

      const [tx, tz] = roadPoint(road, road.length * (side < 0 ? 0.33 : 0.74), side * (road.width / 2 + 0.64));
      if ((nearRoute || i % 3 === 0) && canPlace(tx, tz, 0.4) &&
        !blocked(tx, tz, 2.2) && !trees.some(tree => Math.hypot(tree.x - tx, tree.z - tz) < 11)) {
        trees.push({ x: tx, y: terrain.height(tx, tz) + 0.24, z: tz, yaw: facing, scale: 0.84, color: treeColors[i % treeColors.length] });
      }
    }
  }
  for (const [i, promenade] of layout.promenades.map(segmentData).entries()) {
    const facing = Math.atan2(promenade.dx, promenade.dz);
    for (const side of [-1, 1]) {
      const track = side * promenade.width * 0.19;
      const points = [0.2, 0.4, 0.6, 0.8].map(t => roadPoint(promenade, t * promenade.length, track));
      if (points.every(([x, z]) => canPlace(x, z, 0.63))) sidewalks.push({ points, level: 0.13 });
    }
    const side = i % 2 ? -1 : 1;
    const [x, z] = roadPoint(promenade, 0.52 * promenade.length, side * (promenade.width / 2 - 0.72));
    if (!terraceSpace(x, z) || trees.some(tree => Math.hypot(tree.x - x, tree.z - z) < 2.3)) continue;
    const cafeTerrace = promenade.name === 'Kneza Mihaila' && promenade.length > 28 && i % 3 !== 0;
    const name = cafeTerrace ? 'cafe' : ['bench', 'cafe', 'planter', 'lamp'][i % 4];
    if (name === 'cafe') placeTerrace(x, z, facing + side * Math.PI / 2, 0.13, .82);
    else place(name, x, z, facing + side * Math.PI / 2, 0.13, .95);
    if (name === 'planter') trees.push({
      x, y: terrain.height(x, z) + 0.56, z, yaw: facing, scale: 0.54, color: treeColors[i % treeColors.length],
    });
    if (name === 'cafe' && promenade.name === 'Kneza Mihaila' && promenade.length > 24) {
      const level = terrain.height(x, z) + 0.13;
      addCafeUmbrella(scene, x, level, z, facing);
      const [tx, tz] = roadPoint(promenade, 0.52 * promenade.length + 3.4, side * (promenade.width / 2 - 0.72));
      if (terraceSpace(tx, tz) && !trees.some(tree => Math.hypot(tree.x - tx, tree.z - tz) < 2.1)) {
        placeTerrace(tx, tz, facing, 0.13, 0.79);
        addCafeUmbrella(scene, tx, terrain.height(tx, tz) + 0.13, tz, facing + 0.17);
      }
    }
  }
  plantParkTrees(map, terrain, trees, treeColors, canPlace, academicPark);
  const fortressSign = dressFortressPaths(scene, terrain, layout.promenades, trees, spots, canPlace, place, sidewalks);
  const parkBoundary = academicPark ? landscapeAcademicPark(scene, map, academicPark, terrain, trees, canPlace, place, sidewalks, plants) : [];

  // The broad pavement opposite the museum leaves room for two outdoor tables.
  for (const [x, z, yaw] of [[166.1, 57.2, 0.88], [161.5, 52.3, 0.51]]) {
    if (!canPlace(x, z, 1.32)) continue;
    placeTerrace(x, z, yaw, 0.035, 0.91);
    addCafeUmbrella(scene, x + 0.07, terrain.height(x, z) + 0.035, z + 0.03, yaw);
  }
  for (const [name, positions] of Object.entries(spots)) {
    instanceProps(scene, piecesFor(source[name], modelHeights[name]), positions, name !== 'manhole');
  }
  addStorefronts(scene, storefrontSites);
  addMuseumRailing(scene, terrain.height);

  const solids = [];
  const solidIndex = spatialIndex(24);
  const indexedMargin = 3;
  function addSolid(kind, x, z, radius) {
    const solid = circleCollider(kind, x, z, radius);
    solids.push(solid);
    solidIndex.insert(solid, [[x, z]], radius + indexedMargin);
  }
  for (const [name, radius] of Object.entries(obstacleRadii)) {
    for (const spot of spots[name]) addSolid('street', spot.x, spot.z, radius * spot.scale);
  }
  for (const table of spots.cafe) {
    for (const { x, y, z } of cafeSeats) {
      const seat = cafePoint(table, x, y, z);
      addSolid('street', seat.x, seat.z, .24 * table.scale);
    }
  }
  for (const tree of trees) addSolid('tree', tree.x, tree.z, 0.19 * tree.scale);
  if (fortressSign) addSolid('street', fortressSign.x, fortressSign.z, fortressSign.radius);
  const [a, b] = museumRailing;
  const fence = segmentData({ a, b, length: distance(...a, b), width: 0.09 });
  const rails = [fence, ...parkBoundary].map(section => segmentCollider('street', section, section.width / 2));
  const colliderAt = (x, z, radius) => (radius >= 0 && radius <= indexedMargin ? solidIndex.at(x, z) : solids)
    .find(solid => solid.overlaps(x, z, radius)) ?? rails.find(rail => rail.distance(x, z) < radius);
  const ground = (x, z) => terrain.height(x, z) + layout.groundLevel(x, z);
  addStreetFurniture(scene, roads, layout.promenades, storefrontSites, ground,
    (x, z, radius) => canPlace(x, z, radius) && !colliderAt(x, z, radius + .14), addSolid);
  const free = ([x, z]) => !blocked(x, z, .27) && !colliderAt(x, z, .27);
  const clearLeg = (a, b, pavement = false) => {
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .5);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const point = [THREE.MathUtils.lerp(a[0], b[0], t), THREE.MathUtils.lerp(a[1], b[1], t)];
      if (!free(point) || (pavement && layout.groundLevel(...point) === .17)) return false;
    }
    return true;
  };
  const placedCrossings = [];
  for (const crossing of layout.crossings) {
    const { x, z, dx, dz, width } = crossing;
    if (placedCrossings.some(([px, pz]) => Math.hypot(x - px, z - pz) < 6)) continue;
    const curb = width / 2 + .7;
    for (const shift of [0, .53, -.53]) {
      const point = (along, across) => [x + dx * along - dz * across, z + dz * along + dx * across];
      const from = point(shift, -curb), to = point(shift, curb);
      if (!clearLeg(from, to)) continue;
      const approach = side => [-7.5, 7.5, -4.2, 4.2, -2.15, 2.15].map(offset => point(shift + offset, side * curb))
        .find(candidate => clearLeg(candidate, side < 0 ? from : to, true));
      const a = approach(-1), b = approach(1);
      if (!a || !b) continue;
      sidewalks.push({ points: [a, from, to, b], crossingLeg: 1, pause: 2.0 });
      placedCrossings.push([x, z]);
      break;
    }
  }
  for (const [i, store] of storefrontSites.entries()) {
    if (!store.opening && !store.terrace) continue;
    const { x, z, nx, nz, width = 3 } = store;
    // Pause at a window, leaving the doorstep and the main pedestrian line clear.
    const stop = [x + nx * 1.48 - nz * width * .23, z + nz * 1.48 + nx * width * .23];
    for (const side of [1, -1]) {
      const start = [stop[0] + nz * side * 6.4 + nx * .56, stop[1] - nx * side * 6.4 + nz * .56];
      const bend = [stop[0] + nz * side * 2.4 + nx * .55, stop[1] - nx * side * 2.4 + nz * .55];
      if (!clearLeg(start, bend, true) || !clearLeg(bend, stop, true)) continue;
      sidewalks.push({ points: [start, bend, stop], destination: [x, z], pause: 3.9 + i % 4 * 1.5, window: true });
      break;
    }
  }
  return {
    updateTrees: makeTrees(scene, source.tree, treeCards, linden, trees),
    lightStreet: streetLights(scene, spots.lamp, source.lamp),
    sidewalks, cafes: spots.cafe, colliderAt,
    blocked: (x, z, radius) => Boolean(colliderAt(x, z, radius)),
  };
}
