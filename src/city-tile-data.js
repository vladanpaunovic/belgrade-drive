import { MathUtils } from 'three';
import { polygonCollider, signedDistance } from './world-collision.js';
import { furnitureFootprints } from './street-fixtures.js';
import { barrierFootprints, realmBarriers, realmStreet, realmStreetScenery } from './realm-barriers.js';
import { parkedColliders } from './parked-cars.js';
import { readCurbLanes, tileParking } from './curb-lanes.js';
import { usceSolids } from './usce-blocks.js';
import { spatialIndex } from './spatial-index.js';
import { massingGround, streamedBuildings } from './building-massing.js';
import { brankoRoadHeights, brankoRoadType } from './branko-bridge.js';
import crossSections from './street-cross-sections.json' with {type:'json'};

const { clamp, lerp, smoothstep } = MathUtils;
const decode = points => points.map(([x,z]) => [x/2,z/2]);
export const elevationBlendWidth = 165;

export function blendElevation(x,z,core,centerHeight,tileHeight) {
  const [west,east,north,south] = core;
  const distance = Math.hypot(Math.max(west-x,0,x-east),Math.max(north-z,0,z-south));
  if (distance>=elevationBlendWidth) return tileHeight(x,z);
  if (distance===0) return centerHeight(x,z);
  return lerp(centerHeight(x,z),tileHeight(x,z),smoothstep(distance,0,elevationBlendWidth));
}

export function rasterSample(data, step, size, left, top) {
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

export function readTileGeometry(raw, key, size, step) {
  const [i,j] = key.split('_').map(Number);
  const left=i*size, top=j*size;
  const height = rasterSample(raw.height,step,size,left,top);
  const crossSection = crossSections[key];
  const heights = crossSection?.heights;
  const buildings = streamedBuildings(raw).map(([meters,style,footprint,landmark,finish,form = 0])=>{
    const fit = heights?.[footprint.slice(0,2).join(',')];
    return {meters:fit?.[0] === meters ? fit[1] : meters,style,ring:decode(footprint),landmark,finish,form};
  });
  const massing = raw.buildingMassing?.shells ?? [];
  const massingFootprints = [];
  const street = realmStreet(raw.street,key);
  const {surfaces,wires,trees:surveyedTrees} = realmStreetScenery(key) ?? {};
  const inferred = raw.realm?.collectorFrontages;
  const barriers = realmBarriers(raw.realm,key);
  const realm = inferred || surfaces || crossSection?.surfaces || barriers !== raw.realm?.barriers ?
    {...raw.realm,barriers} : raw.realm ?? {};
  if (surfaces || inferred?.surfaces || crossSection?.surfaces) {
    realm.surfaces = [...(realm.surfaces ?? []),...(surfaces ?? []),...(inferred?.surfaces ?? []),...(crossSection?.surfaces ?? [])];
  }
  if (inferred?.planting) realm.planting = [...(realm.planting ?? []),...inferred.planting];
  const water = raw.water.map(shape => {
    const rings = shape.map(decode);
    const samples = rings[0].map(point=>height(...point)).sort((a,b)=>a-b);
    const level = samples[Math.floor(samples.length*.22)] + 0.24;
    return { rings, level };
  });
  const parks = raw.parks.map(shape=>shape.map(decode));
  const parkIndex = spatialIndex(140);
  for (const rings of parks) parkIndex.insert(rings,rings[0]);
  const roads = raw.roads.map(([width,mode,name,layer,coords,heights,lanes,form = 0]) => {
    const points = decode(coords);
    const branko = brankoRoadType(key,width,mode,name,layer,points);
    return {width,mode,name,layer,points,heights:brankoRoadHeights(branko,points,heights),lanes,form,branko};
  });
  const segments = [];
  const curbLanes = readCurbLanes(key);
  const curbBySegment = new Map();
  for (const [road,vertex,side,start,end,depth,bay] of realm.curbParking ?? []) {
    const key = road+':'+vertex;
    if (!curbBySegment.has(key)) curbBySegment.set(key,[]);
    curbBySegment.get(key).push({side,from:start/4,to:end/4,width:depth/20,bay});
  }
  for (const [road,{width,mode,name,layer,points,heights,lanes,form,branko}] of roads.entries()) {
    let along = 0;
    for (let n=1;n<points.length;n++) {
      const a=points[n-1], b=points[n];
      const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if (!length) continue;
      const segment = {a,b,width,lanes,along,mode,name,length,layer,form,branko,dx:(b[0]-a[0])/length,dz:(b[1]-a[1])/length,
        startY:heights[n-1],endY:heights[n]};
      if (curbBySegment.size) segment.curbParking = curbBySegment.get(road+':'+(n-1));
      const section = curbLanes?.get(road+':'+(n-1));
      if (section) segment.curbLanes = section;
      segments.push(segment);
      along += length;
    }
  }
  const buildingIndex = spatialIndex(48);
  for (const {ring} of buildings) {
    const collider = polygonCollider(ring);
    const bounds = buildingIndex.insert(collider,ring,5,true);
    collider.bounds = bounds;
  }
  for (const {shape,outer,collider} of massingGround(raw)) {
    buildingIndex.insert(collider,outer,5);
    massingFootprints.push(shape);
  }
  for (const ring of usceSolids(left,top,size)) buildingIndex.insert(polygonCollider(ring,'street'),ring,3);
  for (const feature of street) for (const ring of furnitureFootprints(feature)) {
    buildingIndex.insert(polygonCollider(ring,'street'),ring,3);
  }

  const roadIndex = spatialIndex(64);
  for (const segment of segments) {
    roadIndex.insert(segment,[segment.a,segment.b],Math.max(40,segment.width/2+2));
  }
  return {left,top,key,inside:raw.inside,street,realm,wires:crossSection?.wires ? [...(wires ?? []),...crossSection.wires] : wires,
    tramTracks:raw.tramTracks ?? [],heightData:raw.height,height,buildings,massing,massingFootprints,buildingIndex,roadIndex,water,roads,segments, parking:tileParking(raw,key),
    parks, parkIndex, trees:raw.trees, surveyedTrees, crossSectionTrees:crossSection?.trees, understory:crossSection?.understory,
    treeRows:raw.treeRows ?? [], cover:raw.cover, urbanCanopy:raw.urbanCanopy};
}

export function readTile(raw, key, size, step) {
  const tile = readTileGeometry(raw,key,size,step);
  for (const ring of barrierFootprints(tile.realm.barriers ?? [])) {
    tile.buildingIndex.insert(polygonCollider(ring,'street'),ring,4);
  }
  for (const {ring,collider} of parkedColliders(tile.parking)) {
    tile.buildingIndex.insert(collider,ring,4);
  }
  const waterIndex = spatialIndex(96);
  for (const body of tile.water) {
    const {rings} = body;
    body.collider = { kind: 'street', distance: (x,z) =>
      rings.reduce((gap, ring, index) => Math.max(gap, signedDistance(x,z,ring) * (index ? -1 : 1)), -Infinity) };
    waterIndex.insert(body,rings[0],2);
  }

  return Object.assign(tile,{waterIndex});
}

export function mapLayer(tile, size, canvas) {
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
  areas(tile.massingFootprints,'#46574a');
  return canvas;
}
