import * as THREE from 'three';
import { drapePolygon } from './terrain-paint.js';
import { addStreetMeshes, stopSignMaterial } from './city-street-mesh.js';
import { panelLayer } from './architecture.js';
import { batch, signedDistance } from './city.js';
import { roadSurface } from './road-surface.js';

const { lerp } = THREE.MathUtils;
const color = hex => new THREE.Color(hex);
const wallColors = ['#ded7c6', '#d2c6b7', '#dfc5af', '#cbd0cd', '#ccc9bb', '#d7bba3', '#e0dbcd'].map(color);
const roofColors = ['#a16c58', '#a87562', '#8b7165', '#7c776f', '#9a6951'].map(color);
const grassColors = ['#9aa28b', '#a4a282', '#8b9d83'].map(color);
const forest = color('#849b7c');
const roadColor = color('#b5b3ad');
const pathColor = color('#aba696');
const dirtColor = color('#a99b80');
const concrete = color('#9a9b95');
const railColor = color('#747e82');
const white = color('#d5d1c1');

export function cityMaterials(textures, wetness) {
  const material = (map, properties = {}) =>
    new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, map, ...properties });
  return {
    stopText: stopSignMaterial(),
    grass: material(textures.grass, { roughness: 1 }),
    walls: material(textures.stucco, { roughness: 0.94 }),
    roofs: material(textures.tiles, { roughness: 0.92 }),
    modern: material(textures.modern, { roughness: 0.89 }),
    heritage: material(textures.heritage, { roughness: 0.94 }),
    asphalt: roadSurface(textures, wetness),
    paths: material(textures.paving, { roughness: 0.95 }),
    setts: material(textures.setts, { roughness: 0.96 }),
    fortressStone: material(textures.fortressStone, { roughness: 0.96 }),
    details: material(null, { roughness: 0.83 }),
    water: material(null, { color: '#527d85', roughness: 0.31, metalness: 0.19, envMapIntensity: 0.5 }),
    get usceGlass() {
      const map = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/landmarks/usce-fronts.webp`);
      map.colorSpace = THREE.SRGBColorSpace;
      const glass = material(map, {roughness:.32,metalness:.28});
      Object.defineProperty(this,'usceGlass',{value:glass});
      return glass;
    },
    tree: [
      new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
      new THREE.MeshLambertMaterial({ map: textures.treeSide, side: THREE.DoubleSide, alphaTest: 0.48 }),
      new THREE.MeshLambertMaterial({ map: textures.treeFront, side: THREE.DoubleSide, alphaTest: 0.48 }),
    ],
  };
}

function terrainMesh(group, tile, height, material, core, step, size) {
  const { left, top } = tile;
  const [west, east, north, south] = core;
  const axis = (start, cuts) => {
    const grid = Array.from({ length: size / step + 1 }, (_,i) => start + i * step);
    const edges = cuts.filter(edge => edge > start && edge < start + size);
    return [...new Set([...grid,...edges])].sort((a,b) => a-b);
  };
  // Stari Grad has its own finer terrain. Cut the streamed surface at its exact perimeter.
  const xs = axis(left,[west,east]);
  const zs = axis(top,[north,south]);
  const positions = [], uv = [], colors = [], indices = [];
  for (const z of zs) {
    for (const x of xs) {
      const y = height(x, z);
      positions.push(x, y - 0.065, z);
      uv.push(x / 11, z / 11);
      const inPark = tile.parkIndex.at(x,z).some(rings => signedDistance(x,z,rings[0]) < 0 &&
        rings.slice(1).every(ring => signedDistance(x,z,ring) >= 0));
      const shade = inPark ? forest : grassColors[Number(tile.buildings.length > 350) + Number(y > 95)];
      colors.push(shade.r, shade.g, shade.b);
    }
  }
  for (let row = 0; row < zs.length-1; row++) {
    for (let col = 0; col < xs.length-1; col++) {
      if (xs[col]>=west && xs[col+1]<=east && zs[row]>=north && zs[row+1]<=south) continue;
      const a = row * xs.length + col, b = a + xs.length;
      indices.push(a,b,a+1,b,b+1,a+1);
    }
  }
  const elevation = new THREE.BufferGeometry();
  elevation.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  elevation.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  elevation.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  elevation.setIndex(indices);
  elevation.computeVertexNormals();
  const mesh = new THREE.Mesh(elevation, material);
  mesh.receiveShadow = true;
  group.add(mesh);
}

function fill(layer, rings, y, shade) {
  const vectors = rings.map(ring => ring.map(([x, z]) => new THREE.Vector2(x, z)));
  const flattened = rings.flat();
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(vectors[0], vectors.slice(1))) {
    const point = index => [flattened[index][0], y, flattened[index][1]];
    layer.tri(point(a), point(c), point(b), shade);
  }
}

function buildingMeshes(group, buildings, height, materials) {
  const wall = batch(5.5);
  const roof = batch(3, undefined, true);
  const facades = [panelLayer(), panelLayer()];
  let usce;
  for (const { ring, meters, style, finish } of buildings) {
    const [x, z] = ring[0];
    const seed = Math.abs(Math.floor(x * 7.3 + z * 3.9));
    const heights = ring.map(point => height(...point));
    const bottom = Math.min(...heights) - 0.3;
    const eaves = (Math.max(...heights) + bottom) / 2 + meters;
    const shade = finish?.[0] ? color(finish[0]) : wallColors[seed % wallColors.length];
    const tiles = finish?.[1] ? color(finish[1]) : roofColors[seed % roofColors.length];
    const tint = finish?.[0] ? shade.clone().lerp(white,.48) : 1;
    const appearance = style & 1;
    const pitch = style < 4 && (style & 2) && ring.length === 4;
    const apex = pitch ? eaves + Math.min(3.2, meters * 0.45) : eaves;
    const area = ring.reduce((sum,a,i)=>{
      const b = ring[(i+1)%ring.length];
      return sum + a[0]*b[1]-a[1]*b[0];
    },0);

    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      if (length < 0.25) continue;
      const face = (u, y) => [a[0] + dx * u, y, a[1] + dz * u];
      if (style >= 4 && style <= 6) {
        usce ??= panelLayer();
        // Two tower elevations and two shopping-centre elevations share one atlas.
        const section = style-4;
        const left = (section+.003)/4, right = (section+.997)/4;
        usce.add(face,0,1,bottom,eaves,[[left,.003],[right,.003],[right,.997],[left,.997]],area>0);
        if (style===6 && length>60 && (a[0]+b[0])/2 > -1610) {
          const offset = (area>0 ? -1 : 1)*.09;
          const sign = (u,y) => [a[0]+dx*u-dz/length*offset,y,a[1]+dz*u+dx/length*offset];
          usce.add(sign,.5-7/length,.5+7/length,eaves-5,eaves-1.5,
            [[.751,.004],[.999,.004],[.999,.996],[.751,.996]],area>0);
        }
        continue;
      }
      wall.quad(face(0, bottom), face(1, bottom), face(1, eaves), face(0, eaves), shade);
      if (meters < 4.7 || length < 4.8) continue;

      const tile = (seed + i) % 6;
      const column = tile % 3 / 3;
      const v0 = (tile < 3 ? 0.5 : 0) + 0.009;
      const v1 = (tile < 3 ? 1 : 0.5) - 0.009;
      const uv = [[column+0.008,v0],[column+0.325,v0],[column+0.325,v1],[column+0.008,v1]];
      const rows = Math.max(1, Math.round(meters / 12));
      const bays = Math.max(1, Math.round(length / 17));
      const outward = (u, y, inset) => [a[0] + dx*u - dz/length*inset, y, a[1] + dz*u + dx/length*inset];
      const base = Math.max(bottom, Math.min(heights[i], heights[(i+1)%ring.length])) + 0.12;
      for (let bay = 0; bay < bays; bay++) {
        for (let row = 0; row < rows; row++) {
          facades[appearance].add((u,y,lift) => outward(u,y,area <= 0 ? lift : -lift),
            bay/bays,(bay+1)/bays,lerp(base,eaves,row/rows),lerp(base,eaves,(row+1)/rows),uv,area > 0,0.035,tint);
        }
      }
    }

    if (pitch) {
      const vertices = ring.map(([x,z]) => [x,eaves,z]);
      const edge = (i, j) => Math.hypot(ring[i][0]-ring[j][0], ring[i][1]-ring[j][1]);
      const first = edge(0,1) > edge(1,2) ? 0 : 1;
      const [a,b,c,d] = Array.from({length:4}, (_,i) => vertices[(i+first)%4]);
      const west = [lerp(a[0],d[0],.5),apex,lerp(a[2],d[2],.5)];
      const east = [lerp(b[0],c[0],.5),apex,lerp(b[2],c[2],.5)];
      roof.quad(a,b,east,west,tiles);
      roof.quad(c,d,west,east,tiles);
      wall.tri(d,a,west,shade);
      wall.tri(b,c,east,shade);
    } else {
      fill(roof,[ring],eaves,tiles);
    }
  }
  wall.addTo(group, materials.walls, { shadow: true });
  roof.addTo(group, materials.roofs, { shadow: true });
  facades[0].render(group, materials.heritage);
  facades[1].render(group, materials.modern);
  if (usce) usce.render(group, materials.usceGlass);
}

function outsidePieces(a, b, core) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const [west, east, north, south] = core;
  const cuts = [0, 1];
  for (const t of [(west-a[0])/dx,(east-a[0])/dx,(north-a[1])/dz,(south-a[1])/dz]) {
    if (t > 0 && t < 1) cuts.push(t);
  }
  cuts.sort((p,q) => p-q);
  return cuts.slice(1).flatMap((end,i) => {
    const start = cuts[i];
    if (end - start < 0.00001) return [];
    const mid = (start + end) / 2;
    const x = a[0]+dx*mid, z = a[1]+dz*mid;
    return x < west || x > east || z < north || z > south ? [[start,end]] : [];
  });
}

function roadMeshes(group, roads, height, materials, core, step) {
  const asphalt = batch(5);
  const paths = batch(3);
  const details = batch();
  for (const { a, b, width, lanes, along, length, dx, dz, mode, layer, startY, endY } of roads) {
    const over = startY !== undefined;
    const surface = mode === 0 ? asphalt : paths;
    const shade = mode === 0 ? roadColor : mode === 1 ? pathColor : dirtColor;
    const half = width / 2;
    const point = (t, side, lift = 0) => {
      const x = lerp(a[0], b[0], t) - dz * side;
      const z = lerp(a[1], b[1], t) + dx * side;
      const y = over ? lerp(startY, endY, t) : height(x,z);
      return [x, y + 0.168 + Math.max(0, layer) * 0.006 + lift, z];
    };
    const ribbon = (mesh,t0,t1,left,right,lift,color) => {
      const corners=[point(t0,left,lift),point(t0,right,lift),point(t1,right,lift),point(t1,left,lift)];
      if (over) mesh.quad(...corners,color);
      else drapePolygon(mesh,corners,height,.168+Math.max(0,layer)*.006+lift,color,step);
    };
    for (const [from,to] of outsidePieces(a,b,core)) {
      const steps = Math.max(1, Math.ceil((to-from)*length/9));
      for (let i = 1; i <= steps; i++) {
        const first = lerp(from,to,(i-1)/steps), last = lerp(from,to,i/steps);
        if (mode === 0 && width >= 5.4 && !over) {
          ribbon(paths,first,last,-half-1.15,half+1.15,-.045,pathColor);
        }
        ribbon(surface,first,last,-half,half,0,shade);
        if (over) {
          for (const side of [-half,half]) {
            details.quad(point(first,side,-0.8),point(last,side,-0.8),point(last,side),point(first,side),concrete);
            details.quad(point(first,side,0.15),point(last,side,0.15),point(last,side,0.78),point(first,side,0.78),railColor);
          }
        }
      }
      if (lanes) {
        // Preserve the dash phase around short curved OSM segments.
        for (let lane = 1; lane < lanes; lane++) {
          const side = -half + width * lane / lanes;
          const start = from * length + along, end = to * length + along;
          for (let mark = Math.floor(start/8)*8; mark < end; mark += 8) {
            const t0 = (Math.max(mark,start)-along)/length;
            const t1 = (Math.min(mark+2.5,end)-along)/length;
            if (t1 > t0) ribbon(details,t0,t1,side-.07,side+.07,.021,white);
          }
        }
        continue;
      }
      if (mode !== 0 || width < 7.3) continue;
      for (let d = from * length + 1; d + 2.8 < to*length; d += 10) {
        const first = d / length, last = (d+2.8) / length;
        ribbon(details,first,last,-.061,.061,.014,white);
      }
    }
  }
  paths.addTo(group, materials.paths);
  asphalt.addTo(group, materials.asphalt);
  details.addTo(group, materials.details);
}

function tileTrees(group, tile, height, tree, core) {
  const [geometry, side, front] = tree;
  const [west, east, north, south] = core;
  const positions = [...tile.trees];
  for (const [ring] of tile.parks) {
    const xs = ring.map(point => point[0]), zs = ring.map(point => point[1]);
    const minX = Math.max(tile.left, Math.min(...xs)), maxX = Math.max(...xs);
    const minZ = Math.max(tile.top, Math.min(...zs)), maxZ = Math.max(...zs);
    for (let z = minZ + 17; z < maxZ; z += 32) {
      for (let x = minX + 16; x < maxX; x += 31) {
        const px = x + Math.sin(z*13.63+x*0.51)*10;
        const pz = z + Math.cos(x*2.44+z*3.27)*10;
        if (signedDistance(px,pz,ring) < -4) positions.push([px,pz]);
      }
    }
  }
  const filtered = positions.filter(([x,z]) => x < west || x > east || z < north || z > south);
  if (!filtered.length) return;
  const billboards = [new THREE.InstancedMesh(geometry, side, filtered.length),new THREE.InstancedMesh(geometry, front, filtered.length)];
  const matrix = new THREE.Object3D();
  for (const [index,[x,z]] of filtered.entries()) {
    const hash = Math.sin(x * 12.79 + z * 16.3);
    const scale = lerp(4.6,10.5,hash * .5 + .5);
    matrix.scale.set(scale * .82,scale,scale);
    matrix.position.set(x,height(x,z)+.04,z);
    for (let i = 0; i < 2; i++) {
      matrix.rotation.y = hash * 4.4 + i * Math.PI / 2;
      matrix.updateMatrix();
      billboards[i].setMatrixAt(index,matrix.matrix);
    }
  }
  group.add(...billboards);
}

export function buildCityTile(tile, height, materials, core, step, size, hasLandmark) {
  const group = new THREE.Group();
  group.name = `Belgrade tile ${tile.key}`;
  terrainMesh(group, tile, height, materials.grass, core, step, size);
  const water = batch();
  for (const { rings, level } of tile.water) fill(water,rings,level,white);
  water.addTo(group, materials.water);
  buildingMeshes(group, tile.buildings.filter(({landmark}) => !landmark || !hasLandmark(landmark)), height, materials);
  roadMeshes(group, tile.segments, height, materials, core, step);
  addStreetMeshes(group,tile.street,height,materials,step);
  tileTrees(group, tile, height, materials.tree, core);
  return group;
}
