import { MathUtils } from 'three';
import { polygonCollider, signedDistance } from './world-collision.js';
import { furnitureFootprints } from './street-fixtures.js';
import { usceSolids } from './usce-blocks.js';

const { clamp, lerp, smoothstep } = MathUtils;
const decode = points => points.map(([x,z]) => [x/2,z/2]);

export function blendElevation(x,z,core,centerHeight,tileHeight) {
  const [west,east,north,south] = core;
  const distance = Math.hypot(Math.max(west-x,0,x-east),Math.max(north-z,0,z-south));
  if (distance>=165) return tileHeight(x,z);
  if (distance===0) return centerHeight(x,z);
  return lerp(centerHeight(x,z),tileHeight(x,z),smoothstep(distance,0,165));
}

function spatialIndex(size) {
  const cells = new Map();
  const key = (i,j) => `${i},${j}`;
  return {
    insert(item, points, margin = 0) {
      const x = points.map(p => p[0]), z = points.map(p => p[1]);
      const x0 = Math.floor((Math.min(...x)-margin)/size), x1 = Math.floor((Math.max(...x)+margin)/size);
      const z0 = Math.floor((Math.min(...z)-margin)/size), z1 = Math.floor((Math.max(...z)+margin)/size);
      for (let j=z0;j<=z1;j++) {
        for (let i=x0;i<=x1;i++) {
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

export function readTile(raw, key, size, step) {
  const [i,j] = key.split('_').map(Number);
  const left=i*size, top=j*size;
  const height = rasterSample(raw.height,step,size,left,top);
  const buildings = raw.buildings.map(([meters,style,footprint,landmark,finish])=>({ meters,style,ring:decode(footprint),landmark,finish }));
  const buildingIndex = spatialIndex(48);
  for (const {ring} of buildings) buildingIndex.insert(polygonCollider(ring),ring,3);

  for (const ring of usceSolids(left,top,size)) buildingIndex.insert(polygonCollider(ring,'street'),ring,3);

  const street = raw.street ?? [];
  for (const feature of street) for (const ring of furnitureFootprints(feature)) {
    buildingIndex.insert(polygonCollider(ring,'street'),ring,3);
  }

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
  const roads = raw.roads.map(([width,mode,name,layer,coords,heights,lanes]) => ({
    width,mode,name,layer,points:decode(coords),heights,lanes,
  }));
  const segments = [];
  for (const {width,mode,name,layer,points,heights,lanes} of roads) {
    let along = 0;
    for (let n=1;n<points.length;n++) {
      const a=points[n-1], b=points[n];
      const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if (!length) continue;
      const segment = {a,b,width,lanes,along,mode,name,length,layer,dx:(b[0]-a[0])/length,dz:(b[1]-a[1])/length,
        startY:heights[n-1],endY:heights[n]};
      segments.push(segment);
      along += length;
      roadIndex.insert(segment,[a,b], Math.max(40,width/2+2));
    }
  }
  return {left,top,key,inside:raw.inside,street,heightData:raw.height,height,buildings,buildingIndex,water,waterIndex,roadIndex,roads,segments,
    parks, parkIndex, trees:raw.trees};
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
  return canvas;
}
