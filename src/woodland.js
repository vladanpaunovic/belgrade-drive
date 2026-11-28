import * as THREE from 'three';
import { canopyCells } from './land-cover.js';

export function woodlandMaterial() {
  const map = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/woodland.webp`);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshLambertMaterial({ map, alphaTest: .34 });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 canopyCenter;
        attribute vec4 canopyShape;
        varying float canopyShade;
      `)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        float tier = canopyShape.z * 127.0;
        float seed = canopyShape.w;
        float atlasX = tier < 1.5 ? 0.0 : tier < 2.5 ? 1.0 : step(.5, seed);
        vMapUv = .5 * (uv + vec2(atlasX, step(2.5, tier)));
        canopyShade = mix(.65, .97, seed);
      `)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        objectNormal = normalize(vec3(-canopyShape.x * .50, 1.0, -canopyShape.y * .50));
      `)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // The wide cutout always faces the camera in azimuth, with its base following local grade.
        vec2 right = normalize(vec2(viewMatrix[0][0], viewMatrix[2][0]));
        float width = tier < 1.5 ? 13.0 : tier < 2.5 ? 21.0 : 30.0;
        float height = tier < 1.5 ? 9.5 : tier < 2.5 ? 12.5 : 15.5;
        vec2 across = right * position.x * width * mix(.88, 1.0, fract(seed * 11.0));
        float grade = dot(across, canopyShape.xy * .65);
        transformed = canopyCenter + vec3(across.x, position.y * height * mix(.82, 1.14, seed) + grade, across.y);
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float canopyShade;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= canopyShade;');
  };
  return material;
}

export function addWoodland(group, tile, height, size, materials) {
  const cells = [...canopyCells(tile, size)];
  if (!cells.length) return;
  const centers = new Float32Array(cells.length * 3);
  const shapes = new Int8Array(cells.length * 4);
  const grade = (a, b) => Math.round(127 * THREE.MathUtils.clamp((a - b) / (12 * .65), -1, 1));
  for (const [i, [x, z, tier, seed]] of cells.entries()) {
    // Sink the card skirt so irregular ground and the cutout's transparent border hide the join.
    centers.set([x, height(x,z) - .90, z], i * 3);
    shapes.set([grade(height(x+6,z), height(x-6,z)), grade(height(x,z+6), height(x,z-6)), tier, seed], i * 4);
  }
  const plane = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  for (const [name, attribute] of Object.entries(plane.attributes)) geometry.setAttribute(name, attribute);
  geometry.instanceCount = cells.length;
  geometry.setAttribute('canopyCenter', new THREE.InstancedBufferAttribute(centers, 3));
  geometry.setAttribute('canopyShape', new THREE.InstancedBufferAttribute(shapes, 4, true));
  const bounds = new THREE.Box3().setFromArray(centers).expandByVector(new THREE.Vector3(15, 28, 15));
  geometry.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
  group.add(new THREE.Mesh(geometry, materials.woodland));
}
