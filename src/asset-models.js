import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { countCompletedLoads } from './loading-screen.js';
import { vehicleSpecs } from './vehicles.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const files = {
  yugo: 'yugo-koral-55.glb',
  fica: 'zastava-750-fica.glb',
  stojadin: 'zastava-101-stojadin.glb',
  golf6: 'traffic/golf-vi.glb',
  polo: 'traffic/polo-v.glb',
  passat: 'traffic/passat-b5.glb',
  a4: 'traffic/audi-a4-avant.glb',
  astra: 'traffic/astra-gtc.glb',
  octavia: 'traffic/octavia-combi.glb',
  tiguan: 'traffic/tiguan.glb',
  punto: 'punto-gt.glb',
  fountain: 'cukur-fountain.glb',
  lamp: 'street/street_lamp_01.glb',
  bench: 'street/painted_wooden_bench.glb',
  cafe: 'street/outdoor_table_chair_set_01.glb',
  bin: 'street/metal_trash_can.glb',
  planter: 'street/planter_box_01.glb',
  manhole: 'street/water_manhole_cover.glb',
  tree: 'street/tree_small_02.glb',
  player: 'people/miki.glb',
  caci: 'people/caci.glb',
  student: 'people/student.glb',
  walker: 'people/Female_Adult_03.glb',
  neighbor: 'people/Male_Adult_01.glb',
  commuter: 'people/Female_Adult_14.glb',
  local: 'people/Male_Adult_07.glb',
  rade: 'people/Male_Adult_06.glb',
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

async function loadGLTF(file) {
  return loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}`);
}

export async function loadModel(file) {
  return (await loadGLTF(file)).scene;
}

export async function loadActor(file) {
  const gltf = await loadGLTF(`people/${file}`);
  return { scene: gltf.scene, clips: gltf.animations };
}

export async function loadSourceModels(onProgress) {
  const track = countCompletedLoads(Object.keys(files).length + 1, onProgress);
  const jobs = Object.entries(files).map(async ([type, file]) => {
    const gltf = await loadGLTF(file);
    return track([type, file.startsWith('people/') ? { scene: gltf.scene, clips: gltf.animations, gait: gaitSpeeds[type] } : gltf.scene]);
  });
  const vehicleWear = new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/old-car-weathering.webp`).then(texture => {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
  }).catch(error => {
    console.warn('Car weathering texture unavailable', error);
    return null;
  });
  jobs.push(vehicleWear.then(texture => track(['carWearTexture', texture])));
  return Object.fromEntries(await Promise.all(jobs));
}

function groundModel(model, { width, length, height } = {}) {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true);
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

  const holder = hero || importedClassic ? model : groundModel(model, { ...spec, width: spec.visualWidth ?? spec.width });
  if (!importedClassic) holder.position.y += 0.087;
  car.add(holder);
  return {
    car,
    wheels,
    wheelRadius: importedClassic?.wheelRadius,
    setBraking(active) {
      for (const material of brakes) material.emissiveIntensity = active ? 1.75 : 0.06;
    },
  };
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
