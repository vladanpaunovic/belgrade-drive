import * as THREE from 'three';
import { polygonCollider, signedDistance, staticColliders } from './city.js';
import { createCityBillboards } from './city-billboards.js';
import { createCityLandmarks } from './city-landmarks.js';
import { buildCityTile, cityMaterials } from './city-tile-mesh.js';
import { findDispatchRoute } from './dispatch-route.js';
import { vehiclePlacement } from './terrain.js';
import { addZemunFortress, zemunFortressPoint, zemunWallFootprints } from './zemun-fortress.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const dataRoot = `${import.meta.env.BASE_URL}data/city/`;
const decode = points => points.map(([x,z]) => [x/2,z/2]);
const segmentGap = (s, x, z) => {
  const t = clamp(((x-s.a[0])*s.dx + (z-s.a[1])*s.dz)/s.length, 0, 1);
  return [Math.hypot(x-s.a[0]-s.dx*s.length*t,z-s.a[1]-s.dz*s.length*t),t];
};
const ringContains = (rings, x, z) => signedDistance(x,z,rings[0]) < 0 &&
  rings.slice(1).every(ring => signedDistance(x,z,ring) >= 0);

export async function cityManifest() {
  const response = await fetch(dataRoot + 'manifest.json');
  if (!response.ok) throw new Error('Belgrade city map is unavailable');
  return response.json();
}

function spatialIndex(size) {
  const cells = new Map();
  const key = (i,j) => `${i},${j}`;
  return {
    insert(item, points, margin = 0) {
      const x = points.map(p => p[0]), z = points.map(p => p[1]);
      for (let j=Math.floor((Math.min(...z)-margin)/size);j<=Math.floor((Math.max(...z)+margin)/size);j++) {
        for (let i=Math.floor((Math.min(...x)-margin)/size);i<=Math.floor((Math.max(...x)+margin)/size);i++) {
          const cell = key(i,j);
          if (!cells.has(cell)) cells.set(cell, []);
          cells.get(cell).push(item);
        }
      }
    },
    at(x,z) {
      return cells.get(key(Math.floor(x/size),Math.floor(z/size))) ?? [];
    },
  };
}

function rasterSample(data, step, size, left, top) {
  const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0));
  const heights = new Int16Array(bytes.buffer);
  const max = size / step;
  const stride = max + 1;
  return (x,z) => {
    const u = clamp((x-left)/step, 0, max), v=clamp((z-top)/step,0,max);
    const i = Math.min(Math.floor(u),max-1), j = Math.min(Math.floor(v),max-1);
    const start = i + j * stride;
    const s = u-i, t = v-j;
    const a = heights[start], b = heights[start+1], c = heights[start+stride], d = heights[start+stride+1];
    // Use the terrain mesh's diagonal so roads and wheels follow its triangles.
    return .1 * (s+t <= 1 ? a+(b-a)*s+(c-a)*t : d+(c-d)*(1-s)+(b-d)*(1-t));
  };
}

function readTile(raw, key, size, step) {
  const [i,j] = key.split('_').map(Number);
  const left=i*size, top=j*size;
  const height = rasterSample(raw.height,step,size,left,top);
  const buildings = raw.buildings.map(([meters,style,footprint,landmark])=>({ meters,style,ring:decode(footprint),landmark }));
  const buildingIndex = spatialIndex(48);
  for (const {ring} of buildings) buildingIndex.insert(polygonCollider(ring),ring,3);

  const waterIndex = spatialIndex(96);
  const water = raw.water.map(shape => {
    const rings = shape.map(decode);
    const samples = rings[0].map(point=>height(...point)).sort((a,b)=>a-b);
    const level = samples[Math.floor(samples.length*.22)] + 0.24;
    const collider = { kind: 'street', distance: (x,z) =>
      rings.reduce((gap, ring, index) => Math.max(gap, signedDistance(x,z,ring) * (index ? -1 : 1)), -Infinity) };
    const object = { rings, level, collider };
    waterIndex.insert(object,rings[0],2);
    return object;
  });

  const roadIndex = spatialIndex(64);
  const parks = raw.parks.map(shape=>shape.map(decode));
  const parkIndex = spatialIndex(140);
  for (const rings of parks) parkIndex.insert(rings,rings[0]);
  const roads = raw.roads.map(([width,mode,name,layer,coords,heights]) => ({
    width,mode,name,layer,points:decode(coords),heights,
  }));
  const segments = [];
  for (const {width,mode,name,layer,points,heights} of roads) {
    for (let n=1;n<points.length;n++) {
      const a=points[n-1], b=points[n];
      const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if (!length) continue;
      const segment = {a,b,width,mode,name,length,layer,dx:(b[0]-a[0])/length,dz:(b[1]-a[1])/length,
        startY:heights[n-1],endY:heights[n]};
      segments.push(segment);
      roadIndex.insert(segment,[a,b], Math.max(40,width/2+2));
    }
  }
  return {left,top,key,inside:raw.inside,height,buildings,buildingIndex,water,waterIndex,roadIndex,roads,segments,
    parks, parkIndex, trees:raw.trees};
}

function mapLayer(tile, size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size / 3;
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / size, canvas.height / size);
  ctx.translate(-tile.left,-tile.top);
  function path(points, closed = false) {
    ctx.moveTo(...points[0]);
    for (let i=1;i<points.length;i++) ctx.lineTo(...points[i]);
    if (closed) ctx.closePath();
  }
  function areas(shapes, color) {
    ctx.fillStyle = color;
    for (const rings of shapes) {
      ctx.beginPath();
      for (const ring of rings) path(ring,true);
      ctx.fill('evenodd');
    }
  }
  areas(tile.parks,'#344a39');
  areas(tile.water.map(body=>body.rings),'#294b59');
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const {points, mode, width} of tile.roads) {
    ctx.strokeStyle = mode === 0 ? '#758274' : '#516455';
    ctx.lineWidth = mode === 0 ? Math.max(2.5,width*.48) : 1.7;
    ctx.beginPath();
    path(points);
    ctx.stroke();
  }
  ctx.fillStyle = '#46574a';
  ctx.beginPath();
  for (const {ring} of tile.buildings) path(ring,true);
  ctx.fill();
  return canvas;
}

export function createCityWorld({scene, manifest, center, terrain, textures, wetness, gardos}) {
  const size = manifest.tileSize;
  const step = manifest.step;
  const coverage = manifest.coverage.map(shape => shape.map(decode));
  const keys = new Set(manifest.tiles);
  const core = center.bounds;
  const [west,east,north,south] = core;
  const centerColliderAt = staticColliders(center);
  const materials = cityMaterials(textures,wetness);
  const tiles = new Map();
  const pending = new Map();
  const backoff = new Map();
  const keyAt = (x,z) => `${Math.floor(x/size)}_${Math.floor(z/size)}`;
  const billboards = createCityBillboards(keyAt);
  const zemunFortressTile = keyAt(...zemunFortressPoint);
  const landmarks = createCityLandmarks(scene, keyAt, textures, gardos);
  let desired = new Set();
  let preparing = new Set();
  let lastX = Infinity, lastZ = Infinity;
  const inCore = (x,z) => x>=west && x<=east && z>=north && z<=south;

  function height(x,z,fallback) {
    const tile = tiles.get(keyAt(x,z)) ?? fallback;
    if (!tile) return terrain.height(x,z);
    const distance = Math.hypot(Math.max(west-x,0,x-east),Math.max(north-z,0,z-south));
    const mix = smoothstep(distance,0,165);
    return lerp(terrain.height(x,z),tile.height(x,z),mix);
  }

  function roadAt(x,z,qualifies,maxDistance) {
    let best;
    let nearest = maxDistance;
    for (const tile of tiles.values()) {
      for (const road of tile.roadIndex.at(x,z)) {
        if (!qualifies(road)) continue;
        const [gap,t] = segmentGap(road,x,z);
        if (gap >= nearest || (road.startY !== undefined && gap > road.width/2+0.22)) continue;
        best = {road,gap,t};
        nearest = gap;
      }
    }
    return best;
  }

  function bridgeAt(x,z) {
    return roadAt(x,z,s=>s.startY !== undefined,13)?.road;
  }

  function surface(x,z,bridge = bridgeAt(x,z)) {
    if (!bridge) return height(x,z);
    const [,t] = segmentGap(bridge,x,z);
    return lerp(bridge.startY,bridge.endY,t);
  }

  function driveableArea(x,z) {
    if (inCore(x,z)) return true;
    const home = tiles.get(keyAt(x,z));
    return home && (home.inside || coverage.some(shape=>ringContains(shape,x,z)));
  }
  const cityEdge = { kind: 'street', distance: (x,z) => driveableArea(x,z) ? 2 : -.04 };

  function colliderAt(x,z,radius) {
    const centerHit = centerColliderAt(x,z,radius);
    if (centerHit) return centerHit;
    if (!driveableArea(x,z)) return cityEdge;
    for (const tile of tiles.values()) {
      const hit = tile.buildingIndex.at(x,z).find(collider=>collider.distance(x,z)<radius);
      if (hit) return hit;
    }
    if (inCore(x,z)) return;
    const bridge = roadAt(x,z,s=>s.startY !== undefined,12);
    if (bridge && bridge.gap + radius <= bridge.road.width/2+0.14) return;
    for (const tile of tiles.values()) {
      const hit = tile.waterIndex.at(x,z).find(({rings})=>ringContains(rings,x,z));
      if (hit) return hit.collider;
    }
  }
  const blocked = (x,z,radius) => Boolean(colliderAt(x,z,radius));

  function nearby(x,z,reach=870) {
    const result = new Set();
    for (let j=Math.floor((z-reach)/size);j<=Math.floor((z+reach)/size);j++) {
      for (let i=Math.floor((x-reach)/size);i<=Math.floor((x+reach)/size);i++) {
        const key = `${i}_${j}`;
        if (keys.has(key)) result.add(key);
      }
    }
    return result;
  }

  const active = key => desired.has(key) || preparing.has(key);
  function load(key) {
    if (tiles.has(key)) return Promise.resolve(tiles.get(key));
    if (pending.has(key)) return pending.get(key);
    const request = fetch(dataRoot + key + '.json').then(response=>{
      if (!response.ok) throw new Error(`Could not load map tile ${key}`);
      return response.json();
    }).then(data=>{
      if (!active(key)) return;
      const tile = readTile(data,key,size,step);
      const elevation = (x,z) => height(x,z,tile);
      tile.group = buildCityTile(tile,elevation,materials,core,step,size,landmarks.has);
      if (key === zemunFortressTile) {
        for (const ring of zemunWallFootprints) tile.buildingIndex.insert(polygonCollider(ring),ring,3);
        addZemunFortress(tile.group,elevation,materials);
      }
      landmarks.show(key,elevation);
      billboards.add(key,tile.group,elevation);
      scene.add(tile.group);
      tiles.set(key,tile);
      backoff.delete(key);
      return tile;
    }).finally(()=>pending.delete(key));
    pending.set(key,request);
    return request;
  }

  function sweep() {
    for (const [key,tile] of tiles) {
      if (active(key)) continue;
      tile.group.removeFromParent();
      landmarks.hide(key);
      billboards.remove(key);
      tile.group.traverse(mesh=>{
        if (mesh.isInstancedMesh) mesh.dispose();
        else if (mesh.isMesh) mesh.geometry.dispose();
      });
      tiles.delete(key);
    }
  }

  function update(x,z,force=false) {
    if (!force && Math.hypot(x-lastX,z-lastZ)<65) return;
    lastX=x;
    lastZ=z;
    desired = nearby(x,z);
    for (const key of desired) {
      if ((backoff.get(key) ?? 0) > performance.now()) continue;
      load(key).catch(error=>{
        backoff.set(key,performance.now()+4000);
        console.warn(error.message);
      });
    }
    sweep();
  }

  async function prepare(x,z) {
    const region = nearby(x,z);
    if (!keys.has(keyAt(x,z))) throw new Error('Destination is outside the Belgrade map');
    preparing = region;
    try {
      await load(keyAt(x,z));
      await Promise.allSettled([...region].filter(key=>key!==keyAt(x,z)).map(load));
      return true;
    } catch (error) {
      preparing = new Set();
      sweep();
      throw error;
    }
  }

  function enter(x,z) {
    desired = nearby(x,z);
    preparing = new Set();
    update(x,z,true);
  }

  function roadSpawn(x,z) {
    let best;
    let nearest = 2100;
    for (const tile of tiles.values()) {
      for (const road of tile.segments) {
        if (road.mode !== 0 || road.width < 4.6 || road.length < 2 || road.startY !== undefined) continue;
        const [gap,t] = segmentGap(road,x,z);
        const penalty = (road.name ? 0 : 28) + (road.width > 11 ? 44 : 0);
        if (gap+penalty >= nearest) continue;
        const along = clamp(t,Math.min(.42,3/road.length),Math.max(.58,1-3/road.length));
        const side = Math.min(road.width*.2,1.45);
        const px = lerp(road.a[0],road.b[0],along)-road.dz*side;
        const pz = lerp(road.a[1],road.b[1],along)+road.dx*side;
        if (blocked(px,pz,1.9)) continue;
        nearest = gap+penalty;
        best = { x:px,z:pz,heading:Math.atan2(road.dx,road.dz) };
      }
    }
    return best;
  }

  function district(x,z) {
    return manifest.locations.reduce((nearest,place)=>
      Math.hypot(x-place[1],z-place[2]) < Math.hypot(x-nearest[1],z-nearest[2]) ? place : nearest)[0];
  }

  function isPark(x,z) {
    if (inCore(x,z) && center.greens.some(ring => signedDistance(x,z,ring) < 0)) return true;
    const tile = tiles.get(keyAt(x,z));
    return tile?.parkIndex.at(x,z).some(shape=>ringContains(shape,x,z)) ?? false;
  }

  return {
    prepare, enter, update, blocked, colliderAt, inCore, district, roadSpawn,
    isPark, lightBillboards: billboards.light,
    dispatchRoute: (point, affectedRoad) => findDispatchRoute(
      Array.from(tiles.values()).flatMap(tile => tile.segments), point, affectedRoad, blocked,
    ),
    street: (x,z)=>roadAt(x,z,road=>road.name,34)?.road.name ?? district(x,z),
    groundLevel(x,z) {
      const result = roadAt(x,z,()=>true,13);
      return result && result.gap <= result.road.width/2 ? .168 : 0;
    },
    terrain: { height:surface, place:vehiclePlacement(surface,(x,z) => bridgeAt(x,z) ?? null) },
    drawMini(ctx) {
      for (const tile of tiles.values()) {
        tile.mini ??= mapLayer(tile,size);
        ctx.drawImage(tile.mini,tile.left,tile.top,size,size);
      }
    },
  };
}
