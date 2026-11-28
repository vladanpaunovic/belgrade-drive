import * as THREE from 'three';

const houses = 0, oldTown = 1, interwar = 2, slabs = 3, infill = 4, office = 5, service = 6, blank = 7;
const baysInMeters = [3.9, 5.2, 3.8, 4.2, 4.2, 5.6, 6.5, 5.5];
const warm = ['#fff1e1','#edecdf','#fbe0c9','#e3e8df','#f4edda','#edddca'].map(hex=>new THREE.Color(hex));
const cool = ['#e8e7df','#f3f0e6','#e0e3db','#e9e1d7','#eeeae0'].map(hex=>new THREE.Color(hex));
const white = new THREE.Color('#ffffff');
const floorMeters = [3.1,3.35,3.25,3,3,3.35,4,3];

export function facadeProfile({meters,style,form,finish}, x, z, area, seed) {
  const use = form & 7;
  const zemun = x > -4550 && x < -3100 && z > -3800 && z < -2480;
  const westBank = x > -10100 && x < -1600 && z > -2460 && z < 3350;
  const innerCity = x > -1500 && x < 3100 && z > -1050 && z < 3650;
  let family;
  if (use === 6 || area < 22) family = blank;
  else if (use === 4) family = service;
  else if (use === 5) family = office;
  else if (use === 3) family = meters > 24 ? office : area > 950 ? service : zemun ? oldTown : infill;
  else if (use === 1 || meters < 7.3) family = zemun ? oldTown : houses;
  else if (westBank && meters >= 13 && (use === 2 || area >= 240)) family = slabs;
  else if (zemun && meters < 17) family = seed % 6 ? oldTown : infill;
  else if (innerCity && meters < 27) family = style & 1 && seed % 5 < 3 ? infill : interwar;
  else if (use === 2 || style & 1) family = meters > 23 && seed % 4 < 3 ? slabs : infill;
  else family = meters < 10 ? houses : seed % 3 ? interwar : infill;

  const palette = [slabs,office,service].includes(family) ? cool : warm;
  const tint = finish?.[0] ? new THREE.Color(finish[0]).lerp(white,.72) : palette[seed % palette.length];
  const levels = family === service || family === blank ? 1 :
    Math.max(1, Math.round((meters - .6) / floorMeters[family]));
  return {family,tint,levels};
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
        varying vec3 vFacadeStyle;`)
      .replace('#include <map_fragment>', `
        float family = floor(vFacadeStyle.x + .5);
        float phase = floor(vFacadeStyle.y + .5);
        float frontage = floor(vFacadeStyle.z + .5);
        // Unwrapped gradients keep atlas mips stable across bay seams.
        vec2 facadeUV = vMapUv;
        vec2 scale = vec2(.1171875, .140625);
        float bay = floor(facadeUV.x);
        float storey = floor(facadeUV.y);
        float variant = step(.48, fract((bay + 1.0) * .618 + storey * .381 + phase * .263));
        float row = variant;
        if (storey <= 0.0) {
          float entrance = mod(bay + phase, 3.0);
          row = frontage > 2.5 ? 4.0 + step(.73,fract((bay+phase)*.381)) :
            frontage > .5 && (entrance < .5 || frontage > 1.5) ? 3.0 : 2.0;
        }
        vec2 cell = vec2(family / 8.0, 1.0 - (row+1.0) * .15625);
        vec2 fraction = vec2(fract(facadeUV.x), clamp(facadeUV.y,0.0,1.0));
        if (storey > 0.0) fraction.y = fract(facadeUV.y);
        vec2 sampleUV = cell + vec2(.00390625,.0078125) + fraction * scale;
        vec4 facadeColor = textureGrad(map,sampleUV,dFdx(facadeUV)*scale,dFdy(facadeUV)*scale);
        float ground = mix(.71, 1.0, smoothstep(0.0,.18,facadeUV.y));
        diffuseColor *= vec4(facadeColor.rgb * ground, 1.0);
      `);
  };
  return material;
}

export function streetFront(roads, x, z, nx, nz) {
  return roads.at(x,z).some(road => {
    if (road.mode === 2 || road.startY !== undefined) return false;
    const dx = road.a[0]-x, dz = road.a[1]-z;
    const t = THREE.MathUtils.clamp(-(dx*road.dx+dz*road.dz),0,road.length);
    const ox = dx+road.dx*t, oz = dz+road.dz*t;
    const gap = ox*ox+oz*oz;
    const facing = ox*nx+oz*nz;
    return facing>0 && facing*facing>gap*.2704 && gap<(road.width/2+13)**2;
  });
}

// One indexed shell quad per wall. The shared atlas supplies the full floor grid.
export function facadeBatch() {
  const positions = [], colors = [], uv = [], styles = [], indices = [];
  return {
    add(a,b,bottom,top,gradeA,gradeB,length,profile,phase,active,reverse) {
      const {family,tint,levels} = profile;
      const plain = length < 2.65;
      const bays = plain ? 1 : Math.max(1,Math.round(length/baysInMeters[family]));
      const start = positions.length/3;
      const floorA = levels*(bottom-gradeA)/Math.max(1,top-gradeA);
      const floorB = levels*(bottom-gradeB)/Math.max(1,top-gradeB);
      positions.push(a[0],bottom,a[1],b[0],bottom,b[1],b[0],top,b[1],a[0],top,a[1]);
      uv.push(0,floorA,bays,floorB,bays,levels-.0001,0,levels-.0001);
      for (let corner = 0; corner < 4; corner++) {
        colors.push(tint.r,tint.g,tint.b);
        styles.push(plain ? blank : family,phase,active);
      }
      if (reverse) indices.push(start,start+2,start+1,start,start+3,start+2);
      else indices.push(start,start+1,start+2,start,start+2,start+3);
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
