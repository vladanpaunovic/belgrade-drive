import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const paint = 0;
const glass = 1;
const trim = 2;

function surfaceRole(material) {
  const name = material.name.toLowerCase();
  if (Number.isInteger(material.userData.vehicleSurface)) return material.userData.vehicleSurface;
  if (/lamp|headlight|taillight|light cover|indicator|license|plate|brake|paint_gloss_orange|color167180|color23830|color25536/.test(name)) return;
  if (/window rubber|bumper chrome|wheel cover|steel_polished|chrome_rough/.test(name)) return trim;
  if (/cabin glazing|gt_windows|window|windshield|glass/.test(name)) return glass;
  if (/bodypaint|paint|gt_body|livery_city|frontbumper/.test(name)) return paint;
  if (/plastic|trim|rubber|tire|tyre|tread|sidewall|gt_black|gt_rim|steel wheel/.test(name)) return trim;
}

const sampleGeometry = new WeakMap();
const matrix = new THREE.Matrix4();
const normalMatrix = new THREE.Matrix3();
const point = new THREE.Vector3();
const normal = new THREE.Vector3();

function placeWearSamples(node, inverse) {
  const source = node.geometry;
  matrix.multiplyMatrices(inverse, node.matrixWorld);
  const pose = matrix.elements.map(number => number.toFixed(4)).join(',');
  let poses = sampleGeometry.get(source);
  if (!poses) {
    poses = new Map();
    sampleGeometry.set(source, poses);
  }
  if (poses.has(pose)) return poses.get(pose);
  normalMatrix.getNormalMatrix(matrix);
  const positions = source.getAttribute('position');
  const normals = source.getAttribute('normal');
  const samples = new Float32Array(positions.count * 4);
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).applyMatrix4(matrix);
    const up = normals ? normal.fromBufferAttribute(normals, i).applyNormalMatrix(normalMatrix).y : 0;
    samples[i * 4] = point.x;
    samples[i * 4 + 1] = point.y;
    samples[i * 4 + 2] = point.z;
    samples[i * 4 + 3] = up;
  }
  const geometry = source.clone();
  geometry.setAttribute('vehicleWearSample', new THREE.BufferAttribute(samples, 4));
  poses.set(pose, geometry);
  return geometry;
}

const declarations = `
  varying vec4 wearPoint;
  uniform vec4 wearProfile;
  uniform vec4 wearShape;
  uniform float vehicleRain;
  uniform float vehicleSnow;
  uniform float wearRole;
  #ifdef VEHICLE_WEAR_IMAGE
    uniform sampler2D vehicleWearImage;
    float scanWear(vec3 point, vec3 samplePoint) {
      vec3 axis = abs(cross(dFdx(point), dFdy(point)));
      axis /= max(.00000001, axis.x + axis.y + axis.z);
      axis = pow(axis, vec3(3.0));
      axis /= max(.0001, axis.x + axis.y + axis.z);
      vec3 p = samplePoint * 1.18;
      float sampleValue = dot(axis, vec3(
        texture2D(vehicleWearImage, p.zy).r,
        texture2D(vehicleWearImage, p.xz + vec2(.31,.67)).r,
        texture2D(vehicleWearImage, p.xy + vec2(.64,.23)).r));
      return clamp((sampleValue - .522) * 5.0 + .5, 0.0, 1.0);
    }
  #endif
  float wearHash(vec3 p) {
    p = fract(p * vec3(.1031, .1030, .0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float wearNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(wearHash(i), wearHash(i+vec3(1,0,0)), f.x),
          mix(wearHash(i+vec3(0,1,0)), wearHash(i+vec3(1,1,0)), f.x), f.y),
      mix(mix(wearHash(i+vec3(0,0,1)), wearHash(i+vec3(1,0,1)), f.x),
          mix(wearHash(i+vec3(0,1,1)), wearHash(i+vec3(1,1,1)), f.x), f.y), f.z);
  }
`;

const finish = `
  vec3 carPoint = wearPoint.xyz;
  vec3 grainPoint = carPoint + vec3(wearProfile.z, 0.0, wearProfile.z * .37);
  float age = wearProfile.x;
  float roadDirt = wearProfile.y;
  float bare = 0.0;
  float chalk = 0.0;
  float dirt = 0.0;
  float droplets = 0.0;
  float grain = wearNoise(grainPoint * 38.0);
  float blotch = wearNoise(grainPoint * vec3(5.1, 4.8, 4.1));
  float scanDetail = .5;
  #ifdef VEHICLE_WEAR_IMAGE
    scanDetail = scanWear(carPoint, grainPoint);
    grain = mix(grain, scanDetail, .58);
    blotch = mix(blotch, scanDetail, .22);
  #endif
  float streak = wearNoise(grainPoint * vec3(8.0, 1.65, 7.4));
  float broad = wearNoise(grainPoint * 1.9);
  float outward = abs(carPoint.x) / wearShape.x;
  float height = carPoint.y / wearShape.y;
  float rear = smoothstep(.48, .97, abs(carPoint.z) / wearShape.z);
  float lower = 1.0 - smoothstep(.20, .51, height + .12 * streak);
  float spray = (1.0 - smoothstep(.24, .62, height + .22 * blotch)) * max(outward, rear);
  float up = smoothstep(.16, .90, wearPoint.w);
  float rain = vehicleRain * (.48 + .52 * up);
  vec3 mudTint = mix(vec3(.252,.189,.126), vec3(.103,.075,.055), vehicleRain);

  if (wearRole < .5) {
    float sill = lower * smoothstep(.62, .98, outward);
    float archRadius = length(vec2(abs(carPoint.z) - wearShape.w, carPoint.y - .27));
    float arch = (1.0 - smoothstep(.02, .12, abs(archRadius - .34))) * smoothstep(.73, .98, outward);
    float hem = max(sill, max(arch * .77, rear * lower * .64));
    float hatchLip = smoothstep(.85,.98,-carPoint.z/wearShape.z)
      * (1.0-smoothstep(.018,.065,abs(carPoint.y-.79))) * wearProfile.w;
    hem = max(hem, hatchLip * .61);
    float edge = hem * age;
    float pits = wearNoise(grainPoint * vec3(26.0,34.0,32.0));
    float chips = smoothstep(.73, .84, pits * .61 + blotch * .26 + edge * .50) * age;
    float rust = smoothstep(.60, .82, edge * .72 + blotch * .40 + streak * .16 + grain * .20);
    float scratches = smoothstep(.81, .91, wearNoise(grainPoint * vec3(9.0, 131.0, 21.0)))
      * smoothstep(.4,.76,streak);
    scratches *= (.35 * up + .65 * smoothstep(.62,.99,outward)) * age;
    #ifdef VEHICLE_WEAR_IMAGE
      scratches *= .48 + .52 * max(lower, up);
    #endif
    float flaked = smoothstep(.49,.68, broad * .55 + blotch * .33 + pits * .12);
    chalk = age * (.1 + up * .68) * (.30 + .45 * flaked + .25 * broad);
    float peeling = up * wearProfile.w * smoothstep(.56,.66,broad * .37 + blotch * .4 + pits * .23);
    chalk += peeling * .24;
    bare = max(rust, chips * .88);
    vec3 faded = mix(diffuseColor.rgb * 1.16, vec3(.49,.375,.31), .55);
    diffuseColor.rgb = mix(diffuseColor.rgb, faded, chalk);
    vec3 rustTint = mix(vec3(.044,.016,.008), vec3(.215,.071,.028), grain * .81 + blotch * .19);
    diffuseColor.rgb = mix(diffuseColor.rgb, rustTint, clamp(bare, 0.0, .97));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.47,.413,.35), scratches * .57);
    diffuseColor.rgb *= 1.0 + (scanDetail - .5) * age * (.24 + .36 * up);
    dirt = (roadDirt * (.10 + .61 * lower) * (.21 + .58 * streak + .21 * grain)
      + vehicleRain * spray * (.22 + grain * .33) * (.32 + .68 * roadDirt)) * (1.0 - .49 * bare);
    float dustSpots = smoothstep(.72,.84,grain * .72 + blotch * .28);
    dirt += roadDirt * dustSpots * (.16 + up * .24);
    float salt = vehicleSnow * spray * (.23 + .34 * streak) * (.36 + .64 * roadDirt);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.58,.56,.51), salt);
    if (wearProfile.w > .5) {
      float touchedUp = smoothstep(.74,.96,outward) * smoothstep(-.80,-.65,carPoint.z)
        * (1.0-smoothstep(.54,.67,carPoint.z)) * smoothstep(.24,.40,height)
        * (1.0-smoothstep(.59,.65,height)) * step(.01,carPoint.x);
      diffuseColor.rgb *= mix(1.0, .77 + .22 * blotch, touchedUp * .64);
    }
  } else if (wearRole < 1.5) {
    float windshield = (1.0-smoothstep(.48,.98,outward)) * smoothstep(.24,.69,abs(carPoint.z) / wearShape.z);
    float pivotX = carPoint.z > 0.0 ? .29 : -.06;
    vec2 wipeCoords = vec2((carPoint.x-pivotX)/wearShape.x, (height-.61)*2.5);
    float wiped = smoothstep(.08,.20,length(wipeCoords)) * (1.0-smoothstep(.55,.63,length(wipeCoords))) * windshield;
    float dust = smoothstep(.50,.70, grain * .64 + streak * .36);
    dirt = roadDirt * (1.0 - wiped * .84) * (.15 + .16 * streak + .31 * dust);
    droplets = rain * smoothstep(.72, .91, grain) * (.03 + .09 * (1.0 - wiped));
    diffuseColor.a = mix(diffuseColor.a, .93, dirt * .33);
  } else {
    dirt = roadDirt * (.21 + lower * .54) * (.26 + .74 * blotch) * (.57 + .43 * grain);
    dirt += vehicleRain * spray * .22 * (streak + grain) * roadDirt;
    chalk = age * (.17 + .29 * broad);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.156,.147,.132), chalk * .71);
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, mudTint, clamp(dirt, 0.0, .78));
  diffuseColor.rgb += droplets;
`;

function wearMaterial(original, role, profile, shape, weather, texture) {
  const material = original.clone();
  material.userData.vehicleSurface = role;
  if (role === paint && material.isMeshPhysicalMaterial) material.clearcoat *= 1 - .83 * profile.x;
  material.customProgramCacheKey = () => texture ? 'textured-aged-vehicle' : 'aged-vehicle';
  if (texture) material.defines.VEHICLE_WEAR_IMAGE = 1;
  material.onBeforeCompile = shader => {
    if (texture) shader.uniforms.vehicleWearImage = { value: texture };
    Object.assign(shader.uniforms, {
      wearProfile: { value: profile }, wearShape: { value: shape }, wearRole: { value: role },
      vehicleRain: weather.wetness, vehicleSnow: weather.snow,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 vehicleWearSample;\nvarying vec4 wearPoint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwearPoint = vehicleWearSample;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + declarations)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + finish)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float matting = clamp(chalk * .91 + dirt * .72 + bare * .64, 0.0, .95);
        roughnessFactor = mix(roughnessFactor, .88, matting);
        roughnessFactor = clamp(roughnessFactor + (scanDetail - .5) * age * .34, .05, 1.0);
        roughnessFactor = mix(roughnessFactor, wearRole < 1.5 ? .24 + dirt * .26 : .55, rain * .72);
      `)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor *= 1.0 - clamp(chalk * .7 + dirt * .64 + bare * .76, 0.0, .94);
      `);
  };
  return material;
}

export function finishVehicle(car, spec, { age, dirt, seed, hero = false, texture }, weather) {
  const profile = new THREE.Vector4(age, dirt, seed, Number(hero));
  const shape = new THREE.Vector4(spec.width / 2, spec.height, spec.length / 2, spec.wheelbase / 2);
  const materials = new Map();
  car.updateMatrixWorld(true);
  const inverse = car.matrixWorld.clone().invert();
  car.traverse(node => {
    if (!node.isMesh || !node.visible) return;
    const originals = Array.isArray(node.material) ? node.material : [node.material];
    const roles = originals.map(surfaceRole);
    if (roles.every(role => role === undefined)) return;
    node.geometry = placeWearSamples(node, inverse);
    const updated = originals.map((material, i) => {
      if (roles[i] === undefined || !material.isMeshStandardMaterial) return material;
      if (!materials.has(material)) materials.set(material, wearMaterial(material, roles[i], profile, shape, weather, texture));
      return materials.get(material);
    });
    node.material = Array.isArray(node.material) ? updated : updated[0];
  });
  return () => { for (const material of materials.values()) material.dispose(); };
}

export function addYugoRoofRack(car) {
  const rear = -.87;
  const front = .09;
  const railX = .448;
  const mountX = .488;
  const up = new THREE.Vector3(0, 1, 0);
  car.updateWorldMatrix(true, true);
  const inverse = car.matrixWorld.clone().invert();
  const down = new THREE.Vector3(0, -1, 0).transformDirection(car.matrixWorld);
  const ray = new THREE.Raycaster();
  const normalMatrix = new THREE.Matrix3();
  const localMesh = new THREE.Matrix4();

  function roofAt(x, z) {
    ray.set(car.localToWorld(new THREE.Vector3(x, 2, z)), down);
    const [hit] = ray.intersectObject(car, true);
    if (!hit) return;
    const materials = hit.object.material;
    const material = Array.isArray(materials) ? materials[hit.face.materialIndex] : materials;
    if (material.name !== 'Paint_Metallic_White') return;
    normalMatrix.getNormalMatrix(localMesh.multiplyMatrices(inverse, hit.object.matrixWorld));
    const normal = hit.face.normal.clone().applyNormalMatrix(normalMatrix);
    return { point: hit.point.applyMatrix4(inverse), normal };
  }

  // Keep the feet inside the roof's curved shoulders and clear of both windows.
  const stations = [rear, front].map(z => ({
    z, feet: [-mountX, mountX].map(x => roofAt(x, z)),
  }));
  const crown = roofAt(0, (rear + front) / 2);
  if (!crown || stations.some(({ feet }) => feet.some(foot => !foot))) return;

  const deck = crown.point.y + .063;
  const upper = deck + .051;
  const startZ = rear - .069;
  const endZ = front + .069;
  const steel = new THREE.MeshStandardMaterial({ name: 'Steel wheel', color: '#685e4d', metalness: .53, roughness: .7 });
  const brackets = new THREE.MeshStandardMaterial({ name: 'Plastic trim', color: '#242726', roughness: .82 });
  const pieces = new Map([[steel, []], [brackets, []]]);

  function rail(start, end, width, depth, material) {
    const base = new THREE.Vector3(...start);
    const direction = new THREE.Vector3(...end).sub(base);
    const turn = new THREE.Quaternion().setFromUnitVectors(up, direction.clone().normalize());
    const geometry = new THREE.BoxGeometry(width, direction.length(), depth);
    geometry.applyQuaternion(turn).translate(...base.addScaledVector(direction, .5).toArray());
    pieces.get(material).push(geometry);
  }

  for (const { z, feet } of stations) {
    rail([-railX, deck, z], [railX, deck, z], .022, .031, steel);
    for (const { point, normal } of feet) {
      const pad = new THREE.BoxGeometry(.051, .014, .079);
      const turn = new THREE.Quaternion().setFromUnitVectors(up, normal);
      // Set the base slightly into the paint so the pad stays seated across the curve.
      pad.applyQuaternion(turn).translate(...point.clone().addScaledVector(normal, .004).toArray());
      pieces.get(brackets).push(pad);
      rail(point.clone().addScaledVector(normal, .008).toArray(), [Math.sign(point.x) * railX, deck, z],
        .027, .024, steel);
    }
  }
  for (const x of [-railX, railX]) {
    for (const y of [deck, upper]) rail([x, y, startZ], [x, y, endZ], .021, .019, brackets);
    for (const z of [rear, -.62, -.37, -.13, front]) {
      rail([x, deck, z], [x, upper, z], .016, .020, brackets);
    }
  }
  for (const x of [-.225, .225]) {
    rail([x, deck, startZ + .026], [x, deck, endZ - .026], .023, .018, steel);
  }

  const rack = new THREE.Group();
  rack.name = 'Weathered roof rack';
  for (const [material, geometries] of pieces) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    rack.add(mesh);
    geometries.forEach(geometry => geometry.dispose());
  }
  car.add(rack);
}

export function dullYugoWheels(wheels) {
  const steel = new THREE.MeshStandardMaterial({
    name: 'Steel wheel', color: '#383936', roughness: .8, metalness: .33,
  });
  for (const wheel of wheels) {
    wheel.traverse(node => {
      if (node.isMesh && /^(Chrome_Rough|Steel_Polished)$/.test(node.material.name)) node.material = steel;
    });
  }
}
