import { loadModel } from './asset-models.js';

// OSM way 60746887 faces Makedonska here. The capture identifies the street,
// but does not supply a house number. The mounting position is approximate.
const facadeStart = [293.7, 180.7];
const facadeEnd = [304.3, 182.1];

export async function placeCityScans(scene, terrain) {
  const plaque = await loadModel('scans/makedonska-sign.glb');
  const dx = facadeEnd[0] - facadeStart[0];
  const dz = facadeEnd[1] - facadeStart[1];
  const length = Math.hypot(dx, dz);
  const nx = -dz / length;
  const nz = dx / length;
  const x = facadeStart[0] + dx * 0.12 - nx * 0.14;
  const z = facadeStart[1] + dz * 0.12 - nz * 0.14;
  plaque.name = 'Makedonska street plaque · 3D scan';
  plaque.position.set(x, terrain.height(x, z) + 3.1, z);
  plaque.rotation.y = Math.atan2(nx, nz);
  scene.add(plaque);
  return plaque;
}
