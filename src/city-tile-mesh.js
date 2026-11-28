import * as THREE from 'three';
import { drapePolygon } from './terrain-paint.js';
import { addStreetMeshes, stopSignMaterial } from './city-street-mesh.js';
import { addRealmSurfaces } from './public-realm-mesh.js';
import { hippedRoof, panelLayer } from './architecture.js';
import { batch, signedDistance } from './city.js';
import { roadSurface } from './road-surface.js';
import { facadeBatch, facadeLayout, facadeMaterial, facadeProfile, streetFront } from './streamed-facades.js';
import { boxRelief } from './frontages.js';
import { addCropSurface, groundCover, woodlandTrees } from './land-cover.js';
import { addWoodland, woodlandMaterial } from './woodland.js';

const { lerp } = THREE.MathUtils;
const color = hex => new THREE.Color(hex);
const wallColors = ['#ded7c6', '#d2c6b7', '#dfc5af', '#cbd0cd', '#ccc9bb', '#d7bba3', '#e0dbcd'].map(color);
const roofColors = ['#a16c58', '#a87562', '#8b7165', '#7c776f', '#9a6951'].map(color);
const grassColors = ['#a1a990', '#a6ad90', '#94a786'].map(color);
const forest = color('#849b7c');
const roadColor = color('#b5b3ad');
const pathColor = color('#aba696');
const dirtColor = color('#a99b80');
const concrete = color('#9a9b95');
const curb = color('#89857a');
const canopy = color('#777169');
const stoneSill = color('#b7ab97');
const verge = color('#ada491');
const railColor = color('#747e82');
const white = color('#d5d1c1');

export function cityMaterials(textures, wetness) {
  const material = (map, properties = {}) =>
    new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, map, ...properties });
  const fields = material(textures.grass, { roughness: 1 });
  fields.onBeforeCompile = addCropSurface;
  return {
    stopText: stopSignMaterial(),
    grass: material(textures.grass, { roughness: 1 }),
    fields,
    walls: material(textures.stucco, { roughness: 0.94 }),
    roofs: material(textures.tiles, { roughness: 0.92 }),
    cityFacade: facadeMaterial(textures.cityFacade),
    asphalt: roadSurface(textures, wetness),
    paths: material(textures.paving, { roughness: 0.95 }),
    setts: material(textures.setts, { roughness: 0.96 }),
    fortressStone: material(textures.fortressStone, { roughness: 0.96 }),
    details: material(null, { roughness: 0.83 }),
    water: material(null, { color: '#527d85', roughness: 0.31, metalness: 0.19, envMapIntensity: 0.5 }),
    get woodland() {
      const canopyMaterial = woodlandMaterial();
      Object.defineProperty(this, 'woodland', { value: canopyMaterial });
      return canopyMaterial;
    },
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

function terrainMesh(group, tile, height, materials, core, step, size) {
  const { left, top } = tile;
  const [west, east, north, south] = core;
  const cover = groundCover(tile, size);
  const axis = (start, cuts) => {
    const grid = Array.from({ length: size / step + 1 }, (_,i) => start + i * step);
    const edges = cuts.filter(edge => edge > start && edge < start + size);
    return [...new Set([...grid,...edges])].sort((a,b) => a-b);
  };
  // Stari Grad has its own finer terrain. Cut the streamed surface at its exact perimeter.
  const xs = axis(left,[west,east]);
  const zs = axis(top,[north,south]);
  const positions = [], uv = [], colors = [], crops = [], indices = [];
  for (const z of zs) {
    for (const x of xs) {
      const y = height(x, z);
      positions.push(x, y - 0.065, z);
      uv.push(x / 11, z / 11);
      const inPark = tile.parkIndex.at(x,z).some(rings => signedDistance(x,z,rings[0]) < 0 &&
        rings.slice(1).every(ring => signedDistance(x,z,ring) >= 0));
      const base = grassColors[Number(tile.buildings.length > 350) + Number(y > 95)];
      const land = inPark ? undefined : cover?.(x,z,base);
      const shade = inPark ? forest : land?.shade ?? base;
      colors.push(shade.r, shade.g, shade.b);
      if (cover) crops.push(land?.crop ?? 0);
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
  const hasCrops = crops.some(value => value > 0);
  if (hasCrops) elevation.setAttribute('cropCover', new THREE.Float32BufferAttribute(crops, 1));
  elevation.setIndex(indices);
  elevation.computeVertexNormals();
  const mesh = new THREE.Mesh(elevation, hasCrops ? materials.fields : materials.grass);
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

export function buildingMeshes(group, {buildings,roadIndex}, height, materials, hasLandmark) {
  const wall = batch(5.5);
  const roof = batch(3, undefined, true);
  const facades = facadeBatch();
  const reliefCells = new Set();
  let usce;
  for (const building of buildings) {
    const {ring,meters,style,finish,form,landmark} = building;
    if (landmark && hasLandmark(landmark)) continue;
    const [x, z] = ring[0];
    const seed = ((x*2047) ^ Math.imul(z*2047,1664525)) >>> 0;
    const heights = ring.map(point => height(...point));
    const bottom = Math.min(...heights) - 0.3;
    const shade = finish?.[0] ? color(finish[0]) : wallColors[seed % wallColors.length];
    const signedArea = ring.reduce((sum,a,i)=>{
      const b = ring[(i+1)%ring.length];
      return sum + a[0]*b[1]-a[1]*b[0];
    },0)/2;
    const area = Math.abs(signedArea);
    const profile = facadeProfile(building,x,z,area,seed);
    const mappedRoof = (form >> 3) & 7;
    const lowRise = profile.family <= 1 && meters < 11;
    const inferredHip = lowRise && ring.length >= 5 && ring.length <= 6 && area >= 45 && area < 130;
    const pitched = style < 4 && (mappedRoof > 0 ? mappedRoof !== 4 : Boolean(style & 2) || inferredHip);
    const shape = !pitched ? 0 : mappedRoof || (seed % 3 === 0 ? 2 : 1);
    const simpleRoof = shape && ring.length === 4;
    const compoundRoof = (mappedRoof || inferredHip) && shape && !simpleRoof && ring.length <= 10 && area < 220;
    const roofRise = simpleRoof || compoundRoof ? Math.min(3.8,meters*.42,Math.sqrt(area)*.28) : 0;
    const eaves = (Math.max(...heights) + bottom) / 2 + meters - (form & 64 ? roofRise : 0);
    const apex = eaves + roofRise;
    const tiles = finish?.[1] ? color(finish[1]) : pitched ? roofColors[seed % roofColors.length] : concrete;
    const normal = signedArea > 0 ? -1 : 1;
    let hasRelief = false;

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
        usce.add(face,0,1,bottom,eaves,[[left,.003],[right,.003],[right,.997],[left,.997]],signedArea>0);
        if (style===6 && length>60 && (a[0]+b[0])/2 > -1610) {
          const offset = normal*.09;
          const sign = (u,y) => [a[0]+dx*u-dz/length*offset,y,a[1]+dz*u+dx/length*offset];
          usce.add(sign,.5-7/length,.5+7/length,eaves-5,eaves-1.5,
            [[.751,.004],[.999,.004],[.999,.996],[.751,.996]],signedArea>0);
        }
        continue;
      }
      const street = length >= 3 && profile.family !== 7 &&
        streetFront(roadIndex,(a[0]+b[0])/2,(a[1]+b[1])/2,-dz/length*normal,dx/length*normal);
      const use = form & 7;
      const phase = (seed + i*5)%17;
      const layout = facadeLayout(length,profile.family,phase,street,use);
      const gradeA = heights[i], gradeB = heights[(i+1)%ring.length];
      facades.add(a,b,bottom,eaves,gradeA,gradeB,profile,layout,phase,signedArea>0);
      if (!street || hasRelief || length < 4.5 || meters < 4) continue;
      const front = (u,y,lift) => [a[0]+dx*u-dz/length*lift*normal,y,a[1]+dz*u+dx/length*lift*normal];
      const floorHeight = (eaves - (gradeA+gradeB)/2) / profile.levels;
      if (use === 3 && length >= 6) {
        const y = (gradeA+gradeB)/2 + floorHeight*.82;
        if (Math.abs(gradeA-gradeB) < .5 && phase % 3 !== 0) {
          boxRelief(wall,front,.06,.94,y-.13,y+.07,0,.46,canopy);
        }
        hasRelief = true;
      } else if (lowRise && Math.abs(gradeA-gradeB) < .65) {
        // Spread modeled relief along a street while bounding the payload in dense tiles.
        const cell = `${Math.floor((a[0]+b[0])/144)},${Math.floor((a[1]+b[1])/144)}`;
        if (reliefCells.has(cell)) continue;
        reliefCells.add(cell);
        const {bays,door} = layout;
        const u = fraction => (door + fraction) / bays;
        const grade = lerp(gradeA,gradeB,u(.75));
        const groundY = ratio => lerp(grade,eaves,ratio/profile.levels);
        // Align the modeled pieces to the door in both baked ground-floor variants.
        boxRelief(wall,front,u(.595),u(.92),groundY(.018),groundY(.065),0,.22,stoneSill);
        boxRelief(wall,front,u(.595),u(.92),groundY(.79),groundY(.835),0,.17,stoneSill);
        if (roofRise > 0 || profile.family === 1 || phase % 3 === 0) {
          boxRelief(wall,front,.01,.99,eaves-.19,eaves-.045,0,roofRise > 0 ? .24 : .13,
            roofRise > 0 ? tiles : shade);
        }
        hasRelief = true;
      }
    }

    if (simpleRoof) {
      const vertices = ring.map(([x,z]) => [x,eaves,z]);
      const edge = (i, j) => Math.hypot(ring[i][0]-ring[j][0], ring[i][1]-ring[j][1]);
      const first = edge(0,1) > edge(1,2) ? 0 : 1;
      const [a,b,c,d] = Array.from({length:4}, (_,i) => vertices[(i+first)%4]);
      if (shape === 5) {
        const highC = [c[0],apex,c[2]], highD = [d[0],apex,d[2]];
        roof.quad(a,b,highC,highD,tiles);
        wall.tri(b,c,highC,shade);
        wall.tri(d,a,highD,shade);
        wall.quad(c,d,highD,highC,shade);
      } else {
        const center = (a,b) => [lerp(a[0],b[0],.5),apex,lerp(a[2],b[2],.5)];
        const west = center(a,d), east = center(b,c);
        if (shape === 3) {
          const peak = center(west,east);
          for (let i=0;i<4;i++) roof.tri(vertices[i],vertices[(i+1)%4],peak,tiles);
        } else {
          const ridge = (from,to) => [lerp(from[0],to[0],.23),apex,lerp(from[2],to[2],.23)];
          const left = shape === 2 ? ridge(west,east) : west;
          const right = shape === 2 ? ridge(east,west) : east;
          roof.quad(a,b,right,left,tiles);
          roof.quad(c,d,left,right,tiles);
          const ends = shape === 2 ? roof : wall;
          const cap = shape === 2 ? tiles : shade;
          ends.tri(d,a,left,cap);
          ends.tri(b,c,right,cap);
        }
      }
    } else if (compoundRoof) {
      const faces = THREE.ShapeUtils.triangulateShape(ring.map(p=>new THREE.Vector2(...p)),[]);
      hippedRoof(roof,ring,faces,eaves,roofRise,tiles);
    } else {
      fill(roof,[ring],eaves,tiles);
    }
  }
  wall.addTo(group, materials.walls, { shadow: true });
  roof.addTo(group, materials.roofs, { shadow: true });
  facades.render(group,materials.cityFacade);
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

function walkWidth(tile, road, side) {
  const {a,b,dx,dz,form,width,name} = road;
  const mapped = (form >> (side < 0 ? 0 : 2)) & 3;
  if (mapped === 1) return width >= 7 ? 2.15 : 1.5;
  if (mapped === 2 || form & 64 || !name || width < 5.4) return 0;
  const x = (a[0]+b[0])/2, z = (a[1]+b[1])/2;
  const half = width/2;
  const nx = -dz*side, nz = dx*side;
  const px = x + nx*(half+4), pz = z + nz*(half+4);
  const frontage = tile.buildingIndex.at(px,pz).some(building => building.kind !== 'street' && building.distance(px,pz) < 5);
  if (!frontage) return 0;
  const separated = tile.roadIndex.at(x,z).some(path => {
    if (path.mode !== 1 || path.startY !== undefined || Math.abs(dx*path.dx+dz*path.dz) < .81) return false;
    const t = THREE.MathUtils.clamp((x-path.a[0])*path.dx+(z-path.a[1])*path.dz,0,path.length);
    const ox = path.a[0]+t*path.dx-x, oz = path.a[1]+t*path.dz-z;
    const lateral = ox*nx+oz*nz;
    return lateral > half+.8 && lateral < half+7 && Math.abs(ox*dx+oz*dz)<3;
  });
  return separated ? 0 : width >= 7.3 ? 1.75 : 1.25;
}

function roadMeshes(group, tile, height, materials, core, step) {
  const asphalt = batch(5);
  const paths = batch(3);
  const setts = batch(2);
  const details = batch();
  for (const road of tile.segments) {
    const { a, b, width, lanes, along, length, dx, dz, mode, layer, form, startY, endY } = road;
    const over = startY !== undefined;
    const paving = (form >> 4) & 3;
    const surface = paving === 1 ? setts : mode === 0 && !paving ? asphalt : paths;
    const shade = surface === asphalt ? roadColor : mode === 2 ? dirtColor : pathColor;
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
    const pieces = outsidePieces(a,b,core);
    if (!pieces.length) continue;
    const left = mode === 0 && !over ? walkWidth(tile,road,-1) : 0;
    const right = mode === 0 && !over ? walkWidth(tile,road,1) : 0;
    const shoulder = mode === 0 && !over && road.name && width >= 4.7 && width <= 6.2 && !paving;
    const edgeWidth = shoulder ? .44 : 0;
    for (const [from,to] of pieces) {
      const steps = Math.max(1, Math.ceil((to-from)*length/9));
      for (let i = 1; i <= steps; i++) {
        const first = lerp(from,to,(i-1)/steps), last = lerp(from,to,i/steps);
        if (left || right || edgeWidth) {
          ribbon(paths,first,last,-half-(left || edgeWidth),half+(right || edgeWidth),-.045,left || right ? pathColor : verge);
        }
        ribbon(surface,first,last,-half,half,0,shade);
        if (left) ribbon(details,first,last,-half-.16,-half,-.012,curb);
        if (right) ribbon(details,first,last,half,half+.16,-.012,curb);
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
      if (mode !== 0 || paving || width < 7.3) continue;
      for (let d = from * length + 1; d + 2.8 < to*length; d += 10) {
        const first = d / length, last = (d+2.8) / length;
        ribbon(details,first,last,-.061,.061,.014,white);
      }
    }
  }
  paths.addTo(group, materials.paths);
  asphalt.addTo(group, materials.asphalt);
  setts.addTo(group, materials.setts);
  details.addTo(group, materials.details);
}

function tileTrees(group, tile, height, tree, core, size) {
  const [geometry, side, front] = tree;
  const [west, east, north, south] = core;
  const positions = [...tile.trees];
  const used = new Set(tile.trees.map(([x,z])=>`${Math.round(x/3)},${Math.round(z/3)}`));
  for (const [x,z] of tile.treeRows) {
    const key = `${Math.round(x/3)},${Math.round(z/3)}`;
    if (used.has(key) || tile.buildingIndex.at(x,z).some(b=>b.distance(x,z)<.8)) continue;
    const road = tile.roadIndex.at(x,z).some(s => {
      if (s.startY !== undefined) return false;
      const t = THREE.MathUtils.clamp((x-s.a[0])*s.dx+(z-s.a[1])*s.dz,0,s.length);
      return Math.hypot(x-s.a[0]-s.dx*t,z-s.a[1]-s.dz*t)<s.width/2+.55;
    });
    if (!road) {
      used.add(key);
      positions.push([x,z]);
    }
  }
  for (const [ring, ...holes] of tile.parks) {
    const xs = ring.map(point => point[0]), zs = ring.map(point => point[1]);
    const minX = Math.max(tile.left, Math.min(...xs)), maxX = Math.max(...xs);
    const minZ = Math.max(tile.top, Math.min(...zs)), maxZ = Math.max(...zs);
    for (let z = minZ + 17; z < maxZ; z += 32) {
      for (let x = minX + 16; x < maxX; x += 31) {
        const px = x + Math.sin(z*13.63+x*0.51)*10;
        const pz = z + Math.cos(x*2.44+z*3.27)*10;
        if (signedDistance(px,pz,ring) < -4 && holes.every(hole => signedDistance(px,pz,hole) >= 4)) {
          positions.push([px,pz]);
        }
      }
    }
  }
  for (const [x,z,shrub] of tile.realm.planting ?? []) positions.push([x,z,shrub ? 2 : 1]);
  for (const [x,z] of woodlandTrees(tile,size)) positions.push([x,z,3]);
  const filtered = positions.filter(([x,z]) => x < west || x > east || z < north || z > south);
  if (!filtered.length) return;
  const billboards = [new THREE.InstancedMesh(geometry, side, filtered.length),new THREE.InstancedMesh(geometry, front, filtered.length)];
  const matrix = new THREE.Object3D();
  for (const [index,[x,z,yard]] of filtered.entries()) {
    const hash = Math.sin(x * 12.79 + z * 16.3);
    const scale = yard === 3 ? lerp(6.8,13.2,hash * .5 + .5) :
      lerp(yard ? 3.25 : 4.6, yard ? 6.2 : 10.5,hash * .5 + .5);
    if (yard === 2) matrix.scale.set(2.25 + hash*.34, 1.72 + hash*.28, 1);
    else matrix.scale.set(scale * (yard === 3 ? .92 : .82),scale,scale);
    matrix.position.set(x,height(x,z)+(yard === 2 ? -.42 : .04),z);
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
  terrainMesh(group, tile, height, materials, core, step, size);
  const water = batch();
  for (const { rings, level } of tile.water) fill(water,rings,level,white);
  water.addTo(group, materials.water);
  buildingMeshes(group, tile, height, materials, hasLandmark);
  roadMeshes(group, tile, height, materials, core, step);
  addRealmSurfaces(group,tile.realm.surfaces ?? [],height,materials,step);
  addStreetMeshes(group,tile.street,height,materials,step,tile.realm.barriers);
  tileTrees(group, tile, height, materials.tree, core, size);
  addWoodland(group, tile, height, size, materials);
  return group;
}
