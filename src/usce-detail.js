import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import blocks from './usce-blocks.json';

function dispose(group) {
  group.removeFromParent();
  const materials = new Set();
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    materials.add(mesh.material);
  });
  for (const material of materials) {
    material.map?.source.data?.close?.();
    material.map?.dispose();
    material.dispose();
  }
}

export function createUsceDetail(scene, prepare) {
  const loader = new GLTFLoader();
  const slots = blocks.map(block => ({...block, wanted:false, retry:0}));
  let next = 0;
  async function load(slot) {
    slot.pending = true;
    let group;
    try {
      const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}data/city/usce/${slot.name}.glb`);
      group = gltf.scene;
      if (!slot.wanted) return dispose(group);
      group.traverse(mesh => { if (mesh.isMesh) mesh.receiveShadow = true; });
      await prepare(group);
      if (!slot.wanted) return dispose(group);
      scene.add(group);
      slot.group = group;
    } catch (error) {
      if (group) dispose(group);
      slot.retry = performance.now()+5000;
      console.warn('Ušće street detail unavailable', slot.name, error);
    } finally {
      slot.pending = false;
    }
  }
  return (x,z) => {
    const now = performance.now();
    if (now < next) return;
    next = now+200;
    for (const slot of slots) {
      const [west,north,east,south] = slot.bounds;
      const distance = Math.hypot(Math.max(west-x,0,x-east),Math.max(north-z,0,z-south));
      slot.wanted = distance < (slot.wanted ? 230 : 165);
      if (slot.wanted && !slot.pending && !slot.group && now >= slot.retry) void load(slot);
      if (!slot.wanted && slot.group) {
        dispose(slot.group);
        slot.group = undefined;
      }
    }
  };
}
