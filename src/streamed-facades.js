import * as THREE from 'three';
import { residentialShader } from './residential-facades.js';

const houses = 0, oldTown = 1, interwar = 2, slabs = 3, infill = 4, office = 5, service = 6, blank = 7;
const baysInMeters = [3.9, 5.2, 3.8, 4.2, 4.2, 5.6, 6.5, 5.5];
const warm = ['#fff1e1','#edecdf','#fbe0c9','#e3e8df','#f4edda','#edddca'].map(hex=>new THREE.Color(hex));
const housePalette = ['#fff7e6','#dfa88a','#eec782','#bdcfab','#eee7dc','#d2b8a6','#b5cdd3','#eee0bf']
  .map(hex=>new THREE.Color(hex));
const cool = ['#e8e7df','#f3f0e6','#e0e3db','#e9e1d7','#eeeae0'].map(hex=>new THREE.Color(hex));
const white = new THREE.Color('#ffffff');
const floorMeters = [3.1,3.35,3.25,3,3,3.35,4,3];

// OSM footprint starts for documented frontages along the Kralja Milana approach.
const periodFrontages = new Set([
  '441.5,1187.5', // Officers' Cooperative, 1908
  '463,1271', // Officers' Club, 1895
  '548,1352.5', // Manjež, nineteenth-century core
  '484.5,1114.5', // Devanka Palace, 1929
  '543.5,1255.5', // Vračar Improvement Society, 1902
  '568.5,1106.5', // Journalists' Association, 1934
]);

export function facadeProfile({meters,style,form,finish,ring}, x, z, area, seed) {
  const use = form & 7;
  const roof = (form >> 3) & 7;
  const zemun = x > -4550 && x < -3100 && z > -3800 && z < -2480;
  const westBank = x > -10100 && x < -1600 && z > -2460 && z < 3350;
  const innerCity = x > -1500 && x < 3100 && z > -1050 && z < 3650;
  // The east-bank bounds cover surveyed estate groups, where repeated apartment
  // footprints can support the inference even when OSM omits the year and cladding.
  const konjarnik = x > 3540 && x < 4450 && z > 3510 && z < 4025;
  const karaburma = x > 3880 && x < 4780 && z > 435 && z < 570;
  const kovaca = x > 3820 && x < 4120 && z > 2640 && z < 2745 &&
    use === 2 && meters > 30 && area >= 425 && area <= 500;
  const period = x > 420 && x < 590 && z > 1060 && z < 1390 && periodFrontages.has([x,z].join(','));
  const concreteFinish = finish?.[0] === '#b4b1a7';
  const brickFinish = finish?.[0] === '#ab7964';
  const estateBlock = (konjarnik || karaburma) && use === 2 && meters >= 12.8 &&
    area >= 170 && area <= 1450 && ring?.length >= 4 && ring.length <= (konjarnik ? 12 : 18);
  const slabCladding = !brickFinish && (roof === 0 || roof === 4) &&
    (estateBlock || westBank && meters >= 13 && (use === 2 || use === 0 && area >= 240) ||
      concreteFinish && use === 2 && meters >= 12.8);
  let family;
  if (use === 6 || area < 22) family = blank;
  else if (use === 4) family = service;
  else if (use === 5) family = office;
  else if (period) family = interwar;
  else if (kovaca) family = infill;
  else if (slabCladding) family = slabs;
  else if (use === 3) family = meters > 24 ? office : area > 950 ? service : zemun ? oldTown : infill;
  else if (use === 1 || meters < 7.3) family = zemun ? oldTown : houses;
  else if (zemun && meters < 17) family = seed % 6 ? oldTown : infill;
  else if (innerCity && meters < 27) family = brickFinish || style & 1 && seed % 5 < 3 ? infill : interwar;
  else if (use === 2 || style & 1) family = infill;
  else family = meters < 10 ? houses : seed % 3 ? interwar : infill;

  const palette = family <= oldTown ? housePalette : [slabs,office,service].includes(family) ? cool : warm;
  const tint = finish?.[0] ? new THREE.Color(finish[0]).lerp(white,.72) : palette[seed % palette.length];
  const levels = family === service || family === blank ? 1 :
    Math.max(1, Math.round((meters - .6) / floorMeters[family]));
  return {family,tint,levels,zemun,period,estateBlock};
}

export function loggiaBay(bays, phase) {
  const pattern = phase % 3;
  if (pattern === 2) return -1;
  // Match the bay spacing in the shader. Pick a central bay for the modeled reveal.
  const spacing = 2 + pattern;
  const middle = Math.floor((bays-1)/2);
  for (let offset = 0; offset < spacing; offset++) {
    const bay = (middle + offset) % bays;
    if ((bay + Math.floor(phase/3)) % spacing === pattern) return bay;
  }
  return -1;
}

export function facadeMaterial(map) {
  const material = new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:.87,side:THREE.DoubleSide});
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 facadeStyle;
        varying vec3 vFacadeStyle;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vFacadeStyle = facadeStyle;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFacadeStyle;
        ${residentialShader}`)
      .replace('#include <map_fragment>', `
        #ifdef USE_MAP
        float family = floor(vFacadeStyle.x + .5);
        float style = floor(vFacadeStyle.y + .5);
        float frontage = floor(vFacadeStyle.z + .5);
        float displayGlass = 0.0;
        vec2 facadeUV = vMapUv;
        // Evaluate gradients before selecting a layout or wrapping an atlas cell.
        vec2 dx = dFdx(facadeUV), dy = dFdy(facadeUV);
        if (family >= 8.0) {
          diffuseColor.rgb = houseColor(map,facadeUV,dx,dy,family,style,frontage,diffuseColor.rgb);
        } else {
        float phase = mod(style,32.0);
        float shop = floor(frontage / 32.0);
        bool commercial = frontage == 1.0 || shop == 7.0 || (style >= 32.0 && shop > 0.0);
        vec2 scale = vec2(240.0,112.0) / vec2(2048.0,1024.0);
        vec2 footprint = abs(dx) + abs(dy);
        float bay = floor(facadeUV.x);
        float storey = floor(facadeUV.y);
        bool periodWall = family == 1.0 || family == 2.0;
        float variant = periodWall ? step(.5, fract(phase*.381)) :
          step(.55, fract(bay * .317 + phase * .263 + (family < 1.5 ? 0.0 : storey * .381)));
        float row = variant;
        if (family == 3.0 && storey > 0.0) {
          float pattern = mod(phase,3.0);
          bool loggia = pattern < 2.0 && mod(bay + floor(phase/3.0),2.0+pattern) == pattern;
          row = loggia ? 1.0 + 6.0 * step(.69,fract(storey*.618 + bay*.381 + phase*.217)) :
            pattern == 1.0 ? 0.0 : 6.0;
        }
        if (storey <= 0.0) {
          bool entrance = shop == 0.0 && frontage > 1.5 && bay == frontage - 2.0;
          row = commercial ? 4.0 + step(.70,fract(bay*.618+phase*.381)) : entrance ? 3.0 : 2.0;
          if (!commercial && (family < 1.5 || (family == 2.0 && !entrance))) row += variant * 4.0;
        }
        bool fittedBay = shop > 0.0 && storey == 0.0 && bay == mod(frontage,32.0);
        bool mappedDisplay = fittedBay && shop < 7.0;
        float column = fittedBay ? 7.0 : family;
        vec2 cell = vec2(column / 8.0, 1.0 - ((fittedBay ? shop : row)+1.0) / 8.0);
        vec2 fraction = vec2(fract(facadeUV.x), fract(max(0.0,facadeUV.y)));
        vec2 texelFootprint = footprint * vec2(240.0,112.0);
        float inset = clamp(max(texelFootprint.x,texelFootprint.y)*.7 - 8.0,0.0,28.0);
        vec2 margin = inset / vec2(240.0,112.0);
        fraction = clamp(fraction,margin,1.0-margin);
        vec2 sampleUV = cell + vec2(.00390625,.0078125) + fraction * scale;
        vec3 facadeColor = textureGrad(map,sampleUV,dx*scale,dy*scale).rgb;
        // The final mips mix unrelated buildings. Settle to each family's masonry tone.
        vec3 distant = family == 5.0 ? vec3(.20,.25,.27) : family == 3.0 ? vec3(.46,.45,.42) :
          family == 4.0 ? vec3(.46,.31,.24) : vec3(.51,.48,.42);
        float minified = smoothstep(.20,.46,max(footprint.x,footprint.y));
        float ground = mix(.66, 1.0, smoothstep(0.0,.14,facadeUV.y));
        float patina = family == 3.0 ? .91 + .16 * fract(bay*.618 + storey*.382 + phase*.137) : 1.0;
        if (mappedDisplay) diffuseColor.rgb = mix(diffuseColor.rgb,vec3(1.),.45);
        diffuseColor.rgb *= mix(facadeColor * patina,distant,minified) * ground;
        bool plainDisplay = commercial && row == 4.0 && storey == 0.0;
        displayGlass = float((fittedBay || plainDisplay) &&
          fraction.x > .064 && fraction.x < .942 && fraction.y > .15 && fraction.y < .61);
        }
        #endif
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        #ifdef USE_MAP
        roughnessFactor = mix(roughnessFactor,.43,displayGlass);
        #endif
      `);
  };
  return material;
}

export function streetFront(roads, x, z, nx, nz, setback = 13) {
  return roads.at(x,z).some(road => {
    if (road.mode === 2 || road.startY !== undefined) return false;
    const dx = road.a[0]-x, dz = road.a[1]-z;
    const t = THREE.MathUtils.clamp(-(dx*road.dx+dz*road.dz),0,road.length);
    const ox = dx+road.dx*t, oz = dz+road.dz*t;
    const gap = ox*ox+oz*oz;
    const facing = ox*nx+oz*nz;
    return facing>0 && facing*facing>gap*.2704 && gap<(road.width/2+setback)**2;
  });
}

export function facadeNeighbor(buildings,x,z,footprintsOnly = false) {
  return buildings.at(x,z).some(shape => {
    // Parking and street fixtures exist in the collision view and must not change a house plan.
    if (footprintsOnly && shape.kind !== 'building') return false;
    const bounds = shape.bounds;
    if (bounds && (x < bounds[0]-.25 || x > bounds[1]+.25 || z < bounds[2]-.25 || z > bounds[3]+.25)) return false;
    return shape.distance(x,z)<.25;
  });
}

// Choose one accessible elevation. Side walls and walls facing a neighbor stay unsigned.
export function primaryStreetWall(ring, normal, roads, buildings, setback, authored, footprintsOnly) {
  let selected = -1, best = -Infinity;
  for (let i=0;i<ring.length;i++) {
    const a = ring[i], b = ring[(i+1)%ring.length];
    const dx = b[0]-a[0], dz = b[1]-a[1], length = Math.hypot(dx,dz);
    if (length < 3.8) continue;
    const nx = -dz/length*normal, nz = dx/length*normal;
    const x = (a[0]+b[0])/2, z = (a[1]+b[1])/2;
    const fitted = authored?.(a,b);
    let score = best;
    if (!fitted) for (const road of roads.at(x,z)) {
      if (road.mode === 2 || road.startY != null || road.layer) continue;
      const alignment = Math.abs(road.dx*dx+road.dz*dz)/length;
      if (alignment < .67) continue;
      const t = THREE.MathUtils.clamp((x-road.a[0])*road.dx+(z-road.a[1])*road.dz,0,road.length);
      const ox = road.a[0]+road.dx*t-x, oz = road.a[1]+road.dz*t-z;
      const gap = ox*ox+oz*oz;
      const facing = ox*nx+oz*nz;
      if (gap < .0625 || gap > (road.width/2+setback)**2 || facing < 0 || facing*facing < gap*.4225) continue;
      score = Math.max(score,Math.min(length,18)*.38 - Math.sqrt(gap) + alignment*3 + (road.mode === 0 ? 9 : 0));
    }
    if (!fitted && score <= best) continue;
    const probeX = x+nx*1.25, probeZ = z+nz*1.25;
    if (facadeNeighbor(buildings,probeX,probeZ,footprintsOnly)) continue;
    if (fitted) return i;
    selected = i;
    best = score;
  }
  return selected;
}

export function facadeLayout(length, family, phase, street, use) {
  const plain = length < 2.65;
  const bays = plain ? 1 : Math.max(1,Math.round(length/baysInMeters[family]));
  const door = street && use !== 3 ? phase % bays : -1;
  const frontage = street && use === 3 ? 1 : door >= 0 ? door+2 : 0;
  return {bays,door,frontage,family:plain ? blank : family};
}

// Families 0–7 use the atlas floor grid and pack storefront row and bay into one byte.
// Residential families pack a whole-wall plan, mirror flag and width into the same attribute.
export function facadeBatch() {
  const positions = [], colors = [], uv = [], styles = [], indices = [];
  return {
    cap(points, profile, length, floorHeight, family, reverse) {
      const start = positions.length/3;
      const {levels,tint} = profile;
      const u = points.map(([x,,z]) =>
        ((x-points[0][0])*(points[1][0]-points[0][0]) +
         (z-points[0][2])*(points[1][2]-points[0][2])) / (length*length));
      for (const [i,point] of points.entries()) {
        positions.push(...point);
        uv.push(u[i],levels + (point[1]-points[0][1])/floorHeight);
        colors.push(tint.r,tint.g,tint.b);
        styles.push(family,0,Math.min(255,Math.round(length*4)));
      }
      if (reverse) indices.push(start,start+2,start+1);
      else indices.push(start,start+1,start+2);
      if (points.length === 4) {
        if (reverse) indices.push(start,start+3,start+2);
        else indices.push(start,start+2,start+3);
      }
    },
    add(a,b,bottom,top,gradeA,gradeB,profile,layout,phase,reverse,recess) {
      const {tint,levels} = profile;
      const {family,bays,frontage} = layout;
      const floorA = levels*(bottom-gradeA)/Math.max(1,top-gradeA);
      const floorB = levels*(bottom-gradeB)/Math.max(1,top-gradeB);
      if (!recess) {
        const start = positions.length/3;
        positions.push(a[0],bottom,a[1],b[0],bottom,b[1],b[0],top,b[1],a[0],top,a[1]);
        uv.push(0,floorA,bays,floorB,bays,levels-.0001,0,levels-.0001);
        for (let corner=0;corner<4;corner++) {
          colors.push(tint.r,tint.g,tint.b);
          styles.push(family,phase,frontage);
        }
        if (reverse) indices.push(start,start+2,start+1,start,start+3,start+2);
        else indices.push(start,start+1,start+2,start,start+2,start+3);
        return;
      }
      const {lerp} = THREE.MathUtils;
      const dx = b[0]-a[0], dz = b[1]-a[1];
      const direction = (reverse ? -1 : 1) / Math.hypot(dx,dz);
      const base = x => lerp(floorA,floorB,x/bays);
      const vertex = (x,y,depth) => {
        const u = x/bays, grade = lerp(gradeA,gradeB,u);
        positions.push(a[0]+dx*u+dz*direction*depth,
          y == null ? bottom : lerp(grade,top,y/levels),a[1]+dz*u-dx*direction*depth);
        uv.push(x,Math.min(y ?? base(x),levels-.0001));
        colors.push(tint.r,tint.g,tint.b);
        styles.push(family,phase,frontage);
      };
      const quad = (x0,x1,y0,y1) => {
        if (x1 <= x0) return;
        const start = positions.length/3;
        vertex(x0,y0,0); vertex(x1,y0,0); vertex(x1,y1,0); vertex(x0,y1,0);
        if (reverse) indices.push(start,start+2,start+1,start,start+3,start+2);
        else indices.push(start,start+1,start+2,start,start+2,start+3);
      };
      // Keep the same elevation UV across the reveal and move only the opening into the wall.
      const {left,right,low,high,depth} = recess;
      quad(0,left,null,levels);
      quad(right,bays,null,levels);
      quad(left,right,null,low);
      quad(left,right,high,levels);
      const corners = [[left,low],[right,low],[right,high],[left,high]];
      const start = positions.length/3;
      for (const point of corners) vertex(...point,depth);
      for (const point of corners) vertex(...point,0);
      const triangles = [0,1,2,0,2,3,4,5,1,4,1,0,5,6,2,5,2,1,6,7,3,6,3,2,7,4,0,7,0,3];
      for (let i=0;i<triangles.length;i+=3) {
        indices.push(start+triangles[i],start+triangles[i+(reverse ? 2 : 1)],start+triangles[i+(reverse ? 1 : 2)]);
      }
    },
    render(group,material) {
      if (!indices.length) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      geometry.setAttribute('facadeStyle',new THREE.Uint8BufferAttribute(styles,3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry,material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    },
  };
}
