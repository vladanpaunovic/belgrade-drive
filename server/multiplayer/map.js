import { furnitureFootprints } from '../../src/street-fixtures.js';
import { barrierFootprints, realmBarriers, realmStreet } from '../../src/realm-barriers.js';
import { parkedColliders } from '../../src/parked-cars.js';
import { readCurbLanes, tileParking, travelEdges } from '../../src/curb-lanes.js';
import { usceSolids } from '../../src/usce-blocks.js';
import { readFileSync } from 'node:fs';
import { circleCollider, vehicleCollider } from '../../src/collision-shapes.js';
import { cityHeight, cityRaster, elevationGrid } from '../../src/elevation.js';
import { polygonCollider, signedDistance, staticColliders } from '../../src/world-collision.js';
import { massingGround, streamedBuildings } from '../../src/building-massing.js';

const root = new URL('../../public/data/', import.meta.url);
const read = file => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
const decode = points => points.map(([x,z]) => [x / 2,z / 2]);
const meters = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const [clamp, sin, cos] = [(x,a,b)=>Math.max(a,Math.min(b,x)), Math.sin, Math.cos];

function index(size) {
  const cells = new Map();
  return {
    add(object, points, margin = 0) {
      const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
      const left = Math.floor((Math.min(...xs)-margin)/size), right = Math.floor((Math.max(...xs)+margin)/size);
      const top = Math.floor((Math.min(...zs)-margin)/size), bottom = Math.floor((Math.max(...zs)+margin)/size);
      for (let x = left; x <= right; x++) for (let z = top; z <= bottom; z++) {
        const key = `${x},${z}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(object);
      }
    },
    at(x,z) { return cells.get(`${Math.floor(x/size)},${Math.floor(z/size)}`) ?? []; },
  };
}

function addRoads(roads, bridges, points, width, name, heights, foot, layer, lanes, curbLanes, id) {
  for (let i = 1; i < points.length; i++) {
    const [x,z] = points[i-1], [bX,bZ] = points[i];
    const length = Math.hypot(bX-x,bZ-z);
    if (length < .2) continue;
    const dx = (bX-x)/length, dz = (bZ-z)/length;
    const ends = [points[i-1],points[i]];
    const road = { x,z,dx,dz,length,width,name,bridge:heights.length > 0,foot,layer,lanes,a:ends[0],b:ends[1] };
    const section = curbLanes?.get(id+':'+(i-1));
    if (section) road.curbLanes = section;
    roads.add(road,ends,130);
    if (road.bridge && !foot) {
      road.grade = (heights[i] - heights[i - 1]) / length;
      bridges.add(road,ends,width/2+1);
    }
  }
}

function buildTile(raw, key, left, top, size, step) {
  const solids = index(32), roads = index(160), water = index(120), bridges = index(48);
  const height = cityRaster(raw.height,step,size,left,top);
  const furniture = index(32);
  for (const feature of realmStreet(raw.street,key)) for (const ring of furnitureFootprints(feature)) {
    furniture.add(polygonCollider(ring,'street'),ring,4);
  }
  for (const ring of barrierFootprints(realmBarriers(raw.realm?.barriers,key) ?? [])) {
    furniture.add(polygonCollider(ring,'street'),ring,4);
  }
  for (const {ring,collider} of parkedColliders(tileParking(raw,key))) furniture.add(collider,ring,4);
  for (const ring of usceSolids(left,top,size)) solids.add(polygonCollider(ring,'street'),ring,4);
  for (const [, , points] of streamedBuildings(raw)) {
    const ring = decode(points);
    solids.add(polygonCollider(ring), ring, 4);
  }
  for (const {outer,collider} of massingGround(raw)) solids.add(collider,outer,4);
  for (const shape of raw.water) {
    const rings = shape.map(decode);
    water.add({ kind:'street', distance:(x,z)=>rings.reduce((gap,ring,i) =>
      Math.max(gap, signedDistance(x,z,ring) * (i ? -1 : 1)), -Infinity) }, rings[0], 3);
  }
  const curbLanes = readCurbLanes(key);
  for (const [id,[width,mode,name,layer,points,heights,lanes]] of raw.roads.entries()) {
    if (mode === 0 || mode === 1) addRoads(roads, bridges, decode(points), width, name, heights, mode !== 0, layer, lanes,
      curbLanes,id);
  }
  return { furniture, solids, roads, bridges, water, height, inside:raw.inside };
}

export const roadDistance = (road,x,z) => {
  const along = clamp((x-road.x)*road.dx+(z-road.z)*road.dz,0,road.length);
  return Math.hypot(x-road.x-road.dx*along,z-road.z-road.dz*along);
};

export function createCityCollision() {
  const center = read('stari-grad.json');
  const centerHeight = elevationGrid(read('elevation.json'));
  const manifest = read('city/manifest.json');
  const central = staticColliders(center);
  const trees = index(32);
  for (const point of center.trees) trees.add(circleCollider('tree', ...point, .22), [point], 3);
  const tiles = new Map();
  const listed = new Set(manifest.tiles);
  const size = manifest.tileSize;
  const boundary = manifest.coverage.map(shape => shape.map(decode));
  const boundaryCollider = { kind:'street', distance:()=>-.1 };
  const keyAt = (x,z) => `${Math.floor(x/size)}_${Math.floor(z/size)}`;
  function tile(x,z) {
    const key = keyAt(x,z);
    if (!listed.has(key)) return;
    if (!tiles.has(key)) tiles.set(key, buildTile(read(`city/${key}.json`),key,Math.floor(x/size)*size,Math.floor(z/size)*size,size,manifest.step));
    return tiles.get(key);
  }
  const [west,east,north,south] = center.bounds;
  const inCenter = (x,z) => x >= west && x <= east && z >= north && z <= south;
  const roadsAt = (x,z) => tile(x,z)?.roads.at(x,z) ?? [];
  const heightAt = (x,z) => cityHeight(centerHeight,tile(x,z)?.height,center.bounds,x,z);

  function gradeAt(x,z,heading) {
    const dx = sin(heading), dz = cos(heading);
    let bridge, nearest = Infinity;
    for (const road of tile(x,z)?.bridges.at(x,z) ?? []) {
      const gap = roadDistance(road,x,z);
      if (gap <= road.width/2+.22 && gap < nearest) {
        bridge = road;
        nearest = gap;
      }
    }
    if (bridge) return bridge.grade * (bridge.dx * dx + bridge.dz * dz);
    const span = 2.5;
    return (heightAt(x+dx*span,z+dz*span) - heightAt(x-dx*span,z-dz*span)) / (2*span);
  }

  function collide(x,z,radius) {
    const current = tile(x,z);
    if (!current) return boundaryCollider;
    const found = central(x,z,radius) ?? trees.at(x,z).find(collider=>collider.overlaps(x,z,radius));
    if (found) return found;
    // A shelter can straddle a tile boundary. Its source record lives in the tile of its centre.
    const reach = radius+3.5;
    const i = Math.floor(x/size), j = Math.floor(z/size);
    for (let col=Math.floor((x-reach)/size);col<=Math.floor((x+reach)/size);col++) {
      for (let row=Math.floor((z-reach)/size);row<=Math.floor((z+reach)/size);row++) {
        const entry = col===i && row===j ? current : tile(col*size,row*size);
        const hit = entry?.furniture.at(x,z).find(shape=>shape.distance(x,z)<radius);
        if (hit) return hit;
      }
    }
    if (inCenter(x,z)) return;
    if (!current.inside && !boundary.some(([outer,...holes]) => signedDistance(x,z,outer) <= 0 &&
      holes.every(ring=>signedDistance(x,z,ring) >= 0))) return boundaryCollider;
    if (current.water.at(x,z).length && roadsAt(x,z).some(road=>road.bridge &&
      roadDistance(road,x,z) + radius <= road.width/2 + .15)) return;
    const solid = current.solids.at(x,z).find(shape=>shape.distance(x,z)<radius);
    return solid ?? current.water.at(x,z).find(shape=>shape.distance(x,z)<-.05);
  }

  function spawnNear(x,z,onFoot,occupied,maxGap = 75) {
    const options = [];
    const roads = new Set(roadsAt(x,z));
    if (maxGap>80) {
      for(let dx=-maxGap;dx<=maxGap;dx+=75) for(let dz=-maxGap;dz<=maxGap;dz+=75) {
        for(const road of roadsAt(x+dx,z+dz)) roads.add(road);
      }
    }
    const offsets=[0,1.5,-1.5,3,-3,5,-5,7,-7,10,-10,13,-13,20,-20,28,-28,37,-37,49,-49,63,-63,78,-78];
    for (const road of roads) {
      if (road.bridge || (!onFoot && (road.foot || road.width < 4.6 || road.width > 14))) continue;
      const margin = onFoot ? 1 : 1.9;
      if (road.length < margin*2) continue;
      const base = clamp((x-road.x)*road.dx+(z-road.z)*road.dz,margin,road.length-margin);
      for (const ahead of offsets) {
        const t = clamp(base+ahead,margin,road.length-margin);
        for (const side of [-1,1]) {
          const edges = road.curbLanes && !onFoot ? travelEdges(road,t) : [-road.width/2,road.width/2];
          const edge = side > 0 ? -edges[0] : -edges[1];
          const offset = road.foot ? 0 : edge+side*(onFoot ? .85 : -.98);
          const point = { x:road.x+road.dx*t+road.dz*offset, z:road.z+road.dz*t-road.dx*offset,
            heading:Math.atan2(road.dx*side,road.dz*side) };
          const distance = Math.hypot(x-point.x,z-point.z);
          if (distance <= maxGap) options.push({ point, distance:distance + (onFoot && road.foot ? -4 : 0) });
        }
      }
    }
    options.sort((a,b)=>a.distance-b.distance);
    return options.find(({point})=>canPlace(point,onFoot,occupied))?.point;
  }

  function canPlace(point,onFoot,occupied) {
    const radius = onFoot ? .45 : .83;
    const probes = onFoot ? [0] : [-1.15,0,1.15];
    return probes.every(offset=>{
      const x=point.x+sin(point.heading)*offset, z=point.z+cos(point.heading)*offset;
      return !collide(x,z,radius) && !occupied(x,z,radius);
    });
  }
  return { collide, spawnNear, canPlace, roadsAt, gradeAt, manifest, center,
    inhabited(x,z) {
      const buildings=new Set();
      // A few actual nearby buildings are required even on a named through road.
      for (let dx=-64;dx<=64;dx+=32) for (let dz=-64;dz<=64;dz+=32) {
        for (const shape of tile(x+dx,z+dz)?.solids.at(x+dx,z+dz)??[]) {
          if (shape.kind!=='building' || shape.distance(x,z)>65) continue;
          buildings.add(shape);
          if (buildings.size>=3) return true;
        }
      }
      return false;
    },
    dispatchRoads(x,z) {
      const segments=new Map();
      for (let dx=-480;dx<=480;dx+=160) for (let dz=-480;dz<=480;dz+=160) {
        for (const road of roadsAt(x+dx,z+dz)) {
          if (road.foot || road.bridge) continue;
          segments.set(`${road.a}:${road.b}`,road);
        }
      }
      return [...segments.values()].map(road=>({...road,mode:0}));
    },
    prewarm(x,z) {
      for (const dx of [-330,0,330]) for (const dz of [-330,0,330]) tile(x+dx,z+dz);
    },
  };
}

export function bodyCollider(body, width, length) {
  const rotation = { get y() { return body.heading; } };
  return vehicleCollider('vehicle', { position: body, rotation }, width, length);
}
export { meters };
