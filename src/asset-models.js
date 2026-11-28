import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { vehicleSpecs } from './vehicles.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const files = {
  yugo: 'yugo-koral-55.glb.gz',
  fica: 'zastava-750-fica.glb.gz',
  stojadin: 'zastava-101-stojadin.glb.gz',
  golf6: 'traffic/golf-vi.glb.gz',
  polo: 'traffic/polo-v.glb.gz',
  passat: 'traffic/passat-b5.glb.gz',
  a4: 'traffic/audi-a4-avant.glb.gz',
  astra: 'traffic/astra-gtc.glb.gz',
  octavia: 'traffic/octavia-combi.glb.gz',
  tiguan: 'traffic/tiguan.glb.gz',
  punto: 'punto-gt.glb',
  fountain: 'cukur-fountain.glb.gz',
  lamp: 'street/street_lamp_01.preview.glb.gz',
  bench: 'street/painted_wooden_bench.preview.glb.gz',
  cafe: 'street/outdoor_table_chair_set_01.preview.glb.gz',
  bin: 'street/metal_trash_can.preview.glb.gz',
  planter: 'street/planter_box_01.preview.glb.gz',
  manhole: 'street/water_manhole_cover.preview.glb.gz',
  tree: 'street/tree_small_02.preview.glb.gz',
  player: 'people/miki.glb.gz',
  caci: 'people/caci.glb.gz',
  student: 'people/student.glb.gz',
  walker: 'people/Female_Adult_03.preview.glb.gz',
  neighbor: 'people/Male_Adult_01.preview.glb.gz',
  commuter: 'people/Female_Adult_14.preview.glb.gz',
  local: 'people/Male_Adult_07.preview.glb.gz',
  rade: 'people/Male_Adult_06.preview.glb.gz',
};
const gaitSpeeds = {
  player: { walk: 1.50, run: 5.84 },
  caci: { walk: 1.01, run: 2.88 },
  student: { walk: 1.21, run: 2.77 },
  walker: { walk: 1.21, run: 2.77 },
  neighbor: { walk: 1.01, run: 2.88 },
  commuter: { walk: 1.21, run: 2.77 },
  local: { walk: 0.69, run: 2.88 },
  rade: { walk: 1.1, run: 2.88 },
};
const paintNames = {
  yugo: 'Paint_Metallic_White',
  punto: 'gt_body',
};
const importedClassics = {
  fica: { driverSeat: [.27, -.095, -.05], wheelRadius: .271 },
  stojadin: { driverSeat: [.336, -.105, .13], wheelRadius: .284 },
};
// Mounts measured on each car after its in-game scale and ride height are applied.
const plateMounts = {
  yugo: [[.665, -1.651], [.492, 1.751]],
  fica: [[.671, -1.514], [.365, 1.613]],
  stojadin: [[.503, -1.887], [.463, 1.871]],
  golf6: [[.644, -2.101], [.540, 2.105]],
  polo: [[.605, -1.969], [.578, 1.963]],
  passat: [[.902, -2.258], [.476, 2.337]],
  a4: [[.785, -2.181], [.591, 2.164]],
  astra: [[.850, -2.205], [.471, 2.203]],
  octavia: [[.794, -2.275], [.548, 2.348]],
  tiguan: [[.809, -2.186], [.574, 2.162]],
  punto: [[.751, -1.786, -.24], [.409, 1.886, .10]],
};
const originalPlateMaterials = new Set(['LicenseWhite', 'LicenseYellow', 'gt_license']);

async function fetchModelBytes(url, retry = true) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) {
      const error = new Error(`Could not load ${url}: ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return await response.arrayBuffer();
  } catch (error) {
    const interrupted = error instanceof TypeError || error.name === 'TimeoutError';
    if (!retry || (!interrupted && !(error.status >= 500))) throw error;
    await new Promise(resolve => setTimeout(resolve, 200));
    return fetchModelBytes(url, false);
  }
}

async function loadGLTF(file) {
  const url = `${import.meta.env.BASE_URL}models/${file}`;
  let bytes = await fetchModelBytes(url);
  const header = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 2));
  // Some hosts decode a .gz response in HTTP. Inspect the delivered bytes.
  if (header[0] === 0x1f && header[1] === 0x8b) {
    if (typeof DecompressionStream === 'function') {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      bytes = await new Response(stream).arrayBuffer();
    } else {
      const { gunzipSync } = await import('three/addons/libs/fflate.module.js');
      bytes = gunzipSync(new Uint8Array(bytes)).buffer;
    }
  }
  return loader.parseAsync(bytes, THREE.LoaderUtils.extractUrlBase(url));
}

export async function loadModel(file) {
  return (await loadGLTF(file)).scene;
}

export async function loadActor(file) {
  const gltf = await loadGLTF(`people/${file}`);
  return { scene: gltf.scene, clips: gltf.animations };
}

// The setup preview, the selected vehicle and multiplayer share the same sources.
export function createSourceModels() {
  const assets = {};
  const requests = new Map();
  const retryAt = new Map();
  const queue = [];
  let active = 0;
  let streaming = false;

  function next() {
    while (active < 6 && queue.length) {
      active++;
      queue.shift()().finally(() => { active--; next(); });
    }
  }

  function load(type, { prepare, priority = true } = {}) {
    if (Object.hasOwn(assets, type)) return Promise.resolve(assets[type]);
    if (requests.has(type)) return requests.get(type);
    if (type === 'florida') return Promise.resolve(); // The Florida is built from geometry.
    const request = new Promise((resolve, reject) => {
      const job = async () => {
        try {
          let asset;
          if (type === 'carWearTexture') {
            asset = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/old-car-weathering.webp`)
              .catch(error => {
                console.warn('Car weathering texture unavailable', error);
                return null;
              });
            if (asset) {
              asset.wrapS = asset.wrapT = THREE.RepeatWrapping;
              asset.anisotropy = 4;
            }
          } else {
            const gltf = await loadGLTF(files[type]);
            asset = gaitSpeeds[type] ? { scene: gltf.scene, clips: gltf.animations, gait: gaitSpeeds[type] } : gltf.scene;
          }
          if (prepare) await prepare(gaitSpeeds[type] ? asset.scene : asset);
          assets[type] = asset;
          resolve(asset);
        } catch (error) {
          reject(error);
        } finally {
          requests.delete(type);
        }
      };
      if (priority) queue.unshift(job);
      else queue.push(job);
    });
    requests.set(type, request);
    next();
    return request;
  }

  let worldRequest;
  function requestDetail(type, prepare) {
    // Limit background decode/upload work to one source at a time.
    if (!streaming || worldRequest || requests.has(type) || Object.hasOwn(assets, type) ||
        !Object.hasOwn(files, type) || (retryAt.get(type) ?? 0) > performance.now()) return;
    worldRequest = load(type, { prepare, priority: false }).catch(error => {
      retryAt.set(type, performance.now() + 15_000);
      console.warn(`Model ${type} will retry when nearby`, error);
    }).finally(() => { worldRequest = undefined; });
  }

  return Object.assign(assets, { load, requestDetail, startStreaming() { streaming = true; } });
}

const bounds = new WeakMap();
function groundModel(model, { width, length, height } = {}, source = model) {
  if (!bounds.has(source)) bounds.set(source, new THREE.Box3().setFromObject(source, true));
  const box = bounds.get(source);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const scale = new THREE.Vector3(width ? width / size.x : 1, height ? height / size.y : 1, length ? length / size.z : 1);
  const holder = new THREE.Group();
  holder.scale.copy(scale);
  holder.position.set(-center.x * scale.x, -box.min.y * scale.y, -center.z * scale.z);
  holder.add(model);
  return holder;
}

export function sourcedCar(source, type, color) {
  const car = new THREE.Group();
  const spec = vehicleSpecs(type);
  const model = source.clone();
  const hero = type === 'yugo';
  const importedClassic = importedClassics[type];
  car.name = spec.name;
  car.userData.vehicle = type;
  car.userData.plateMounts = plateMounts[type];
  if (importedClassic) car.userData.driverSeat = importedClassic.driverSeat;
  const changed = new Map();
  const wheels = [];
  const brakes = new Set();

  model.traverse(node => {
    if (/^wheel-(front|rear)-(left|right)$/.test(node.name)) wheels.push(node);
    if (!node.isMesh) return;

    node.castShadow = true;
    node.receiveShadow = true;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    if (materials.every(material => originalPlateMaterials.has(material.name))) {
      node.visible = false;
      return;
    }
    const tinted = materials.map(original => {
      const paint = original.name === (paintNames[type] ?? 'BodyPaint');
      const brake = original.name === 'BrakeLamp' ||
        (hero && ['color167180', 'color23830', 'color25536'].includes(original.name));
      const glass = original.name === 'Cabin glazing';
      if (!paint && !brake && !glass) return original;
      if (!changed.has(original)) {
        const material = original.clone();
        if (paint) {
          material.color.set(color);
          material.roughness = Math.max(hero ? 0.44 : 0.34, material.roughness);
          material.metalness = hero ? 0.23 : Math.min(0.47, material.metalness);
        }
        if (brake) {
          material.emissive.set('#ff2a18');
          material.emissiveIntensity = 0.06;
          brakes.add(material);
        }
        if (glass) {
          material.roughness = 0.34;
          material.envMapIntensity = 0.38;
        }
        changed.set(original, material);
      }
      return changed.get(original);
    });
    if (materials.every(material => material.name === 'Cabin glazing')) node.castShadow = false;
    node.material = Array.isArray(node.material) ? tinted : tinted[0];
  });

  const holder = hero || importedClassic ? model : groundModel(model, { ...spec, width: spec.visualWidth ?? spec.width }, source);
  if (!importedClassic) holder.position.y += 0.087;
  car.add(holder);
  return {
    car,
    wheels,
    wheelRadius: importedClassic?.wheelRadius,
    dispose() { for (const material of changed.values()) material.dispose(); },
    setBraking(active) {
      for (const material of brakes) material.emissiveIntensity = active ? 1.75 : 0.06;
    },
  };
}

const trafficBox = new THREE.BoxGeometry();
const trafficGlass = new THREE.MeshLambertMaterial({ color: '#485359' });
const trafficTire = new THREE.MeshLambertMaterial({ color: '#262729' });
const trafficWheel = new THREE.CylinderGeometry(.29, .29, .17, 10);

export function prepareTrafficMaterial(prepare) {
  // Every temporary traffic body, cabin and tire uses this program. The first
  // nearby car may arrive in a room snapshot after the spawn scene has drawn.
  return prepare(new THREE.Mesh(trafficBox, trafficGlass));
}

export function trafficPlaceholder(type, color) {
  const spec = vehicleSpecs(type);
  const car = new THREE.Group();
  car.name = spec.name;
  const body = new THREE.Mesh(trafficBox, new THREE.MeshLambertMaterial({ color }));
  body.position.y = .59;
  body.scale.set(spec.width, .64, spec.length);
  const cabin = new THREE.Mesh(trafficBox, trafficGlass);
  const roofHeight = spec.height - .91;
  cabin.position.set(0, .91 + roofHeight / 2, -.18);
  cabin.scale.set(spec.width * .82, roofHeight, spec.length * .56);
  car.add(body, cabin);
  for (const side of [-1, 1]) {
    for (const axle of [-1, 1]) {
      const wheel = new THREE.Mesh(trafficWheel, trafficTire);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * spec.width * .47, .29, axle * spec.wheelbase / 2);
      car.add(wheel);
    }
  }
  body.castShadow = cabin.castShadow = true;
  car.userData.vehicle = type;
  car.userData.plateMounts = plateMounts[type];
  return { car, wheels: [], setBraking() {}, dispose: () => body.material.dispose() };
}

export function placeFountain(scene, model, terrain, position) {
  if (!position) return;
  const upright = groundModel(model);
  upright.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    node.material = node.material.clone();
    node.material.color.multiplyScalar(0.78);
  });
  const [x, z] = position;
  const fountain = new THREE.Group();
  fountain.name = 'Čukur Fountain';
  fountain.rotation.y = -0.65;
  fountain.position.set(x, terrain.height(x, z) + 0.04, z);
  fountain.add(upright);
  scene.add(fountain);
}
