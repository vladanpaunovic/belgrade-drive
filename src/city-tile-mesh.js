import * as THREE from 'three';
import { curbBreaks, travelEdges } from './curb-lanes.js';
import { drapePolygon } from './terrain-paint.js';
import { addTramTracks } from './tram-track-mesh.js';
import { addStreetMeshes, stopSignMaterial } from './city-street-mesh.js';
import { addRealmSurfaces } from './public-realm-mesh.js';
import { hippedRoof, panelLayer } from './architecture.js';
import { batch } from './city.js';
import { parkInterior } from './park-interior.js';
import { asphaltProfile, roadPaint, roadSurface, stripeUV } from './road-surface.js';
import { curbTrees, roadBed } from './road-bed.js';
import { drawRoadCorner, roadCorners } from './road-corners.js';
import { clearOfTramTracks, roadDistressSites } from './road-distress.js';
import { facadeBatch, facadeLayout, facadeMaterial, facadeNeighbor, facadeProfile, loggiaBay, primaryStreetWall, streetFront } from './streamed-facades.js';
import { residentialWallFinish, residentialWallLayout } from './residential-facades.js';
import { boxRelief, photographicSurface } from './frontages.js';
import { barrierSegments } from './realm-barriers.js';
import zemunFrontages from './zemun-frontages.json' with {type:'json'};
import townFrontages from './town-frontages.json' with {type:'json'};
import corridorFrontages from './corridor-frontages.json' with {type:'json'};
import { surcinRoadside, addOverheadWires } from './surcin-roadside.js';
import { addCropSurface, groundCover, woodlandTrees } from './land-cover.js';
import { matureCanopyHeight, treeCardSpans, urbanTrees } from './urban-canopy.js';
import { addWoodland, woodlandMaterial } from './woodland.js';
import { massingPoint } from './building-massing.js';
import { inferredSidewalks, mappedSidewalk } from './road-sidewalks.js';
import { spatialIndex } from './spatial-index.js';
import { addBrankoDeck } from './branko-bridge-mesh.js';

const { lerp } = THREE.MathUtils;
const stockCrownWidths = [226,322];
const color = hex => new THREE.Color(hex);
const wallColors = ['#ded7c6', '#d2c6b7', '#dfc5af', '#cbd0cd', '#ccc9bb', '#d7bba3', '#e0dbcd'].map(color);
const clayTints = ['#fff4e3','#f3d9c3','#e5d4ca'].map(color);
const roofColors = ['#c47d5b', '#bc785d', '#a27a64', '#827873', '#ac684b'].map(color);
const grassColors = ['#9aa783', '#a0ab86', '#8fa77e'].map(color);
const forest = color('#849b7c');
const roadColor = color('#b5b3ad');
const parkingLaneColor = color('#a8a8a2');
const parkingBayColor = color('#a5a294');
const pathColor = color('#aba696');
const dirtColor = color('#a99b80');
const concrete = color('#9a9b95');
const curb = color('#89857a');
const canopy = color('#777169');
const stoneSill = color('#b7ab97');
const verge = color('#ada491');
const brick = color('#a67259');
const flashing = color('#77766d');
const railColor = color('#747e82');
const white = color('#d5d1c1');
const awningCanvas = color('#d4d2bb');
const awningGreen = color('#527570');
const brickPavers = color('#ab8e80');
const sandShoulder = color('#b6a98a');
const townStreets = {
  mladenovac: new Set(['Kralja Petra prvog','Janka Katića','Kralja Aleksandra Obrenovića','Vojvode Putnika','Nikole Pašića','Kosmajska']),
  obrenovac: new Set(['Miloša Obrenovića','Kralja Petra prvog','Vuka Karadžića','Vojvode Mišića']),
  surcin: new Set(['Vojvođanska','Marka Raba','Ritska']),
};
const townPlaster = {
  mladenovac: ['#e6ceb2','#c8c1b0','#dcbca6','#e2d7be'],
  obrenovac: ['#e2cdb2','#e6d8c5','#bca386','#d5baa9'],
  surcin: ['#ece6da','#d3a183','#e5c58c','#adb7a3','#ddc7b3','#d4d8d0','#ede3cd','#ceb29f'],
};
const townTiles = {
  mladenovac: ['#af684f','#96543e','#b97058','#815f4e'],
  obrenovac: ['#855f50','#8a7565','#6b6560','#ad7256'],
  surcin: ['#78524a','#b47353','#a4654b','#8f7361'],
};

function nearbyTown(x,z) {
  if (x > 18300 && x < 19200 && z > 41560 && z < 42440) return 'mladenovac';
  if (x > -20800 && x < -19450 && z > 17680 && z < 18480) return 'obrenovac';
  if (x > -14630 && x < -12980 && z > 2430 && z < 2970) return 'surcin';
}

// Look up the sparse authored edges without building a string for every mapped wall.
function edgeLookup(entries) {
  const columns = new Map();
  for (const [[ax,az],b,value] of entries) {
    if (!columns.has(ax)) columns.set(ax,new Map());
    const column = columns.get(ax);
    if (!column.has(az)) column.set(az,[]);
    const edges = column.get(az);
    const previous = edges.find(([x,z]) => x === b[0] && z === b[1]);
    if (previous) previous[2] = value;
    else edges.push([b[0],b[1],value]);
  }
  return ([ax,az],[bx,bz]) => {
    const edges = columns.get(ax)?.get(az);
    if (edges) for (const [x,z,value] of edges) if (x === bx && z === bz) return value;
  };
}
const frontageSites = edgeLookup([...corridorFrontages,...zemunFrontages,...townFrontages].flatMap(site=>site.faces.flatMap(face=>{
  const [a,b] = face.edge;
  return [[a,b,{site,face,reverse:false}],[b,a,{site,face,reverse:true}]];
})));
const surveyedStreetTiles = new Set(corridorFrontages.flatMap(site=>site.tile ? [site.tile] : []));
// Mapped addresses and shop points place mixed-use ground floors on the entrance side.
const zemunShopEdges = edgeLookup([
  [[-3923,-2896.5],[-3915.5,-2904.5]], // Gundulićeva 10
  [[-3643.5,-3232],[-3653,-3230]], // Karamatina 26
  [[-3665.5,-3227.5],[-3673,-3226.5]],
  [[-3681.5,-3225.5],[-3693.5,-3224]],
].flatMap(([a,b])=>[[a,b,true],[b,a,true]]));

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
    roadPaint: roadPaint(material(null, { roughness: .98 }),textures.crosswalkWear),
    paths: material(textures.paving, { roughness: 0.95, normalMap:textures.pavingNormal,
      normalScale:new THREE.Vector2(.32,.32) }),
    setts: material(textures.setts, { roughness: 0.96, normalMap:textures.settsNormal,
      normalScale:new THREE.Vector2(.67,.67) }),
    verges: material(textures.gravel, { roughness: .99 }),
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
    get zemun3() { return loadSurveySheet(this,'zemun3','zemun-frontages-3.webp'); },
    get zemun4() { return loadSurveySheet(this,'zemun4','zemun-frontages-4.webp'); },
    get townFrontage() { return loadSurveySheet(this,'townFrontage','town-frontages.webp'); },
    get surcinPanorama() { return loadSurveySheet(this,'surcinPanorama','surcin-panorama.webp'); },
    get obrenovacPanorama() { return loadSurveySheet(this,'obrenovacPanorama','obrenovac-panorama.webp'); },
    get borcaPanorama() { return loadSurveySheet(this,'borcaPanorama','borca-panorama.webp'); },
    get grockaPanorama() { return loadSurveySheet(this,'grockaPanorama','grocka-panorama.webp'); },
    tree: [
      new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
      new THREE.MeshLambertMaterial({ map: textures.treeSide, side: THREE.DoubleSide, alphaTest: 0.48 }),
      new THREE.MeshLambertMaterial({ map: textures.treeFront, side: THREE.DoubleSide, alphaTest: 0.48 }),
      new THREE.MeshLambertMaterial({ map: textures.parkShrub, side: THREE.DoubleSide, alphaTest: 0.47 }),
      new THREE.MeshLambertMaterial({ map: textures.matureTree, side: THREE.DoubleSide, alphaTest: 0.48 }),
    ],
  };
}

function loadSurveySheet(materials,key,file) {
  const map = new THREE.TextureLoader().load(
    `${import.meta.env.BASE_URL}textures/landmarks/${file}`,
    () => { material.visible = true; });
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = photographicSurface(new THREE.MeshStandardMaterial({
    map,vertexColors:true,side:THREE.DoubleSide,roughness:.91,visible:false,
  }));
  Object.defineProperty(materials,key,{value:material});
  return material;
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
      const inPark = tile.parkIndex.at(x,z).some(rings => parkInterior(rings)(x,z));
      const base = grassColors[Number(y < 38) + Number(y > 95) * 2];
      const land = inPark ? undefined : cover?.(x,z,base);
      const shade = inPark ? forest : land?.shade ?? base;
      const variation = .96 + .09*Math.sin(x*.014+z*.007)*Math.cos(z*.017) + .035*Math.sin(x*.053-z*.061);
      colors.push(shade.r*variation,shade.g*variation,shade.b*variation);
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

function fill(layer, rings, y, shade, underside = false) {
  const vectors = rings.map(ring => ring.map(([x, z]) => new THREE.Vector2(x, z)));
  const flattened = rings.flat();
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(vectors[0], vectors.slice(1))) {
    const point = index => [flattened[index][0], y, flattened[index][1]];
    if (underside) layer.tri(point(a), point(b), point(c), shade);
    else layer.tri(point(a), point(c), point(b), shade);
  }
}

function addHouseEntrance(trim, front, left, right, grade, lintel, seed, roads, buildings) {
  const detail = (seed>>>11)%4;
  if (!detail) return;
  const depth = detail === 3 ? .95 : .66;
  // Keep the sill and steps inside the setback, clear of parallel footways and neighbors.
  for (const at of [left,(left+right)/2,right]) {
    const [x,,z] = front(at,grade,depth);
    if (roads.at(x,z).some(road=> {
      if (road.layer || road.startY != null) return false;
      const along = THREE.MathUtils.clamp((x-road.a[0])*road.dx+(z-road.a[1])*road.dz,0,road.length);
      return Math.hypot(x-road.a[0]-road.dx*along,z-road.a[1]-road.dz*along) < road.width/2+(road.mode===1 ? .6 : 2.85);
    }) || buildings.at(x,z).some(shape=>shape.distance(x,z)<.35)) return;
  }
  boxRelief(trim,front,left,right,grade-.09,grade+.14,0,depth,stoneSill);
  if (detail >= 2) boxRelief(trim,front,lerp(left,right,.08),lerp(left,right,.92),grade+.14,grade+.26,0,depth-.27,stoneSill);
  if (detail === 3) {
    boxRelief(trim,front,left,right,lintel,lintel+.13,0,depth,flashing);
    boxRelief(trim,front,left,lerp(left,right,.10),grade+.14,lintel,depth-.13,depth-.04,railColor);
  }
}

function wallFacesNeighbor(buildings,a,b,normal,gap) {
  const dx = b[0]-a[0], dz = b[1]-a[1];
  const length = Math.hypot(dx,dz);
  if (length < .25) return true;
  const x = (a[0]+b[0])/2 - dz/length*normal*gap;
  const z = (a[1]+b[1])/2 + dx/length*normal*gap;
  return facadeNeighbor(buildings,x,z,true);
}

export function buildingMeshes(group, {key,buildings,buildingIndex,roadIndex,storefronts,massing = []}, height, materials, hasLandmark) {
  const wall = batch(5.5);
  const roof = batch(3, undefined, true);
  const trim = batch(0, undefined, false, true);
  const facades = facadeBatch();
  const reliefCells = new Set();
  const reliefSpan = buildings.length > 1000 ? 192 : 144; // sums of two endpoints, in metres
  const surveyed = new Map();
  const shops = storefronts && edgeLookup(storefronts.flatMap(([ax,az,bx,bz,fraction,kind]) => {
    const a = [ax/2,az/2], b = [bx/2,bz/2];
    return [[a,b,[fraction/100,kind]], [b,a,[1-fraction/100,kind]]];
  }));
  let usce;
  for (const building of buildings) {
    const {ring,meters,style,finish,form,landmark} = building;
    if (landmark && hasLandmark(landmark)) continue;
    const [x, z] = ring[0];
    const use = form & 7;
    const town = nearbyTown(x,z);
    const townStreet = town && roadIndex.at(x,z).some(road=> {
      if (!townStreets[town].has(road.name) || road.startY !== undefined) return false;
      const t = THREE.MathUtils.clamp((x-road.a[0])*road.dx+(z-road.a[1])*road.dz,0,road.length);
      return Math.hypot(x-road.a[0]-road.dx*t,z-road.a[1]-road.dz*t) < (town === 'surcin' ? 32 : 22);
    }) ? town : undefined;
    const seed = ((x*2047) ^ Math.imul(z*2047,1664525)) >>> 0;
    const heights = ring.map(point => height(...point));
    const bottom = Math.min(...heights) - 0.3;
    const signedArea = ring.reduce((sum,a,i)=>{
      const b = ring[(i+1)%ring.length];
      return sum + a[0]*b[1]-a[1]*b[0];
    },0)/2;
    const area = Math.abs(signedArea);
    const profile = facadeProfile(building,x,z,area,seed);
    const lowRise = profile.family <= 1 && meters < 11;
    const pannonian = townStreet === 'surcin' && lowRise && use <= 1 && area >= 34;
    const photos = style < 4 && (profile.zemun || town || surveyedStreetTiles.has(key)) &&
      ring.map((a,i)=>frontageSites(a,ring[(i+1)%ring.length]));
    const survey = photos && (photos.find(entry=>entry && !entry.site.panorama) ?? photos.find(Boolean))?.site;
    const palette = townPlaster[townStreet];
    const neighborhoodFinish = palette && use !== 4 && area > 35 && meters < 12 && palette[seed%palette.length];
    const shade = survey && (!survey.panorama || !finish?.[0]) ? color(survey.color) : finish?.[0] ? color(finish[0]) :
      neighborhoodFinish ? color(neighborhoodFinish) : wallColors[seed % wallColors.length];
    if (survey) profile.tint = shade.clone().lerp(white,survey.panorama ? .20 : .68);
    else if (neighborhoodFinish && !finish?.[0]) profile.tint = shade.clone().lerp(white,pannonian ? .12 : .38);
    const importedRoof = (form >> 3) & 7;
    const mappedRoof = survey?.panorama ? importedRoof || survey.roof : survey?.roof ?? importedRoof;
    // 5.6 and 8.6 are the importer's area-derived fallback heights.
    const unmeasured = (meters === 5.6 || meters === 8.6) && !(form & 64);
    const sides = ring.length === 4 && (pannonian || use === 1 && !mappedRoof && !survey) ?
      [0,1].map(i=>Math.hypot(ring[i+1][0]-ring[i][0],ring[i+1][1]-ring[i][1])) : [];
    const shortSpan = Math.min(...sides);
    const narrow = pannonian && shortSpan < Math.max(...sides)*.72;
    const longHouse = !pannonian && shortSpan >= 4 && shortSpan < Math.max(...sides)*.67;
    const inferredRoof = lowRise && ring.length <= 9 && area >= 36 && area < 235 && seed % 7 !== 0;
    const pitched = style < 4 && (mappedRoof > 0 ? mappedRoof !== 4 : Boolean(style & 2) || inferredRoof);
    const shape = !pitched ? 0 : mappedRoof || (narrow || longHouse || seed % 5 > 2 ? 1 : seed % 5 === 2 ? 3 : 2);
    const simpleRoof = shape && ring.length === 4;
    const compoundRoof = (mappedRoof || inferredRoof) && shape && !simpleRoof && ring.length <= 12 &&
      (area < 370 || survey?.rise);
    const observedRise = survey?.panorama && importedRoof ? undefined : survey?.rise;
    const roofRise = observedRise ?? (simpleRoof && longHouse ? Math.min(3.65,meters*.66,shortSpan*.46) :
      simpleRoof || compoundRoof ? pannonian && !mappedRoof ?
      Math.min(3.65,Math.sqrt(area)*((narrow ? .24 : .16) + (seed>>>4)%4*.037)) :
      Math.min(4.2,meters*.66,Math.sqrt(area)*(.25+seed%4*.047)) : 0);
    const cottage = lowRise && unmeasured && meters === 5.6 && (profile.zemun || townStreet || seed % 5 < 3);
    const houseFloors = pannonian && unmeasured ? (meters === 8.6 || !narrow && area >= 83 && (seed>>>7)%4 === 0 ? 2 : 1) : 0;
    const observedHeight = survey?.panorama && !unmeasured ? undefined : survey?.height;
    const wallHeight = observedHeight ?? (houseFloors ? (houseFloors === 2 ? 5.35 : 2.85) + (seed>>>3)%6*.15 :
      cottage ? 3.1 + seed % 5 * .16 : meters);
    if (survey?.levels && (!survey.panorama || observedHeight !== undefined)) profile.levels = survey.levels;
    else if (houseFloors) profile.levels = houseFloors;
    else if (cottage || (lowRise && unmeasured && seed % 4 === 0)) profile.levels = cottage ? 1 : 2;
    const elevationHeight = wallHeight - (form & 64 ? roofRise : 0);
    const eaves = (Math.max(...heights) + bottom) / 2 + elevationHeight;
    const apex = eaves + roofRise;
    const tiles = survey?.roofColor && (!survey.panorama || !finish?.[1]) ? color(survey.roofColor) :
      finish?.[1] ? color(finish[1]) : pitched ? townStreet && lowRise ? color(townTiles[townStreet][seed%4]) :
        roofColors[seed % roofColors.length] : concrete;
    const normal = signedArea > 0 ? -1 : 1;
    const localShop = (a,b)=>profile.zemun && zemunShopEdges(a,b);
    const commercial = use === 3 || profile.zemun && ring.some((a,i)=>localShop(a,ring[(i+1)%ring.length]));
    const fitted = commercial && shops && ring.some((a,i)=>shops(a,ring[(i+1)%ring.length]));
    const traditional = profile.zemun || pannonian || townStreet === 'obrenovac';
    const residential = !survey && !commercial && !landmark &&
      residentialWallFinish(profile,use,area,elevationHeight,style,finish?.[0],traditional,seed);
    if (residential) {
      profile.levels = Math.min(profile.levels,Math.floor(elevationHeight/2.55));
      if (residential === 9 && !finish?.[0]) profile.tint = clayTints[(seed >>> 20)%clayTints.length];
    }
    const primary = residential || pannonian || commercial && !fitted && !survey ?
      primaryStreetWall(ring,normal,roadIndex,buildingIndex,residential || pannonian ? 25 : 13,
        commercial ? localShop : undefined,Boolean(residential)) : -1;
    const span = i => {
      const a = ring[i], b = ring[(i+1)%ring.length];
      return Math.hypot(b[0]-a[0],b[1]-a[1]);
    };
    const shortEnd = i => simpleRoof && span(i) < .72 * span((i+1)%4);
    let residentialEntry = primary;
    if (residential && primary >= 0 && profile.levels <= 2 && use !== 2 && shortEnd(primary) &&
        (seed >>> 9) % 4 < (traditional ? 3 : 1)) {
      const adjacent = (primary + ((seed >>> 15) % 2 ? 1 : 3)) % 4;
      if (!wallFacesNeighbor(buildingIndex,ring[adjacent],ring[(adjacent+1)%4],normal,1.45)) residentialEntry = adjacent;
    }
    let hasRelief = false;

    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      if (length < 0.25) continue;
      const face = (u, y) => [a[0] + dx * u, y, a[1] + dz * u];
      if (photos && photos[i]?.face.box) {
        const {site,face:panel,reverse} = photos[i];
        const key = site.panorama ?? (site.atlas ? 'zemun'+site.atlas : 'townFrontage');
        if (!surveyed.has(key)) surveyed.set(key,panelLayer());
        const layer = surveyed.get(key);
        const plane = (u,y,lift) => [a[0]+dx*u-dz/length*lift*normal,y,a[1]+dz*u+dx/length*lift*normal];
        const [px,py,w,h] = panel.box;
        const [atlasWidth,atlasHeight] = site.atlasSize ?? [2048,1024];
        const left = (px+2)/atlasWidth, right = (px+w-2)/atlasWidth;
        const coverage = 1-(panel.clip ?? 0);
        const low = 1-(py+Math.round(h*coverage)-2)/atlasHeight, high = 1-(py+2)/atlasHeight;
        const uv = [[left,low],[right,low],[right,high],[left,high]];
        const grade = Math.min(heights[i],heights[(i+1)%ring.length]) + .04;
        const base = lerp(eaves,grade,coverage);
        const layout = facadeLayout(length,profile.family,(seed+i*5)%17,true,form&7);
        if (site.panorama && panel.clip) {
          // A separate yard barrier can hide the plinth in every usable frame.
          wall.quad(face(0,bottom),face(1,bottom),face(1,eaves),face(0,eaves),shade);
        } else {
          facades.add(a,b,bottom,eaves,heights[i],heights[(i+1)%ring.length],profile,layout,(seed+i*5)%17,signedArea>0);
        }
        if (panel.opening) {
          const [l,r,b,t] = panel.opening;
          layer.addRecessed(plane,0,1,base,eaves,uv,reverse,
            [{left:reverse ? 1-r : l,right:reverse ? 1-l : r,bottom:b,top:t}],.17);
        } else layer.add(plane,0,1,base,eaves,uv,reverse,.06);
        const observedPlane = (u,y,d) => plane(reverse ? 1-u : u,y,d);
        if (panel.awning) {
          const [left,right,metresAboveGround,depth] = panel.awning;
          const top = grade+metresAboveGround;
          for (let stripe=0;stripe<15;stripe++) {
            const a = lerp(left,right,stripe/15), b = lerp(left,right,(stripe+1)/15);
            const fabric = stripe%2 ? awningCanvas : awningGreen;
            trim.quad(observedPlane(a,top,.065),observedPlane(b,top,.065),
              observedPlane(b,top-.32,depth),observedPlane(a,top-.32,depth),fabric);
            trim.quad(observedPlane(a,top-.32,depth),observedPlane(b,top-.32,depth),
              observedPlane(b,top-.49,depth),observedPlane(a,top-.49,depth),fabric);
          }
        }
        for (const [center,width,rise,depth] of panel.dormers ?? []) {
          const half = width/length/2;
          const l = center-half, r = center+half;
          const left = observedPlane(l,eaves+.14,.04), right = observedPlane(r,eaves+.14,.04);
          const peak = observedPlane(center,eaves+rise,.04);
          const ridge = observedPlane(center,eaves+rise,-depth);
          wall.tri(left,right,peak,shade);
          roof.tri(left,peak,ridge,tiles);
          roof.tri(peak,right,ridge,tiles);
        }
        if (!site.panorama) boxRelief(trim,plane,0,1,eaves-.15,eaves,0,.28,site.atlas ? stoneSill : shade);
        if (panel.parapet) {
          const span = reverse ? [.21,.97] : [.03,.79];
          boxRelief(trim,plane,...span,eaves,eaves+.72,-.3,.06,shade);
          const center = lerp(...span,.53);
          const arch = [0,.5,1].map(t=>plane(center+(t-.5)*.16,eaves+.70+Math.sin(Math.PI*t)*.54,.065));
          trim.tri(...arch,shade);
        }
        continue;
      }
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
      const mappedShop = localShop(a,b);
      const street = mappedShop || length >= 3 && profile.family !== 7 &&
        (pannonian ? i === primary : streetFront(roadIndex,(a[0]+b[0])/2,(a[1]+b[1])/2,-dz/length*normal,dx/length*normal,
          profile.family === 3 ? 36 : 13));
      const phase = (seed + i*5)%17;
      // Narrow gables often address the street with windows and open from the yard.
      const yardEntry = pannonian && narrow && length === Math.min(...sides) && (seed>>>9)%3 !== 0;
      const gradeA = heights[i], gradeB = heights[(i+1)%ring.length];
      const shop = shops?.(a,b);
      const layout = (!residential || shop) &&
        facadeLayout(length,profile.family,phase,street && !yardEntry,commercial ? 3 : use);
      if (shop && layout.family < 7 && layout.bays < 32 && eaves - Math.max(gradeA,gradeB) >= 2.4) {
        const [fraction,kind] = shop;
        const bay = Math.min(layout.bays-1,Math.floor(fraction*layout.bays));
        layout.frontage = kind*32+bay;
        // The bake puts the display window at x=17..161 and y=96..218 in its bay.
        const recess = {left:bay+17/256,right:bay+161/256,high:1-96/256,low:1-218/256,depth:.20};
        facades.add(a,b,bottom,eaves,gradeA,gradeB,profile,layout,phase+(commercial ? 32 : 0),signedArea>0,recess);
        const front = (u,y,lift) => [a[0]+dx*u-dz/length*lift*normal,y,a[1]+dz*u+dx/length*lift*normal];
        const grade = lerp(gradeA,gradeB,(bay+.5)/layout.bays);
        const floorY = y => lerp(grade,eaves,y/profile.levels);
        const u = x => (bay+x)/layout.bays;
        if (Math.abs(gradeA-gradeB)/layout.bays < .30) {
          boxRelief(trim,front,u(.045),u(.955),floorY(.65),floorY(.69),0,kind===5 ? .66 : .28,kind===5 ? brick : canopy);
          boxRelief(trim,front,u(.66),u(.95),grade-.06,grade+.075,0,.24,stoneSill);
        }
        continue;
      }
      const slabFront = profile.family === 3 && length >= (profile.estateBlock ? 15 : 18);
      const oldStreet = profile.zemun && profile.family === 1 || profile.period || townStreet === 'obrenovac' && lowRise;
      const estateFront = slabFront && profile.estateBlock;
      const houseEntry = residential && i === residentialEntry;
      const eligible = street && (!hasRelief || estateFront) && length >= 4.5 &&
        Math.abs(gradeA-gradeB) < (estateFront ? 2.6 : .85) &&
        (residential ? houseEntry : lowRise || oldStreet || commercial || slabFront);
      const span = slabFront ? estateFront ? 84 : 352 : reliefSpan;
      const direction = Math.abs(dx) > Math.abs(dz) ? Math.sign(dx) : 2 * Math.sign(dz);
      const reliefKey = eligible &&
        `${Math.floor((a[0]+b[0])/span)},${Math.floor((a[1]+b[1])/span)},${estateFront ? 4+direction : Number(slabFront)}`;
      const decorate = mappedShop || eligible && !reliefCells.has(reliefKey);
      if (residential) {
        const house = residentialWallLayout(length,{
          primary:houseEntry,street,gable:shortEnd(i),blocked:!houseEntry && length >= 2.7 &&
            wallFacesNeighbor(buildingIndex,a,b,normal,1),
          traditional,levels:profile.levels,use,seed,edge:i,finish:residential,
        });
        const recessed = decorate && house.entry;
        facades.add(a,b,bottom,eaves,gradeA,gradeB,profile,house,house.phase,signedArea>0,recessed);
        if (decorate) {
          reliefCells.add(reliefKey);
          hasRelief = true;
          const {entry,balcony} = house;
          if (entry) {
            const grade = lerp(gradeA,gradeB,(entry.left+entry.right)/2);
            const lintel = lerp(grade,eaves,entry.high/profile.levels);
            const front = (u,y,lift) => [a[0]+dx*u-dz/length*lift*normal,y,a[1]+dz*u+dx/length*lift*normal];
            addHouseEntrance(trim,front,entry.left,entry.right,grade,lintel,seed,roadIndex,buildingIndex);
          }
          if (balcony) {
            const floorY = u => lerp(lerp(gradeA,gradeB,u),eaves,balcony.low/profile.levels);
            const front = (u,y,lift) => [a[0]+dx*u-dz/length*lift*normal,
              floorY(u)+y,a[1]+dz*u+dx/length*lift*normal];
            if (Math.min(floorY(balcony.left),floorY(balcony.right)) - Math.max(gradeA,gradeB) > 2.7) {
              boxRelief(trim,front,balcony.left,balcony.right,-.13,0,0,.58,stoneSill);
            }
          }
        }
        continue;
      }
      let recess;
      const loggia = decorate && slabFront ? loggiaBay(layout.bays,phase) : -1;
      const entrance = commercial && i === primary && layout.bays <= 32 && eaves - Math.max(gradeA,gradeB) >= 2.4 ?
        Math.floor(layout.bays/2) : -1;
      if (entrance >= 0) {
        layout.frontage = 224 + entrance;
        if (decorate) recess = {left:entrance+17/256,right:entrance+161/256,high:1-96/256,low:1-218/256,depth:.20};
      } else if (loggia >= 0) {
        // Set one stack back into the shell. The other bays use baked reveals.
        recess = {left:loggia+.071,right:loggia+.906,low:1,high:profile.levels-.10,depth:.38};
      } else if (decorate && layout.door >= 0 && (oldStreet || lowRise && phase%3 === 0)) {
        const bounds = [163,221,57,250];
        const bay = layout.door;
        recess = {left:bay+bounds[0]/256,right:bay+bounds[1]/256,high:1-bounds[2]/256,
          low:1-bounds[3]/256,depth:.19};
      }
      facades.add(a,b,bottom,eaves,gradeA,gradeB,profile,layout,phase,signedArea>0,recess);
      if (!decorate) continue;
      if (reliefKey) reliefCells.add(reliefKey);
      hasRelief = true;
      const front = (u,y,lift) => [a[0]+dx*u-dz/length*lift*normal,y,a[1]+dz*u+dx/length*lift*normal];
      const floorHeight = (eaves - (gradeA+gradeB)/2) / profile.levels;
      if (profile.period) {
        boxRelief(trim,front,.008,.992,eaves-.28,eaves-.10,0,.28,stoneSill);
        if (length >= 8 && profile.levels > 1) {
          const y = (gradeA+gradeB)/2 + floorHeight*.98;
          boxRelief(trim,front,.008,.992,y-.09,y+.04,0,.15,stoneSill);
        }
      } else if (entrance >= 0) {
        const u = fraction=>(entrance+fraction)/layout.bays;
        const grade = lerp(gradeA,gradeB,u(.75));
        const y = grade + floorHeight*.67;
        boxRelief(trim,front,u(.048),u(.95),y-.04,y+.08,0,.28,canopy);
      } else if (layout.door >= 0 && (lowRise || oldStreet)) {
        const {bays,door} = layout;
        const u = fraction => (door + fraction) / bays;
        const grade = lerp(gradeA,gradeB,u(.75));
        const threshold = pannonian ? .08 : floorHeight*.065;
        boxRelief(trim,front,u(.595),u(.92),grade+(pannonian ? -.035 : floorHeight*.018),grade+threshold,0,.25,stoneSill);
        if (pannonian) addHouseEntrance(trim,front,u(.58),u(.94),grade,grade+floorHeight*.84,seed,roadIndex,buildingIndex);
        if (oldStreet && !roofRise && length > 7) {
          boxRelief(trim,front,.01,.99,eaves-.19,eaves+.025,0,.25,stoneSill);
        }
        if ((oldStreet || !cottage && seed%3 === 1) && profile.levels >= 2 && length >= 6) {
          const sill = grade + floorHeight*1.27;
          boxRelief(trim,front,.13,.51,sill-.16,sill,0,.85,stoneSill);
          boxRelief(trim,front,.13,.51,sill,sill+.56,.76,.85,railColor);
        }
      } else if (slabFront) {
        const midGrade = (gradeA+gradeB)/2;
        const gradedFront = (u,y,lift) => front(u,y + (gradeB-gradeA)*(u-.5)*(eaves-y)/(eaves-midGrade),lift);
        for (let level=1;level<profile.levels;level++) {
          const y = midGrade + floorHeight*(level+.11);
          if (loggia >= 0) {
            boxRelief(trim,gradedFront,(loggia+.05)/layout.bays,(loggia+.93)/layout.bays,y-.13,y,-.38,.27,concrete);
          } else if (phase % 3 === 1) {
            boxRelief(trim,gradedFront,.028,.972,y-.11,y,0,.18,concrete);
          }
        }
      }
    }

    if (simpleRoof) {
      const vertices = ring.map(([x,z]) => [x,eaves,z]);
      const first = span(0) > span(1) ? 0 : 1;
      const [a,b,c,d] = Array.from({length:4}, (_,i) => vertices[(i+first)%4]);
      const gable = (...points) => {
        if (residential) {
          const [a,b] = points;
          facades.cap(points,profile,Math.hypot(b[0]-a[0],b[2]-a[2]),elevationHeight/profile.levels,
            residential,signedArea>0);
        } else if (points.length === 3) wall.tri(...points,shade);
        else wall.quad(...points,shade);
      };
      if (shape === 5) {
        const highC = [c[0],apex,c[2]], highD = [d[0],apex,d[2]];
        roof.quad(a,b,highC,highD,tiles);
        gable(b,c,highC);
        gable(d,a,highD);
        gable(c,d,highD,highC);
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
          if (shape === 2) {
            roof.tri(d,a,left,tiles);
            roof.tri(b,c,right,tiles);
          } else {
            gable(d,a,left);
            gable(b,c,right);
          }
        }
      }
    } else if (compoundRoof) {
      const faces = THREE.ShapeUtils.triangulateShape(ring.map(p=>new THREE.Vector2(...p)),[]);
      hippedRoof(roof,ring,faces,eaves,roofRise,tiles,7.5);
    } else {
      fill(roof,[ring],eaves,tiles);
    }
    if (lowRise && roofRise && simpleRoof) {
      if (hasRelief) for (let i=0;i<ring.length;i++) {
        const a = ring[i], b = ring[(i+1)%ring.length];
        const dx = b[0]-a[0], dz = b[1]-a[1], span = Math.hypot(dx,dz) || 1;
        const ledge = (u,y,d) => [a[0]+dx*u-dz/span*d*normal,y,a[1]+dz*u+dx/span*d*normal];
        trim.quad(ledge(0,eaves-.15,.27),ledge(1,eaves-.15,.27),ledge(1,eaves,.27),ledge(0,eaves,.27),tiles);
        trim.quad(ledge(0,eaves-.15,0),ledge(1,eaves-.15,0),ledge(1,eaves-.15,.27),ledge(0,eaves-.15,.27),tiles);
      }
      if (hasRelief ? seed%5 < 4 : seed%17 === 3) {
        const x1 = ring.reduce((sum,p)=>sum+p[0],0)/ring.length;
        const z1 = ring.reduce((sum,p)=>sum+p[1],0)/ring.length;
        const flue = (u,y,d) => [x1 + u,y,z1 + d];
        boxRelief(trim,flue,-.29,.29,eaves,apex+.43,-.29,.29,brick);
        boxRelief(trim,flue,-.37,.37,apex+.43,apex+.53,-.37,.37,flashing);
      }
    }
  }
  for (const [datum,area,style,use,finish,sides,plates] of massing) {
    const [x,z] = massingPoint(datum[0]);
    const seed = ((x*2047) ^ Math.imul(z*2047,1664525)) >>> 0;
    const samples = datum.map(point=>height(...massingPoint(point))).sort((a,b)=>a-b);
    const grade = samples[Math.floor(samples.length/2)];
    const form = use | (4 << 3);
    for (const [start,end,low,high] of sides) {
      const a = massingPoint(start), b = massingPoint(end);
      const dx = b[0]-a[0], dz = b[1]-a[1];
      const length = Math.hypot(dx,dz);
      const gradeA = low === 0 ? height(...a) : grade+low;
      const gradeB = low === 0 ? height(...b) : grade+low;
      const bottom = low === 0 ? Math.min(grade,gradeA,gradeB)-.3 : grade+low;
      const eaves = grade+high;
      const profile = facadeProfile({meters:high-low,style,form,finish},x,z,area,seed);
      const phase = seed % 17;
      const street = low === 0 && length >= 3 && streetFront(roadIndex,(a[0]+b[0])/2,(a[1]+b[1])/2,dz/length,-dx/length,13);
      const layout = facadeLayout(length,profile.family,phase,street,use);
      facades.add(a,b,bottom,eaves,Math.min(gradeA,eaves-1),Math.min(gradeB,eaves-1),profile,layout,phase,true);
    }
    for (const [offset,underside,shapes] of plates) {
      const shade = underside ? finish?.[0] ? color(finish[0]) : wallColors[seed%wallColors.length] :
        finish?.[1] ? color(finish[1]) : concrete;
      for (const shape of shapes) fill(roof,shape.map(ring=>ring.map(massingPoint)),grade+offset,shade,underside);
    }
  }
  wall.addTo(group, materials.walls, { shadow: true });
  roof.addTo(group, materials.roofs, { shadow: true });
  trim.addTo(group, materials.details);
  facades.render(group,materials.cityFacade);
  for (const [key,layer] of surveyed) layer.render(group,materials[key]);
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

function walkWidth(road, walks, side, t) {
  if (road.mode !== 0 || road.startY !== undefined) return 0;
  if (mappedSidewalk(road,side) === 1) return road.width >= 7 ? 2.15 : 1.5;
  return walks?.[side < 0 ? 0 : 1].some(([from,to])=>t>=from && t<=to) ? (road.width >= 7.3 ? 1.75 : 1.25) : 0;
}

function joinRoadEdge(join, road, sidewalks, pieces, point, height, step, surface, shade, paths, pathShade) {
  const {direction,next,nextDirection} = join;
  const walks = sidewalks.get(road), nextWalks = sidewalks.get(next);
  if (!walks && !nextWalks) return;
  const turn = (road.dx*next.dz-road.dz*next.dx)*direction*nextDirection;
  if (Math.abs(turn) < .002 || (road.form & 48) !== (next.form & 48)) return;
  const t = direction === 1 ? 1 : 0, nextT = nextDirection === 1 ? 0 : 1;
  if (!pieces.some(([from,to])=>t===1 ? to===1 : from===0)) return;
  const near = t===1 ? 1-1e-8 : 1e-8, far = nextT===1 ? 1-1e-8 : 1e-8;
  const outside = -Math.sign(turn);
  const outerSide = outside*direction, nextOuterSide = outside*nextDirection;
  const outerWidth = Math.min(walkWidth(road,walks,outerSide,near),walkWidth(next,nextWalks,nextOuterSide,far));
  if (!outerWidth && !(walkWidth(road,walks,-outerSide,near) && walkWidth(next,nextWalks,-nextOuterSide,far))) return;

  // Segment ribbons overlap on the inside of the turn. Bevel the exposed outside.
  const center = point(t,0), [cx,,cz] = center;
  const half = road.width/2, base = .168+Math.max(0,road.layer)*.006;
  const edge = (offset,lift) => {
    const x = cx-next.dz*offset*nextOuterSide, z = cz+next.dx*offset*nextOuterSide;
    return [point(t,offset*outerSide,lift),[x,height(x,z)+base+lift,z]];
  };
  const draw = (mesh, corners, lift, color) => {
    if (turn > 0) corners.reverse();
    drapePolygon(mesh,corners,height,base+lift,color,step);
  };
  draw(surface,[center,...edge(half,0)],0,shade);
  const band = (mesh, width, lift, color) => {
    const [a,b] = edge(half,lift), [c,d] = edge(half+width,lift);
    draw(mesh,[a,c,d,b],lift,color);
  };
  if (outerWidth) {
    band(paths,outerWidth,-.05,pathShade);
    band(paths,.16,-.012,curb);
  }
}

function roadMeshes(group, tile, height, materials, core, step, size, paint, measuredTrees) {
  const asphalt = batch(5,undefined,true,false,true);
  const paths = batch(3,undefined,true);
  const setts = batch(2,undefined,true);
  const verges = batch(3,undefined,true);
  const details = batch();
  const {walks:sidewalks,joins} = inferredSidewalks(tile,size);
  const atBoundary = ([x,z]) => x%size === 0 || z%size === 0 ||
    x>=core[0] && x<=core[1] && z>=core[2] && z<=core[3];
  const isAsphalt = road => !(road.form & 48) && road.name !== 'Magistratski trg';
  const clear = tile.tramTracks.length ? clearOfTramTracks(tile.tramTracks) : undefined;
  const {corners,junctions,bends} = roadCorners(tile.segments.filter(road=>road.mode===0 && road.startY===undefined),
    isAsphalt,atBoundary);
  const trunks = curbTrees(tile.segments,[
    ...tile.trees, ...measuredTrees.filter(tree=>tree[3]>=matureCanopyHeight),
    ...(tile.surcinRoadside?.trees ?? []), ...(tile.crossSectionTrees ?? []), ...(tile.surveyedTrees ?? []),
  ],tile.roadIndex);
  for (const road of tile.segments) {
    if (road.branko && road.branko !== 'approach') {
      if (road.branko !== 'walk') addBrankoDeck(road,asphalt,paths,details,roadColor,pathColor,height,tile.water);
      continue;
    }
    const { a, b, width, lanes, along, length, dx, dz, mode, layer, name, form, startY, endY } = road;
    const over = startY !== undefined;
    const paving = (form >> 4) & 3;
    const plaza = name === 'Magistratski trg' || name === 'Gospodska' && paving === 2;
    const surface = paving === 1 || plaza ? setts : mode === 2 ? verges :
      mode === 0 && !paving ? asphalt : paths;
    const shade = surface === asphalt ? roadColor : surface === verges ? dirtColor : pathColor;
    const half = width / 2;
    // Mapped footways can overlap the carriageway. Their common terrain plane needs distinct lifts.
    const base = (mode === 1 && !over && !layer ? .144 : .168) + Math.max(0,layer)*.006;
    const pieces = road.branko === 'approach' ? [[0,1]] : outsidePieces(a,b,core);
    if (!pieces.length) continue;
    const entire = pieces.length === 1 && pieces[0][0] === 0 && pieces[0][1] === 1;
    const turn = bends.get(road);
    const bed = surface === asphalt && !over && !layer && !road.branko && !(form & 64) && entire
      ? roadBed(road,turn,junctions,turn ? 5 : 7,trunks.get(road),
        clear && !clear((a[0]+b[0])/2,(a[1]+b[1])/2)) : undefined;
    const uv = surface === asphalt ? asphaltProfile(road,junctions,{bed}) : undefined;
    const point = (t, side, lift = 0) => {
      if (bed) side = bed.lateral(t*length,side);
      const x = lerp(a[0], b[0], t) - dz * side;
      const z = lerp(a[1], b[1], t) + dx * side;
      const y = over ? lerp(startY, endY, t) : height(x,z);
      return [x, y + base + lift, z];
    };
    const ribbon = (mesh,t0,t1,left,right,lift,color,endLeft=left,endRight=right,surfaceUV=mesh === asphalt ? uv : undefined) => {
      const corners=[point(t0,left,lift),point(t0,right,lift),point(t1,endRight,lift),point(t1,endLeft,lift)];
      if (mesh === paint) surfaceUV = stripeUV(corners);
      if (over) mesh.quad(...corners,color,surfaceUV);
      else drapePolygon(mesh,corners,height,base+lift,color,step,surfaceUV);
    };
    const walks = sidewalks.get(road);
    const town = nearbyTown(a[0],a[1]);
    const highStreet = town === 'obrenovac' && name === 'Miloša Obrenovića';
    const surcinArterial = town === 'surcin' && name === 'Vojvođanska';
    const pathShade = highStreet ? brickPavers : pathColor;
    const shoulder = mode === 0 && !over && road.name && width >= 4.7 && width <= 6.2 && !paving;
    const edgeWidth = shoulder ? .61 : surcinArterial && !over ? .48 : 0;
    const parking = road.curbParking ?? [];
    const join = joins.get(road);
    if (join && surface !== asphalt) joinRoadEdge(join,road,sidewalks,pieces,point,height,step,surface,shade,paths,pathShade);
    for (const [from,to] of pieces) {
      const steps = bed?.steps ?? Math.max(1, Math.ceil((to-from)*length/9));
      let cuts = parking.length ? [] : null;
      if (walks) for (const intervals of walks) for (const [start,end] of intervals) {
        if (start > from+1e-8 && start < to-1e-8) (cuts ??= []).push(start);
        if (end > from+1e-8 && end < to-1e-8) (cuts ??= []).push(end);
      }
      for (const {from:start,to:end,width} of parking) {
        for (const edge of [start,start+width*1.5,end-width*1.5,end]) {
          const t = edge/length;
          if (t > from && t < to) cuts.push(t);
        }
      }
      if (cuts) {
        for (let i=0;i<=steps;i++) cuts.push(lerp(from,to,i/steps));
        cuts.sort((a,b)=>a-b);
      }
      const count = cuts?.length ?? steps+1;
      const at = i => cuts?.[i] ?? lerp(from,to,i/steps);
      const wornProfiles = [];
      const sites = surface === asphalt ? roadDistressSites(road,{from,to,clear,junctions}) : [];
      // Keep the original triangles and their depth ordering against mapped footways.
      for (const site of sites) {
        const strips = [];
        for (let i=1;i<count && at(i-1)<site.to;i++) {
          if (at(i)>site.from) strips.push(i);
        }
        if (strips.some(i=>wornProfiles[i])) continue;
        const profile = asphaltProfile(road,junctions,{site,bed});
        for (const i of strips) wornProfiles[i] = profile;
      }
      const grow = (part,t) => part ? Math.max(0,Math.min(part.width,(t*length-part.from)/1.5,(part.to-t*length)/1.5)) : 0;
      for (let i = 1; i < count; i++) {
        const first = at(i-1);
        const last = at(i);
        if (last-first < 1e-8) continue;
        const mid = (first+last)/2, middle = mid*length;
        const left = walkWidth(road,walks,-1,mid), right = walkWidth(road,walks,1,mid);
        const leftBay = parking.length && parking.find(p=>p.side===-1 && p.from<middle && middle<p.to);
        const rightBay = parking.length && parking.find(p=>p.side===1 && p.from<middle && middle<p.to);
        const l0 = grow(leftBay,first), l1 = grow(leftBay,last);
        const r0 = grow(rightBay,first), r1 = grow(rightBay,last);
        if (left || right || edgeWidth) {
          const edge = left || right ? paths : verges;
          const lo = -half-(left || edgeWidth), hi = half+(right || edgeWidth);
          ribbon(edge,first,last,lo-l0,hi+r0,-.05,
            edge === paths ? pathShade : surcinArterial ? sandShoulder : verge,lo-l1,hi+r1);
        }
        ribbon(surface,first,last,-half,half,0,shade,-half,half,wornProfiles[i]);
        if (leftBay) ribbon(surface,first,last,-half-l0,-half,0,leftBay.bay ? parkingBayColor : parkingLaneColor,-half-l1,-half);
        if (rightBay) ribbon(surface,first,last,half,half+r0,0,rightBay.bay ? parkingBayColor : parkingLaneColor,half,half+r1);
        if (left) ribbon(paths,first,last,-half-l0-.16,-half-l0,-.012,curb,-half-l1-.16,-half-l1);
        if (right) ribbon(paths,first,last,half+r0,half+r0+.16,-.012,curb,half+r1,half+r1+.16);
        if (over) {
          for (const side of [-half,half]) {
            details.quad(point(first,side,-0.8),point(last,side,-0.8),point(last,side),point(first,side),concrete);
            details.quad(point(first,side,0.15),point(last,side,0.15),point(last,side,0.78),point(first,side,0.78),railColor);
          }
        }
      }
      if (lanes) {
        const breaks = road.curbLanes && curbBreaks(road).map(m=>m/length);
        // Preserve the dash phase around short curved OSM segments.
        for (let lane = 1; lane < lanes; lane++) {
          const markAt = t => {
            const [left,right] = travelEdges(road,t*length);
            return lerp(left,right,lane/lanes);
          };
          const side = -half + width * lane / lanes;
          const start = from * length + along, end = to * length + along;
          for (let mark = Math.floor(start/8)*8; mark < end; mark += 8) {
            const t0 = (Math.max(mark,start)-along)/length;
            const t1 = (Math.min(mark+2.5,end)-along)/length;
            if (t1 <= t0) continue;
            if (!breaks) {
              ribbon(paint,t0,t1,side-.07,side+.07,.021,white);
              continue;
            }
            const cuts = [t0,...breaks.filter(t=>t>t0 && t<t1),t1];
            for (let i=1;i<cuts.length;i++) {
              const a = markAt(cuts[i-1]), b = markAt(cuts[i]);
              ribbon(paint,cuts[i-1],cuts[i],a-.07,a+.07,.021,white,b-.07,b+.07);
            }
          }
        }
        continue;
      }
      if (mode !== 0 || paving || width < 7.3) continue;
      for (let d = from * length + 1; d + 2.8 < to*length; d += 10) {
        const first = d / length, last = (d+2.8) / length;
        ribbon(paint,first,last,-.061,.061,.014,white);
      }
    }
  }
  for (const corner of corners) {
    const {point:[x,z],a,b,rim} = corner;
    const base = .168+Math.max(0,a.road.layer)*.006;
    const uv = asphaltProfile(a.road,junctions,{edge:false});
    const point = (x,z,lift)=>[x,height(x,z)+base+lift,z];
    drawRoadCorner(corner,(x,z)=>point(x,z,0),
      (...vertices)=>drapePolygon(asphalt,vertices,height,base,roadColor,step,uv));
    if (!corner.outer || a === b) continue;
    const walk = (arm,side)=>walkWidth(arm.road,sidewalks.get(arm.road),side*(arm.t ? -1 : 1),arm.t ? 1-1e-8 : 1e-8);
    const width = Math.min(walk(a,1),walk(b,-1));
    if (!width) continue;
    const pathShade = nearbyTown(x,z) === 'obrenovac' && a.road.name === 'Miloša Obrenovića' ? brickPavers : pathColor;
    const at = ([dx,dz],width,lift)=>{
      const scale = 1+width/Math.hypot(dx,dz);
      return point(x+dx*scale,z+dz*scale,lift);
    };
    const band = (mesh,width,lift,shade)=>{
      for (let i=1;i<rim.length;i++) drapePolygon(mesh,
        [at(rim[i-1],0,lift),at(rim[i],0,lift),at(rim[i],width,lift),at(rim[i-1],width,lift)],
        height,base+lift,shade,step);
    };
    band(paths,width,-.05,pathShade);
    band(paths,.16,-.012,curb);
  }
  const oldTown = tile.key === '-3_-2' || tile.key === '-3_-3';
  addTramTracks(tile.tramTracks,paths,details,height,step,core);
  if (tile.surcinRoadside) addOverheadWires(details,tile.surcinRoadside.poles,height);
  addRealmSurfaces(group,tile.realm.surfaces ?? [],height,materials,step,{paths,setts,verges},oldTown);
  if (tile.realm.parkingBays) addRealmSurfaces(group,tile.realm.parkingBays,height,materials,step,{paths,setts,verges},oldTown);
  paths.addTo(group, materials.paths);
  asphalt.addTo(group, materials.asphalt);
  setts.addTo(group, materials.setts);
  verges.addTo(group, materials.verges);
  details.addTo(group, materials.details);
}

function tileTrees(group, tile, height, tree, core, size, measuredTrees) {
  const [geometry, side, front, shrubMaterial, crownMaterial] = tree;
  const [west, east, north, south] = core;
  const surveyedTrees = (tile.surveyedTrees ?? []).filter(([x,z])=>
    !tile.trees.some(([px,pz])=>Math.hypot(x-px,z-pz)<3));
  const localTrees = [...(tile.surcinRoadside?.trees ?? []),...surveyedTrees];
  // The narrow roadside tree stands between the mapped footway and Vojvođanska in the geolocated street photo.
  const poplar = [-13610,2649];
  if (tile.key === '-9_1') localTrees.push(poplar);
  const estimates = measuredTrees.filter(([x,z,,,width])=>
    !localTrees.some(([px,pz])=>Math.hypot(px-x,pz-z) < width/2+3));
  const measuredStems = new Set(estimates.map(([x,z])=>`${x},${z}`));
  const positions = tile.trees.filter(([x,z])=>!measuredStems.has(`${x},${z}`));
  for (const [x,z,height,width] of surveyedTrees) positions.push([x,z,1,height,width]);
  for (const [x,z,height,width] of tile.crossSectionTrees ?? []) positions.push([x,z,1,height,width]);
  // Sink the trunk of the existing broadleaf card to bring foliage down to the bank.
  for (const [x,z,height,width] of tile.understory ?? []) positions.push([x,z,1,height,width,height*.43]);
  if (tile.key === '-9_1' && !positions.some(([x,z])=>Math.hypot(x-poplar[0],z-poplar[1]) < 4)) {
    positions.push([...poplar,4]);
  }
  for (const [x,z] of tile.surcinRoadside?.trees ?? []) {
    if (!positions.some(([px,pz])=>Math.hypot(px-x,pz-z) < 6)) positions.push([x,z,1]);
  }
  const used = new Set(tile.trees.map(([x,z])=>`${Math.round(x/3)},${Math.round(z/3)}`));
  for (const [x,z] of tile.treeRows) {
    const key = `${Math.round(x/3)},${Math.round(z/3)}`;
    if (used.has(key) || measuredStems.has(`${x},${z}`) || tile.buildingIndex.at(x,z).some(b=>b.distance(x,z)<.8)) continue;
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
  for (const rings of tile.parks) {
    const ring = rings[0], contains = parkInterior(rings);
    const xs = ring.map(point => point[0]), zs = ring.map(point => point[1]);
    const minX = Math.max(tile.left, Math.min(...xs)), maxX = Math.max(...xs);
    const minZ = Math.max(tile.top, Math.min(...zs)), maxZ = Math.max(...zs);
    for (let z = minZ + 17; z < maxZ; z += 32) {
      for (let x = minX + 16; x < maxX; x += 31) {
        const px = x + Math.sin(z*13.63+x*0.51)*10;
        const pz = z + Math.cos(x*2.44+z*3.27)*10;
        if (contains(px,pz,true)) {
          positions.push([px,pz]);
        }
      }
    }
  }
  const outsideCore = ([x,z]) => x < west || x > east || z < north || z > south;
  const measured = spatialIndex(12);
  for (const tree of estimates) {
    const [x,z,,canopyHeight,width] = tree;
    positions.push(tree);
    if (canopyHeight >= matureCanopyHeight) measured.insert(tree,[tree],width/2+1);
  }
  const shrubs = [];
  for (const [x,z,shrub,height,width] of tile.realm.planting ?? []) {
    // Let a measured crown take precedence over the inferred garden plant.
    if (measured.at(x,z).some(([px,pz,,,measuredWidth])=>Math.hypot(px-x,pz-z) < (shrub ? 1.25 : measuredWidth/2+1))) continue;
    if (shrub) shrubs.push([x,z,1]);
    else positions.push([x,z,1,height,width]);
  }
  for (const row of tile.realm.barriers ?? []) if (row[0] === 2 || row[0] === 5) {
    for (const {length,point} of barrierSegments(row)) {
      const count = Math.ceil(length/1.12);
      for (let i=0;i<count;i++) shrubs.push([...point((i+.5)*length/count,0),0]);
    }
  }
  const plantingPositions = shrubs.filter(outsideCore);
  const matrix = new THREE.Object3D();
  if (plantingPositions.length) {
    const planting = new THREE.InstancedMesh(geometry,shrubMaterial,plantingPositions.length*2);
    for (const [index,[x,z,yard]] of plantingPositions.entries()) {
      const hash = Math.sin(x * 12.79 + z * 16.3);
      matrix.scale.set(1.53+yard*.39+hash*.17,1.12+yard*.21+hash*.13,1);
      matrix.position.set(x,height(x,z)-.02,z);
      for (let i=0;i<2;i++) {
        matrix.rotation.y = hash*2.9+i*Math.PI/2;
        matrix.updateMatrix();
        planting.setMatrixAt(index*2+i,matrix.matrix);
      }
    }
    group.add(planting);
  }
  for (const [x,z] of woodlandTrees(tile,size)) positions.push([x,z,3]);
  const filtered = positions.filter(outsideCore);
  if (!filtered.length) return;
  const mature = ([,,,height,,sink]) => height >= matureCanopyHeight || sink > 0;
  const matureCount = filtered.filter(mature).length;
  const looseCount = filtered.length-matureCount;
  const billboards = looseCount ? [side,front].map(material=>new THREE.InstancedMesh(geometry,material,looseCount)) : [];
  const crowns = matureCount ? new THREE.InstancedMesh(geometry,crownMaterial,matureCount*2) : null;
  let matureIndex = 0, looseIndex = 0;
  for (const row of filtered) {
    const [x,z,yard,canopyHeight,canopyWidth,sink=0] = row;
    const hash = Math.sin(x * 12.79 + z * 16.3);
    const usesCrown = mature(row);
    const scale = canopyHeight ?? (yard === 4 ? 15.2 : yard === 3 ? lerp(6.8,13.2,hash * .5 + .5) :
      lerp(yard ? 3.25 : 4.6, yard ? 6.2 : 10.5,hash * .5 + .5));
    const width = scale * (yard === 4 ? .27 : yard === 3 ? .92 : .82);
    // Remove the stock silhouette's clear margins from explicitly sized short trees.
    const shortSized = canopyHeight && !usesCrown;
    const cardHeight = shortSized ? scale*384/356 : scale;
    matrix.position.set(x,height(x,z)+.04-sink-(shortSized ? cardHeight*14/384 : 0),z);
    for (let i = 0; i < 2; i++) {
      const cardWidth = treeCardSpans[i][1];
      const placedWidth = usesCrown ? canopyWidth : shortSized ?
        canopyWidth*cardWidth/stockCrownWidths[i] : width*cardWidth/384;
      matrix.scale.set(placedWidth,cardHeight,scale);
      matrix.rotation.y = hash * 4.4 + i * Math.PI / 2;
      matrix.updateMatrix();
      if (usesCrown) crowns.setMatrixAt(matureIndex++,matrix.matrix);
      else billboards[i].setMatrixAt(looseIndex,matrix.matrix);
    }
    if (!usesCrown) looseIndex++;
  }
  group.add(...billboards);
  if (crowns) group.add(crowns);
}

export function buildCityTile(tile, height, materials, core, step, size, hasLandmark) {
  const group = new THREE.Group();
  tile.surcinRoadside = surcinRoadside(tile,size);
  group.name = `Belgrade tile ${tile.key}`;
  terrainMesh(group, tile, height, materials, core, step, size);
  const water = batch();
  for (const { rings, level } of tile.water) fill(water,rings,level,white);
  water.addTo(group, materials.water);
  buildingMeshes(group, tile, height, materials, hasLandmark);
  const paint = batch(1);
  const measuredTrees = [...urbanTrees(tile.urbanCanopy,tile.left,tile.top)];
  roadMeshes(group, tile, height, materials, core, step, size, paint, measuredTrees);
  addStreetMeshes(group,tile.street,height,materials,step,paint,tile.realm.barriers,tile.parking,tile.wires);
  paint.addTo(group,materials.roadPaint);
  tileTrees(group, tile, height, materials.tree, core, size, measuredTrees);
  addWoodland(group, tile, height, size, materials);
  return group;
}
