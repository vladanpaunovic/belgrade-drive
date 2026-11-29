import { travelEdges } from './curb-lanes.js';
import { showNearbyStreetMeshes } from './city-street-mesh.js';
import { createUsceDetail } from './usce-detail.js';
import { blendElevation, mapLayer, readTile } from './city-tile-data.js';
import { cityTileBuilder, freezeStaticTransforms, restoreCityTile } from './city-tile-builder.js';
import * as THREE from 'three';
import { polygonCollider, signedDistance, staticColliders } from './city.js';
import { createCityBillboards } from './city-billboards.js';
import { createCityLandmarks } from './city-landmarks.js';
import { buildingMeshes, cityMaterials } from './city-tile-mesh.js';
import { findDispatchRoute } from './dispatch-route.js';
import { vehiclePlacement } from './terrain.js';
import { vehicleBridge } from './elevation.js';
import { brankoDeckEdge, brankoDeckState, brankoHeight, brankoRaised, brankoSurface, bridgeAt, nearBranko } from './branko-bridge.js';
import { addZemunFortress, zemunFortressPoint, zemunWallFootprints } from './zemun-fortress.js';

const { clamp, lerp } = THREE.MathUtils;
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

export function createCityWorld({scene, manifest, center, terrain, elevations, textures, wetness, uploadTexture}) {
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
  const billboards = createCityBillboards(keyAt, uploadTexture);
  const zemunFortressTile = keyAt(...zemunFortressPoint);
  const landmarks = createCityLandmarks(scene, keyAt, textures);
  const build = cityTileBuilder({core, size, step, elevations});
  let desired = new Set();
  let preparing = new Set();
  let detailX = Infinity, detailZ = Infinity;
  let lastX = Infinity, lastZ = Infinity;
  const inCore = (x,z) => x>=west && x<=east && z>=north && z<=south;

  function height(x,z,fallback) {
    const tile = tiles.get(keyAt(x,z)) ?? fallback;
    if (!tile) return terrain.height(x,z);
    return blendElevation(x,z,core,terrain.height,tile.height);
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

  function* roadsAt(x,z) {
    for (const tile of tiles.values()) yield* tile.roadIndex.at(x,z);
  }

  function bridgeLevel(x,z,heading,deck,onFoot = false) {
    if (!nearBranko(x,z)) return;
    const ground = height(x,z);
    const hit = bridgeAt(roadsAt(x,z),x,z,onFoot,ground);
    return hit?.road.branko ? brankoDeckState(hit,ground,heading,deck) : undefined;
  }

  function drivingDeck(x,z,heading,priorY,deck) {
    const roadIndex = tiles.get(keyAt(x,z))?.roadIndex;
    return vehicleBridge(roadIndex?.at(x,z) ?? [],x,z,heading,priorY,height(x,z),deck);
  }

  function surface(x,z,bridge) {
    if (bridge === undefined || bridge === true) {
      const ground = height(x,z);
      const hit = bridgeAt(roadsAt(x,z),x,z,bridge === undefined,ground);
      return hit && (!hit.road.branko || bridge) ? hit.y : ground;
    }
    if (!bridge) return height(x,z);
    const [,t] = segmentGap(bridge,x,z);
    return bridge.branko ? brankoSurface(bridge,x,z,t,height(x,z)) : lerp(bridge.startY,bridge.endY,t);
  }

  function walkDeckHeight(x,z,heading,deck) {
    if (!nearBranko(x,z)) return;
    const ground = height(x,z);
    const hit = bridgeAt(roadsAt(x,z),x,z,true,ground);
    if (!hit?.road.branko) return;
    if (brankoDeckState(hit,ground,heading,deck)) return hit.y;
  }

  const carDeckEdge = brankoDeckEdge(roadsAt,false);
  const walkDeckEdge = brankoDeckEdge(roadsAt,true);
  function driveableArea(x,z) {
    if (inCore(x,z)) return true;
    const home = tiles.get(keyAt(x,z));
    return home && (home.inside || coverage.some(shape=>ringContains(shape,x,z)));
  }
  const cityEdge = { kind: 'street', distance: (x,z) => driveableArea(x,z) ? 2 : -.04 };

  function colliderAt(x,z,radius,minY = -Infinity,deck,onFoot = false) {
    if (deck && brankoRaised(x,z,height(x,z))) {
      // The movement boundary ends at the parapet. A camera ray can pass above it.
      if (minY > brankoHeight(x,'westbound',height(x,z)) + 1.12) return;
      const edge = onFoot ? walkDeckEdge : carDeckEdge;
      return edge.distance(x,z) < radius ? edge : undefined;
    }
    const centerHit = centerColliderAt(x,z,radius);
    if (centerHit) return centerHit;
    if (!driveableArea(x,z)) return cityEdge;
    for (const tile of tiles.values()) {
      const hit = tile.buildingIndex.at(x,z).find(collider => collider.distance(x,z)<radius &&
        (minY === -Infinity || collider.roofHeight === undefined || height(x,z,tile) + collider.roofHeight >= minY));
      if (hit) return hit;
    }
    if (inCore(x,z) || (deck && Number.isFinite(minY) && minY > height(x,z) + 1.12)) return;
    const bridge = roadAt(x,z,s=>s.startY !== undefined && (!s.branko || deck),12);
    if (bridge && bridge.gap + radius <= bridge.road.width/2+0.14) return;
    for (const tile of tiles.values()) {
      const hit = tile.waterIndex.at(x,z).find(({rings})=>ringContains(rings,x,z));
      if (hit) return hit.collider;
    }
  }
  const blocked = (x,z,radius,minY,deck,onFoot) => Boolean(colliderAt(x,z,radius,minY,deck,onFoot));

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
  function load(key, after) {
    if (tiles.has(key)) return Promise.resolve(tiles.get(key));
    if (pending.has(key)) return pending.get(key);
    const download = fetch(dataRoot + key + '.json').then(response=>{
      if (!response.ok) throw new Error(`Could not load map tile ${key}`);
      return response.json();
    });
    const request = Promise.all([download,after]).then(async ([data])=>{
      if (!active(key)) return;
      const neighbours = Array.from(tiles.values(), t=>[t.key,t.heightData]);
      const hidden = [...new Set(data.buildings.map(row=>row[3]).filter(id=>id && landmarks.has(id)))];
      const {meshes,mini} = await build({key,raw:data,neighbours,hidden});
      if (!active(key)) {
        mini?.close();
        return;
      }
      const tile = readTile(data,key,size,step);
      tile.mini = mini;
      const elevation = (x,z) => height(x,z,tile);
      tile.group = restoreCityTile(key,meshes,materials);
      showNearbyStreetMeshes(tile.group,detailX,detailZ);
      if (key === zemunFortressTile) {
        for (const ring of zemunWallFootprints) tile.buildingIndex.insert(polygonCollider(ring),ring,3);
        addZemunFortress(tile.group,elevation,materials);
      }
      // Keep the street playable while the optional Gardoš scan downloads.
      let fallback;
      if (hidden.includes('gardos')) {
        fallback = new THREE.Group();
        fallback.name = 'Mapped Gardoš footprint';
        buildingMeshes(fallback, { buildings: tile.buildings.filter(b => b.landmark === 'gardos'),
          buildingIndex: tile.buildingIndex, roadIndex: tile.roadIndex }, elevation, materials, () => false);
        tile.group.add(fallback);
      }
      landmarks.show(key,elevation,fallback);
      billboards.add(key,tile.group,elevation);
      freezeStaticTransforms(tile.group);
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
      tile.mini?.close?.();
      tiles.delete(key);
    }
  }

  let prepareDetail;
  const updateDetail = createUsceDetail(scene, group => prepareDetail?.(group));
  function update(x,z,force=false) {
    updateDetail(x,z);
    if (force || Math.hypot(x-detailX,z-detailZ)>=30) {
      detailX=x; detailZ=z;
      for (const tile of tiles.values()) showNearbyStreetMeshes(tile.group,x,z);
    }
    if (!force && Math.hypot(x-lastX,z-lastZ)<65) return;
    lastX=x;
    lastZ=z;
    desired = nearby(x,z);
    for (const key of desired) {
      if ((backoff.get(key) ?? 0) > performance.now()) continue;
      load(key).catch(error=>{
        backoff.set(key,performance.now()+4000);
        console.warn(`Could not prepare city tile ${key}`,error);
      });
    }
    sweep();
  }

  async function prepare(x,z) {
    const region = nearby(x,z);
    const homeKey = keyAt(x,z);
    if (!keys.has(homeKey)) throw new Error('Destination is outside the Belgrade map');
    preparing = region;
    try {
      const home = load(homeKey);
      // Fetch in parallel while keeping the home elevation available for the seam meshes.
      const neighbours = Promise.allSettled([...region].filter(key=>key!==homeKey).map(key=>load(key,home)));
      await home;
      await neighbours;
      await billboards.prepare(x,z);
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
        const side = road.curbLanes ? travelEdges(road,along*road.length).reduce((a,b)=>(a+b)/2)
          : Math.min(road.width*.2,1.45);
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
    setDetailPreparation(prepare) { prepareDetail = prepare; },
    isPark, lightBillboards: billboards.light,
    politicalArtwork: (position, camera) => billboards.politicalArtwork(position, camera, blocked),
    dispatchRoute: (point, affectedRoad) => findDispatchRoute(
      Array.from(tiles.values()).flatMap(tile => tile.segments), point, affectedRoad, blocked,
    ),
    street: (x,z)=>roadAt(x,z,road=>road.name,34)?.road.name ?? district(x,z),
    groundLevel(x,z) {
      const result = roadAt(x,z,()=>true,13);
      return result && result.gap <= result.road.width/2 ? .168 : 0;
    },
    terrain: {
      height:surface, walkDeckHeight, bridgeLevel,
      vehicleHeight:(x,z,heading,priorY,deck)=>drivingDeck(x,z,heading,priorY,deck)?.y ?? height(x,z),
      place:vehiclePlacement(surface,(x,z,heading,y,deck)=>drivingDeck(x,z,heading,y,deck)?.road ?? null),
    },
    drawMini(ctx) {
      for (const tile of tiles.values()) {
        tile.mini ??= mapLayer(tile,size,document.createElement('canvas'));
        ctx.drawImage(tile.mini,tile.left,tile.top,size,size);
      }
    },
  };
}
