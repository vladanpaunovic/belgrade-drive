import * as THREE from 'three';
import { addFacade, addLandmark, addMuseumSide, hippedRoof, panelLayer } from './architecture.js';
import { addPhotographedFrontage, addWallRelief, boxRelief, frontageFoundation, photoHeights, photoRoofs, photoSheets, photographicSurface, streetGlazing } from './frontages.js';
import { addCourtyardFacade } from './courtyard-facade.js';
import { signedDistance } from './world-collision.js';
export { signedDistance, polygonCollider, staticColliders } from './world-collision.js';
import { addMonument } from './monument.js';
import { isFortressBuilding, isThroughGate } from './fortress.js';
import { asphaltProfile, lawnSurface, pavementSurface, roadPaint, roadSurface, stripeUV } from './road-surface.js';
import { curbTrees, roadBed } from './road-bed.js';
import { drawRoadCorner, roadCorners } from './road-corners.js';
import { distressAttributeScale, roadDistressSites } from './road-distress.js';
import { aroundOpening } from './facade-openings.js';
import { locateStorefronts } from './storefront-layout.js';
import { spatialIndex } from './spatial-index.js';

const wallColors = ['#e9dbc2', '#d9c1a8', '#e0d2b6', '#c6c8c0', '#c9beb0', '#dfb69e', '#e0dbc9', '#c2ccd0'];
const roofColors = ['#b18171', '#b58776', '#928782', '#b29685', '#aa776c', '#a49a94'];
const windowColors = ['#37444a', '#485559', '#3e4c55', '#534942', '#66655a'];
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function batch(tile = 0, elevation, horizontalTexture = false, indexedQuads = false, surfaceDetail = false) {
  const positions = [];
  const colors = [];
  const uv = [];
  const detail = surfaceDetail ? [] : undefined;
  const paving = surfaceDetail ? [] : undefined;
  const indices = indexedQuads ? [] : null;
  function emit(a, b, c, color, surfaceUV) {
    if (indices) {
      const first = positions.length/3;
      indices.push(first,first+1,first+2);
    }
    if (elevation) {
      for (const [x, y, z] of [a, b, c]) positions.push(x, y + elevation(x, z), z);
    } else positions.push(a[0],a[1],a[2], b[0],b[1],b[2], c[0],c[1],c[2]);
    const {r,g,b:blue} = color;
    colors.push(r,g,blue, r,g,blue, r,g,blue);
    if (surfaceUV) {
      surfaceUV(a,uv,detail,paving);
      surfaceUV(b,uv,detail,paving);
      surfaceUV(c,uv,detail,paving);
    } else if (tile) {
      const horizontal = horizontalTexture || elevation || (a[1] === b[1] && b[1] === c[1]);
      const spanX = Math.max(a[0], b[0], c[0]) - Math.min(a[0], b[0], c[0]);
      const spanZ = Math.max(a[2], b[2], c[2]) - Math.min(a[2], b[2], c[2]);
      const uAxis = horizontal || spanX >= spanZ ? 0 : 2;
      const vAxis = horizontal ? 2 : 1;
      uv.push(a[uAxis]/tile,a[vAxis]/tile, b[uAxis]/tile,b[vAxis]/tile, c[uAxis]/tile,c[vAxis]/tile);
    }
    if (detail && detail.length < positions.length/3*4) detail.push(0,0,0,0, 0,0,0,0, 0,0,0,0);
    if (paving && paving.length < positions.length/3*4) paving.push(128,128,0,128, 128,128,0,128, 128,128,0,128);
  }

  function tri(a, b, c, color, surfaceUV) {
    if (elevation) {
      const ab = Math.hypot(a[0] - b[0], a[2] - b[2]);
      const bc = Math.hypot(b[0] - c[0], b[2] - c[2]);
      const ca = Math.hypot(c[0] - a[0], c[2] - a[2]);
      const longest = Math.max(ab, bc, ca);
      if (longest > 10) {
        if (longest === bc) [a, b, c] = [b, c, a];
        else if (longest === ca) [a, b, c] = [c, a, b];
        const middle = a.map((value, i) => (value + b[i]) / 2);
        tri(a, middle, c, color, surfaceUV);
        tri(middle, b, c, color, surfaceUV);
        return;
      }
    }
    emit(a, b, c, color, surfaceUV);
  }

  return {
    tri,
    quad(a, b, c, d, color, surfaceUV) {
      if (indices && !elevation && !tile) {
        const first = positions.length/3;
        indices.push(first,first+1,first+2,first,first+2,first+3);
        positions.push(...a,...b,...c,...d);
        for (let i=0;i<4;i++) colors.push(color.r,color.g,color.b);
        return;
      }
      tri(a, b, c, color, surfaceUV);
      tri(a, c, d, color, surfaceUV);
    },
    addTo(scene, material, { shadow = false } = {}) {
      if (!positions.length) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      if (tile) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      if (detail) {
        const packed = Int16Array.from(detail,value=>Math.round(value*distressAttributeScale));
        geometry.setAttribute('surfaceDetail',new THREE.BufferAttribute(packed,4));
        geometry.setAttribute('pavingRun',new THREE.Uint8BufferAttribute(paving,4));
      }
      if (indices) geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      scene.add(mesh);
    },
  };
}

function fill(layer, ring, y, color) {
  const vertices = ring.map(([x, z]) => new THREE.Vector2(x, z));
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(vertices, [])) {
    layer.tri([ring[a][0], y, ring[a][1]], [ring[c][0], y, ring[c][1]], [ring[b][0], y, ring[b][1]], color);
  }
}

function ribbons(layer, points, width, y, color, lateral = 0, surfaceUV) {
  const clean = points.filter((p, i) => !i || distance(p, points[i - 1]) > 0.01);
  if (clean.length < 2) return;
  const normals = clean.slice(1).map(([x, z], i) => {
    const [px, pz] = clean[i];
    const length = Math.hypot(x - px, z - pz);
    return [-(z - pz) / length, (x - px) / length];
  });
  const pairs = clean.map(([x, z], i) => {
    const a = normals[Math.max(i - 1, 0)];
    const b = normals[Math.min(i, normals.length - 1)];
    let nx = (a[0] + b[0]) / 2;
    let nz = (a[1] + b[1]) / 2;
    const dot = nx * b[0] + nz * b[1];
    if (dot < 0.28) [nx, nz] = b;
    const miter = 1 / Math.max(0.5, nx * b[0] + nz * b[1]);
    const left = (lateral + width / 2) * miter;
    const right = (lateral - width / 2) * miter;
    return [[x + nx * left, y, z + nz * left], [x + nx * right, y, z + nz * right]];
  });
  for (let i = 1; i < pairs.length; i++) {
    const corners = [pairs[i - 1][0], pairs[i - 1][1], pairs[i][1], pairs[i][0]];
    layer.quad(...corners,color,surfaceUV?.(corners));
  }
}

function wallContactLayer(elevation) {
  const positions = [];
  const colors = [];
  return {
    add(plane, length) {
      const steps = Math.ceil(length / 4);
      const groundPoint = (along, across) => {
        const [x, , z] = plane(along, 0, across);
        return [x, elevation(x, z) + 0.265, z];
      };
      for (let step = 0; step < steps; step++) {
        const a = length * step / steps;
        const b = length * (step + 1) / steps;
        const corners = [groundPoint(a, 0.02), groundPoint(b, 0.02), groundPoint(b, 1.07), groundPoint(a, 1.07)];
        for (const corner of [0, 1, 2, 0, 2, 3]) {
          positions.push(...corners[corner]);
          colors.push(1, 1, 1, corner < 2 ? 0.35 : 0);
        }
      }
    },
    addTo(scene) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
      const material = new THREE.MeshBasicMaterial({
        color: '#211b17', vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      });
      scene.add(new THREE.Mesh(geometry, material));
    },
  };
}

function addBuilding({ shells: shell, roofing, facades: details, glazing, relief, panels }, building, elevation, facesStreet, contact, storefronts) {
  const { points, id, landmark, modern } = building;
  const mappedRoof = photoRoofs.get(id) ?? building.roof;
  const buildingHeight = photoHeights.get(id) ?? building.height;
  const wall = new THREE.Color(landmark === 'museum' ? '#b9ab92' : landmark === 'theatre' ? '#e7ddc4' : wallColors[id % wallColors.length]);
  const roof = new THREE.Color(roofColors[(id * 7 + Math.floor(id / 17)) % roofColors.length]);
  const window = new THREE.Color(windowColors[Math.floor(id / 13) % windowColors.length]);
  const trim = wall.clone().lerp(new THREE.Color('#ede7d5'), 0.48);
  const base = wall.clone().lerp(new THREE.Color('#726b61'), 0.55);
  const orientation = THREE.ShapeUtils.isClockWise(points.map(p => new THREE.Vector2(...p))) ? 1 : -1;
  const lowest = Math.min(...points.map(p => elevation(...p)));
  const highest = Math.max(...points.map(p => elevation(...p)));
  // Entrances use the grade along their own elevation. The DEM includes roof
  // and courtyard heights on some blocks, which can lift street façades.
  const foundation = frontageFoundation(building, elevation) ?? (lowest + highest) / 2;
  const roofline = foundation + buildingHeight;
  const heritage = !modern && (landmark === 'museum' || landmark === 'rectorate' || id % 7 < 5);
  const hipped = mappedRoof ? ['hipped', 'gabled', 'pyramidal', 'half-hipped', 'mansard'].includes(mappedRoof)
    : !landmark && heritage && buildingHeight >= 8 && buildingHeight < 23;
  if (hipped) {
    const faces = THREE.ShapeUtils.triangulateShape(points.map(p => new THREE.Vector2(...p)), []);
    hippedRoof(roofing, points, faces, roofline, Math.min(4.4, buildingHeight * 0.23), roof);
  } else {
    fill(roofing, points, roofline, roof);
  }
  const x = points.reduce((sum, point) => sum + point[0], 0) / points.length;
  const z = points.reduce((sum, point) => sum + point[1], 0) / points.length;
  if (buildingHeight > 9 && !landmark && signedDistance(x, z, points) < -1.6) {
    const roofBase = roofline + (hipped ? Math.min(4.4, buildingHeight * 0.23) * 0.44 : -0.04);
    const chimney = (along, y, depth) => [x + along, roofBase + y, z + depth];
    const roofUnit = new THREE.Color(hipped ? '#8d7565' : '#827e73');
    const unitWidth = hipped ? 0.7 : 1.55;
    boxRelief(relief, chimney, -unitWidth / 2, unitWidth / 2, 0, hipped ? 0.91 : 0.66, -0.38, 0.38, roofUnit);
    boxRelief(relief, chimney, -unitWidth / 2 - 0.06, unitWidth / 2 + 0.06, hipped ? 0.88 : 0.63,
      hipped ? 1.01 : 0.75, -0.43, 0.43, roofUnit.clone().multiplyScalar(0.83));
  }
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const length = distance(a, b);
    if (length < 0.05) continue;
    const dx = (b[0] - a[0]) / length;
    const dz = (b[1] - a[1]) / length;
    const ground = elevation((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    const height = roofline - ground;
    const shop = storefronts?.get(i);
    const opening = shop && { ...shop, bottom: shop.bottom - ground, top: shop.top - ground };
    const plane = (along, y, lift = 0) => [
      a[0] + dx * along - dz * lift * orientation,
      y + ground,
      a[1] + dz * along + dx * lift * orientation,
    ];
    const face = (layer, left, right, bottom, top, color, lift = 0) =>
      aroundOpening(left, right, bottom, top, opening, (l, r, low, high) =>
        layer.quad(plane(l, low, lift), plane(r, low, lift), plane(r, high, lift), plane(l, high, lift), color));

    const streetFacing = length >= 4.5 && facesStreet((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -dz * orientation, dx * orientation);
    face(shell, 0, length, lowest - ground - 0.25, height, wall);
    if (streetFacing) contact.add(plane, length);
    if (addPhotographedFrontage(panels, relief, {
      id, edge: i, a, b, height, buildingHeight, length, plane, orientation,
    })) continue;
    if (id === 90624665 && addCourtyardFacade({ relief, glazing, facades: details }, { a, b, plane, length, height, opening })) continue;
    if (height < 5 || length < 1.5) continue;
    face(shell, 0, length, 0.12, 0.61, base, 0.038);
    face(details, 0, length, height - 0.21, height + 0.08, trim, 0.17);
    if (landmark === 'museum') {
      const vasina = a[0] > 124 && b[0] > 124 && a[1] < 85 && b[1] < 85 && dx * dz > 0.1;
      const entrance = vasina && a[0] === 162.2 && a[1] === 79;
      addMuseumSide({ plane, length, height, orientation, panels, trim: details, vasina, entrance });
      continue;
    }
    if (id === 393491067 && i === 2) {
      const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
      panels.mural.add(plane, length * 0.2, length * 0.7, 2.5, 16.9, uv, orientation < 0, 0.09);
      continue;
    }
    if (height >= 7.5 && length >= 2.7) {
      addFacade(heritage ? panels.heritage : panels.modern, {
        plane, height, length, id, edge: i, orientation, heritage, streetFacing, relief, stone: trim, opening,
      });
      addWallRelief(relief, { plane, length, height, stone: trim, base, heritage, id, streetFacing, opening });
      continue;
    }
    const columns = Math.min(25, Math.floor(length / (landmark ? 3.5 : 3)));
    const floors = Math.min(13, Math.max(1, Math.round((height - 1) / 3.18)));
    const storefront = id % 4 <= 1 && length > 7 && !landmark;
    for (let floor = 0; floor < floors; floor++) {
      const y = 0.9 + floor * ((height - 1) / floors);
      if (y + 1.7 >= height - 0.5) continue;
      if (floor === 1 || landmark) {
        face(details, 0, length, y - 0.47, y - 0.28, trim, 0.105);
      }
      for (let column = 0; column < columns; column++) {
        const x = (column + 0.5) * length / columns;
        const shop = storefront && floor === 0;
        const half = shop ? 1.05 : floor === 0 ? 0.66 : 0.49 + id % 3 * 0.08;
        const bottom = shop ? 0.29 : y;
        const top = shop ? 2.64 : y + (landmark ? 1.95 : 1.58);
        if (streetFacing) {
          const left = x - half;
          const right = x + half;
          const jamb = trim.clone().lerp(wall, 0.48);
          const lip = shop ? 0.23 : 0.27;
          boxRelief(relief, plane, left - 0.095, left, bottom - 0.08, top + 0.1, 0, lip, jamb);
          boxRelief(relief, plane, right, right + 0.095, bottom - 0.08, top + 0.1, 0, lip, jamb);
          boxRelief(relief, plane, left, right, top, top + 0.10, 0, lip, jamb);
          boxRelief(relief, plane, left - 0.12, right + 0.12, bottom - 0.085, bottom, 0, lip + 0.08, trim);
          face(glazing, left, right, bottom, top, window, 0.037);
        } else {
          face(details, x - half - 0.1, x + half + 0.1, bottom - 0.1, top + 0.13, trim, 0.059);
          face(glazing, x - half, x + half, bottom, top, window, 0.073);
        }
        face(details, x - 0.021, x + 0.021, bottom, top, trim, 0.087);
        if (landmark || shop) face(details, x - half, x + half, top - 0.42, top - 0.38, trim, 0.087);
        if (floor === 0 && shop) {
          const fascia = new THREE.Color(id % 3 === 0 ? '#2e4541' : id % 3 === 1 ? '#56443a' : '#686e57');
          face(details, x - half - 0.22, x + half + 0.22, top + 0.22, top + 0.54, fascia, 0.11);
          if (column === 0) {
            details.quad(
              plane(x - half - 0.22, top + 0.28, 0.13), plane(x + half + 0.22, top + 0.28, 0.13),
              plane(x + half + 0.22, top - 0.07, 0.91), plane(x - half - 0.22, top - 0.07, 0.91), fascia,
            );
          }
        }
      }
    }
  }

  if (landmark) addLandmark(panels, building, elevation, shell, roofing, details);
}

function addStreetSigns(scene, elevation) {
  const poleMaterial = new THREE.MeshStandardMaterial({ color: '#646b69', metalness: 0.5, roughness: 0.7 });
  const signs = [
    { name: 'Васе Чарапића', latin: 'Vase Čarapića', x: 140, z: 25, angle: 0.7 },
    { name: 'Студентски трг', latin: 'Studentski trg', x: -44, z: -167, angle: 0.65 },
    { name: 'Узун Миркова', latin: 'Uzun Mirkova', x: -147, z: -247, angle: 0.65 },
  ];
  for (const { name, latin, x, z, angle } of signs) {
    const ground = elevation(x, z);
    const canvas = document.createElement('canvas');
    canvas.width = 448;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#224878';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#dadde1';
    ctx.strokeRect(7, 7, canvas.width - 14, canvas.height - 14);
    ctx.fillStyle = '#f8f7ee';
    ctx.textAlign = 'center';
    ctx.font = 'bold 38px sans-serif';
    ctx.fillText(name, 224, 54);
    ctx.font = '29px sans-serif';
    ctx.fillText(latin, 224, 98);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.045, 2.95, 8), poleMaterial);
    pole.position.set(x, ground + 1.48, z);
    pole.castShadow = true;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.38), new THREE.MeshStandardMaterial({
      map, side: THREE.DoubleSide, roughness: 0.65,
    }));
    sign.position.set(x, ground + 2.8, z + 0.065);
    sign.rotation.y = angle;
    scene.add(pole, sign);
  }
}

function addPaving(paving, setts, streets, markings, paint, map) {
  const pavement = new THREE.Color('#bab9ae');
  const sidewalk = new THREE.Color('#c4beb0');
  const asphalt = new THREE.Color('#d7d6d2');
  const path = new THREE.Color('#c0b6a4');
  const stonePath = new THREE.Color('#cdc8c0');
  const promenadeSlabs = new THREE.Color('#a9a49d');
  const pavingBorder = new THREE.Color('#9d9992');
  const centerLine = new THREE.Color('#b8b5a7');
  const crosswalk = new THREE.Color('#c7c5b5');
  const curbstones = ['#a9a397', '#8d8980', '#b2aa99', '#9d978a'].map(color => new THREE.Color(color));
  const grout = new THREE.Color('#645f57');
  const drain = new THREE.Color('#343432');
  const drainBars = new THREE.Color('#6e6961');
  const segments = [];
  const promenades = [];
  const posts = [];
  const crossings = [];
  const stoneStreetNames = new Set(['Kneza Mihaila', 'Čika Ljubina', 'Zmaj Jovina', 'Uskočko sokače', 'Akademski plato']);

  for (const plaza of map.plazas) fill(paving, plaza, 0.09, pavement);
  for (const { points, width, surface, name, fortWalk } of map.roads) {
    if (surface === 'asphalt') continue;
    if (fortWalk || name === 'Kalemegdan veliki') {
      ribbons(paving, points, width + 1.05, 0.12, pavingBorder);
      ribbons(setts, points, width, 0.13, stonePath);
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        const length = distance(a, b);
        if (length >= 0.1) promenades.push({ a, b, length, width, name: 'Kalemegdan veliki' });
      }
    } else if (stoneStreetNames.has(name)) {
      const mainPromenade = name === 'Kneza Mihaila' && points.some((point, i) => i && distance(points[i - 1], point) >= 15);
      const pavedWidth = mainPromenade ? width + 4.5 : width;
      if (mainPromenade) {
        ribbons(paving, points, pavedWidth, 0.122, promenadeSlabs);
        ribbons(setts, points, pavedWidth - 2.9, 0.13, stonePath);
        for (const side of [-1, 1]) {
          ribbons(paving, points, 0.22, 0.136, pavingBorder, side * (pavedWidth / 2 - 1.43));
        }
      } else ribbons(setts, points, pavedWidth, 0.13, stonePath);
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        const length = distance(a, b);
        if (length >= 15) promenades.push({ a, b, length, width: pavedWidth, name });
      }
    } else {
      ribbons(paving, points, width, 0.10, path);
    }
  }

  for (const { points, width, surface, marked, name, oneWay, lanes, concrete } of map.roads) {
    if (surface !== 'asphalt') continue;
    let offset = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const length = distance(a, b);
      if (!length) continue;
      segments.push({ a, b, width, length, name, marked, oneWay, lanes, form:(concrete ?? 0)<<7,
        index:i, along:offset, dx:(b[0]-a[0])/length, dz:(b[1]-a[1])/length });
      offset += length;
    }
  }
  const {corners,junctions,bends} = roadCorners(segments,()=>true,()=>false);
  const tramStreets = new Set(['Bulevar vojvode Bojovića','Cara Dušana','Karađorđeva','Pariska','Zeleni venac']);
  const trunks = curbTrees(segments,map.trees);
  for (const road of segments) {
    const {a,b,width,length,marked,index:i,dx,dz} = road;
    const bed = road.bed = roadBed(road,bends.get(road),junctions,4.5,trunks.get(road),tramStreets.has(road.name));
    if (width < 6) continue;
    const along = d => [a[0]+dx*d-dz*bed.lateral(d,0), a[1]+dz*d+dx*bed.lateral(d,0)];
    if (width >= 8 || marked) {
      for (let mark = Math.floor((road.along-5)/10)*10+5; mark < road.along+length; mark += 10) {
        const start = Math.max(0,mark-road.along), end = Math.min(length,mark+3.2-road.along);
        if (end > start) ribbons(paint,[along(start),along(end)],.13,.199,centerLine,0,stripeUV);
      }
    }
    if (length > 18) {
      for (const sign of [-1, 1]) {
        const edge = width / 2 + 0.06;
        const offset = (d, lateral, y) => {
          const side = bed.lateral(d,sign*lateral);
          return [a[0]+dx*d-dz*side, y, a[1]+dz*d+dx*side];
        };
        const start = 2.3;
        const end = length - 2.3;
        const top = 0.26;
        for (let strip = 0; strip < bed.steps; strip++) {
          const left = Math.max(start,length*strip/bed.steps), right = Math.min(end,length*(strip+1)/bed.steps);
          if (right <= left) continue;
          paving.quad(offset(left, edge + 0.19, top - 0.01), offset(right, edge + 0.19, top - 0.01),
            offset(right, edge + 1.8, top - 0.01), offset(left, edge + 1.8, top - 0.01), sidewalk);
          markings.quad(offset(left, edge, top - 0.012), offset(right, edge, top - 0.012),
            offset(right, edge + 0.19, top - 0.012), offset(left, edge + 0.19, top - 0.012), grout);
        }
        const stones = Math.ceil((end - start) / 1.18);
        for (let stone = 0; stone < stones; stone++) {
          const left = THREE.MathUtils.lerp(start, end, stone / stones) + 0.012;
          const right = THREE.MathUtils.lerp(start, end, (stone + 1) / stones) - 0.012;
          const seed = Math.sin((a[0]+left)*17.1 + (a[1]+sign)*43.9)*43758.5453;
          const variation = seed-Math.floor(seed);
          const level = top + (variation-.5)*.035;
          const lip = edge + (variation-.5)*.047;
          const color = curbstones[Math.floor(variation*curbstones.length)];
          paving.quad(offset(left,lip,level), offset(right,lip,level),
            offset(right,edge+.19,top), offset(left,edge+.19,top), color);
          markings.quad(offset(left,lip,.16), offset(right,lip,.16),
            offset(right,lip,level), offset(left,lip,level), color);
        }
        if ((i + sign) % 2 === 0 || length > 36) {
          const middle = length * (sign > 0 ? 0.25 : 0.72);
          const grate = (from, to, near, far, y, color) => markings.quad(
            offset(middle + from, edge + near, y), offset(middle + to, edge + near, y),
            offset(middle + to, edge + far, y), offset(middle + from, edge + far, y), color);
          grate(-0.32, 0.32, -0.35, -0.015, 0.185, drain);
          for (let d = -0.27; d < 0.29; d += 0.09) grate(d, d + 0.034, -0.325, -0.036, 0.188, drainBars);
        }
      }
    }
    if (length > 34) {
      const angle = Math.atan2(b[0] - a[0], b[1] - a[1]);
      for (let d = 15; d < length - 12; d += 32) posts.push([...along(d), angle, width]);
    }
  }
  const clear = (x,z) => !map.crossings.some(([cx,cz])=>Math.hypot(x-cx,z-cz)<5.5);
  for (const road of segments) {
    const {a,dx,dz,width,length,bed} = road;
    const half = width/2;
    const point = (d,side,y) => {
      const lateral = bed.lateral(d,side);
      return [a[0]+dx*d-dz*lateral, y, a[1]+dz*d+dx*lateral];
    };
    const sites = tramStreets.has(road.name) ? [] : roadDistressSites(road,{clear,junctions});
    const profile = asphaltProfile(road,junctions);
    for (let i=0; i<bed.steps; i++) {
      const t0 = i/bed.steps, t1 = (i+1)/bed.steps, start = length*t0, end = length*t1;
      paving.quad(point(start,-half-1.8,.115),point(start,half+1.8,.115),
        point(end,half+1.8,.115),point(end,-half-1.8,.115),sidewalk);
      const site = sites.find(site=>site.from < t1 && site.to > t0);
      streets.quad(point(start,-half,.17),point(start,half,.17),point(end,half,.17),point(end,-half,.17),
        asphalt,site ? asphaltProfile(road,junctions,{site}) : profile);
    }
  }
  for (const corner of corners) {
    const uv = asphaltProfile(corner.a.road,junctions,{edge:false});
    drawRoadCorner(corner,(x,z)=>[x,.17,z],(a,b,c)=>streets.tri(a,b,c,asphalt,uv));
    if (!corner.outer) continue;
    const rim = corner.rim.map(([x,z])=>{
      const scale = 1+1.8/Math.hypot(x,z);
      return [x*scale,z*scale];
    });
    drawRoadCorner({...corner,rim},(x,z)=>[x,.115,z],(a,b,c)=>paving.tri(a,b,c,sidewalk));
  }
  for (const [x, z] of map.crossings) {
    let closest;
    let nearest = 3;
    for (const segment of segments) {
      if (segment.width < 6) continue;
      const { a, b, length } = segment;
      const dx = (b[0] - a[0]) / length;
      const dz = (b[1] - a[1]) / length;
      const along = THREE.MathUtils.clamp((x - a[0]) * dx + (z - a[1]) * dz, 0, length);
      const gap = Math.hypot(x - a[0] - along * dx, z - a[1] - along * dz);
      if (gap < nearest) {
        const left = segment.bed.lateral(along,-segment.width/2), right = segment.bed.lateral(along,segment.width/2);
        const center = (left+right)/2;
        closest = { dx, dz, width:right-left, x:a[0]+along*dx-dz*center, z:a[1]+along*dz+dx*center };
        nearest = gap;
      }
    }
    if (!closest) continue;
    crossings.push(closest);
    const half = closest.width / 2 - 0.45;
    for (let side = -half; side < half; side += 0.72) {
      const ox = closest.x - closest.dz * side;
      const oz = closest.z + closest.dx * side;
      ribbons(paint, [
        [ox - closest.dx * 1.28, oz - closest.dz * 1.28],
        [ox + closest.dx * 1.28, oz + closest.dz * 1.28],
      ], 0.42, 0.209, crosswalk,0,stripeUV);
    }
  }
  return { posts, segments, promenades, crossings };
}

function visibleStreetWalls(layout) {
  const size = 28;
  const cells = new Map();
  for (const segment of [...layout.segments, ...layout.promenades]) {
    const { a, b, width, length, name } = segment;
    if (!name || width < 4.8) continue;
    const reach = width / 2 + 8;
    const road = { a, length, reach, dx: (b[0] - a[0]) / length, dz: (b[1] - a[1]) / length };
    for (let x = Math.floor((Math.min(a[0], b[0]) - reach) / size); x <= Math.floor((Math.max(a[0], b[0]) + reach) / size); x++) {
      for (let z = Math.floor((Math.min(a[1], b[1]) - reach) / size); z <= Math.floor((Math.max(a[1], b[1]) + reach) / size); z++) {
        const key = `${x},${z}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(road);
      }
    }
  }
  return (x, z, nx, nz) => (cells.get(`${Math.floor(x / size)},${Math.floor(z / size)}`) ?? [])
    .some(({ a, length, reach, dx, dz }) => {
      const along = THREE.MathUtils.clamp((x - a[0]) * dx + (z - a[1]) * dz, 0, length);
      const px = a[0] + dx * along - x;
      const pz = a[1] + dz * along - z;
      const gap = Math.hypot(px, pz);
      return gap < reach && px * nx + pz * nz > gap * 0.62;
    });
}

function groundLevels(map, layout) {
  const surface = [];
  for (const { points, width, surface: kind } of map.roads) {
    if (kind === 'asphalt') continue;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const length = distance(a, b);
      if (length) surface.push({ a, b, length, width, level: 0.10 });
    }
  }
  const roads = [...layout.segments.map(road => ({
    ...road, width: road.width + 3.6, asphalt: road.width / 2, level: 0.115,
  })), ...layout.promenades.map(path => ({ ...path, level: 0.13 })), ...surface]
    .map(({ a, b, length, width, level, asphalt, bed }) => ({
      a, b, length, half: width / 2, level, asphalt, bed,
      dx: (b[0] - a[0]) / length, dz: (b[1] - a[1]) / length,
    }));
  const roadIndex = spatialIndex(32);
  for (const road of roads) roadIndex.insert(road, [road.a, road.b], road.half + 1);
  const greens = map.greens.map(ring => {
    const xs = ring.map(([x]) => x);
    const zs = ring.map(([, z]) => z);
    return { ring, west: Math.min(...xs), east: Math.max(...xs), north: Math.min(...zs), south: Math.max(...zs) };
  });
  return (x, z) => {
    let level = 0;
    let onRoad = false;
    for (const { a, b, length, half, level: base, asphalt, bed, dx, dz } of roadIndex.at(x, z)) {
      const reach = half + (bed ? 1 : 0);
      if (x < Math.min(a[0], b[0]) - reach || x > Math.max(a[0], b[0]) + reach ||
          z < Math.min(a[1], b[1]) - reach || z > Math.max(a[1], b[1]) + reach) continue;
      const along = (x - a[0]) * dx + (z - a[1]) * dz;
      if (along < 0 || along > length) continue;
      const side = (z - a[1])*dx - (x - a[0])*dz;
      const edgeShift = bed ? bed.lateral(along,side < 0 ? -half : half) - (side < 0 ? -half : half) : 0;
      const across = Math.abs(side-edgeShift);
      if (across > half) continue;
      if (asphalt && across <= asphalt) onRoad = true;
      if (asphalt && across > asphalt && length > 18 && along > 2.3 && along < length - 2.3) level = 0.25;
      else level = Math.max(base, level);
    }
    if (onRoad) return 0.17;
    if (level) return level;
    if (map.plazas.some(ring => signedDistance(x, z, ring) < 0)) return 0.09;
    return greens.some(({ ring, west, east, north, south }) =>
      x > west && x < east && z > north && z < south && signedDistance(x, z, ring) < 0) ? 0.055 : 0;
  };
}

function addOverheadWires(scene, roads, elevation) {
  const positions = [];
  function point(a, b, t, offset, sag = 0) {
    const length = distance(a, b);
    const x = THREE.MathUtils.lerp(a[0], b[0], t) - (b[1] - a[1]) * offset / length;
    const z = THREE.MathUtils.lerp(a[1], b[1], t) + (b[0] - a[0]) * offset / length;
    return [x, elevation(x, z) + 5.9 - sag, z];
  }
  for (const { points, trolley, width } of roads) {
    if (!trolley) continue;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const length = distance(a, b);
      if (length < 0.2) continue;
      const brackets = Math.max(1, Math.ceil(length / 28));
      for (let span = 0; span < brackets; span++) {
        const start = span / brackets;
        const end = (span + 1) / brackets;
        for (const offset of [-1.89, -1.52, 1.52, 1.89]) {
          for (let sample = 0; sample < 7; sample++) {
            const v = sample / 7;
            const w = (sample + 1) / 7;
            positions.push(
              ...point(a, b, THREE.MathUtils.lerp(start, end, v), offset, Math.sin(Math.PI * v) * 0.20),
              ...point(a, b, THREE.MathUtils.lerp(start, end, w), offset, Math.sin(Math.PI * w) * 0.20),
            );
          }
        }
        if (length > 10) positions.push(...point(a, b, start, -width / 2 - 1.6), ...point(a, b, start, width / 2 + 1.6));
      }
    }
  }
  if (!positions.length) return;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  scene.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: '#44443c', transparent: true, opacity: 0.75 })));
}

export function buildCity(scene, map, textures, terrain, wetness) {
  const elevation = terrain.height;
  const material = (map, properties = {}) =>
    new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, map, ...properties });
  const walls = material(textures.stucco, {
    roughness: 0.91, normalMap: textures.stuccoNormal, normalScale: new THREE.Vector2(0.31, 0.31),
  });
  const roofs = material(textures.tiles, { roughness: 0.88 });
  const trim = material(null, { roughness: 0.78 });
  const glass = streetGlazing(material(null, { roughness: 0.29, metalness: 0.39, envMapIntensity: 0.97 }));
  const pavingMaterial = pavementSurface(material(textures.paving, {
    roughness: 0.94, normalMap: textures.pavingNormal, normalScale: new THREE.Vector2(0.7, 0.7),
  }), wetness);
  const settMaterial = pavementSurface(material(textures.setts, {
    roughness: 0.89, normalMap: textures.settsNormal, normalScale: new THREE.Vector2(0.7, 0.7),
  }), wetness);
  const tarmac = roadSurface(textures, wetness, 5.3);
  const grass = lawnSurface(material(textures.grass, { roughness: 0.98 }));
  const paintedLines = roadPaint(material(null, { roughness: 0.98 }),textures.crosswalkWear);
  const photos = Object.fromEntries(['heritage', 'modern', 'museum', 'museumVasina', 'mural', 'theatre', 'rectorate', 'photographed', ...photoSheets.map(sheet => sheet.key)].map(name =>
    [name, photographicSurface(material(textures[name], { roughness: 0.96 }))]));
  scene.add(terrain.mesh(textures.paving, textures.pavingNormal, map.bounds));

  const greens = batch(5, elevation);
  const paving = batch(2.45, elevation);
  const setts = batch(1.15, elevation);
  const streets = batch(5.3, elevation, false, false, true);
  const markings = batch(0, elevation);
  const paint = batch(1, elevation);
  const parks = ['#adba9a', '#b6b9a1', '#a4b49b'].map(hex => new THREE.Color(hex));
  map.greens.forEach((ring, i) => fill(greens, ring, 0.055 + i * 0.00015, parks[i % parks.length]));
  const layout = addPaving(paving, setts, streets, markings, paint, map);
  const groundLevel = groundLevels(map, layout);
  const storefronts = locateStorefronts(map.buildings, (x, z) => elevation(x, z) + groundLevel(x, z));
  const openings = new Map();
  for (const { building, edge, opening } of storefronts) {
    if (!opening) continue;
    if (!openings.has(building)) openings.set(building, new Map());
    openings.get(building).set(edge, opening);
  }
  const facesStreet = visibleStreetWalls(layout);
  greens.addTo(scene, grass);
  paving.addTo(scene, pavingMaterial);
  setts.addTo(scene, settMaterial);
  streets.addTo(scene, tarmac);
  markings.addTo(scene, trim);
  paint.addTo(scene, paintedLines);
  addStreetSigns(scene, elevation);
  addOverheadWires(scene, map.roads, elevation);
  addMonument(scene, map.monument, terrain);

  const blocks = new Map();
  const contact = wallContactLayer(elevation);
  for (const building of map.buildings) {
    if (isFortressBuilding(building)) continue;
    const [x, z] = building.points[0];
    const key = `${Math.floor(x / 100)},${Math.floor(z / 100)}`;
    if (!blocks.has(key)) {
      blocks.set(key, {
        shells: batch(5.5), roofing: batch(3.4, null, true), facades: batch(), glazing: batch(), relief: batch(),
        panels: Object.fromEntries(Object.keys(photos).map(name => [name, panelLayer()])),
      });
    }
    addBuilding(blocks.get(key), building, elevation, facesStreet, contact, openings.get(building.id));
  }
  for (const { shells, roofing, facades, glazing, relief, panels } of blocks.values()) {
    shells.addTo(scene, walls, { shadow: true });
    roofing.addTo(scene, roofs, { shadow: true });
    facades.addTo(scene, trim);
    glazing.addTo(scene, glass);
    relief.addTo(scene, trim, { shadow: true });
    for (const [name, layer] of Object.entries(panels)) layer.render(scene, photos[name]);
  }
  contact.addTo(scene);
  return { ...layout, groundLevel, storefronts };
}
