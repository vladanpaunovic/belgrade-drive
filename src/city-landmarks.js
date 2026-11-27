import * as THREE from 'three';
import { loadModel } from './asset-models.js';
import { avalaTower, genexTower, saintSava } from './landmark-architecture.js';
import sites from './landmark-sites.json';

const registry = {
  sava: saintSava,
  genex: genexTower,
  avala: avalaTower,
};

export async function loadGardos() {
  try {
    const scan = await loadModel('scans/gardos.glb');
    scan.updateMatrixWorld(true);
    const tower = new THREE.Group();
    scan.traverse(mesh => {
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      const points = geometry.attributes.position;
      const faces = geometry.index;
      const indices = [];
      // The capture includes the adjacent courtyard and buildings. Retain the tower and its plinth.
      for (let i = 0; i < faces.count; i += 3) {
        const a = faces.getX(i), b = faces.getX(i + 1), c = faces.getX(i + 2);
        const x = (points.getX(a) + points.getX(b) + points.getX(c)) / 3;
        const y = (points.getY(a) + points.getY(b) + points.getY(c)) / 3;
        const z = (points.getZ(a) + points.getZ(b) + points.getZ(c)) / 3;
        if (y < -41 || Math.hypot(x - 15.7, z - 14.5) > 7.7) continue;
        indices.push(a, b, c);
      }
      if (!indices.length) {
        geometry.dispose();
        return;
      }
      geometry.setIndex(indices);
      geometry.translate(-15.7, 40.2, -14.5);
      geometry.scale(1.19, 1.19, 1.19);
      // The scan ships with an unlit photo texture. Keep it while letting the
      // tower pick up the same daylight, shadows and weather as its surroundings.
      const material = new THREE.MeshStandardMaterial({
        map: mesh.material.map,
        vertexColors: mesh.material.vertexColors,
        roughness: .95,
        emissive: '#ffffff',
        emissiveMap: mesh.material.map,
        emissiveIntensity: .05,
      });
      const exhibit = new THREE.Mesh(geometry, material);
      exhibit.castShadow = true;
      exhibit.receiveShadow = true;
      tower.add(exhibit);
    });
    if (!tower.children.length) throw new Error('Scan contains no tower mesh');
    tower.rotation.y = -0.36;
    return tower;
  } catch (error) {
    console.warn('Gardoš scan unavailable', error);
    return undefined;
  }
}

export function createCityLandmarks(scene, tileKey, textures, gardos) {
  const byTile = new Map();
  const models = new Map();
  for (const site of sites) {
    const key = tileKey(...site.point);
    if (!byTile.has(key)) byTile.set(key, []);
    byTile.get(key).push(site);
  }

  return {
    has: id => id === 'gardos' ? Boolean(gardos) : Object.hasOwn(registry, id),
    show(key, height) {
      for (const site of byTile.get(key) ?? []) {
        let model = models.get(site.id);
        if (!model) {
          model = site.id === 'gardos' ? gardos : registry[site.id](textures);
          if (!model) continue;
          const [x, z] = site.point;
          model.name = site.name;
          model.position.set(x, height(x, z), z);
          scene.add(model);
          models.set(site.id, model);
        }
        model.visible = true;
      }
    },
    hide(key) {
      for (const site of byTile.get(key) ?? []) {
        const model = models.get(site.id);
        if (model) model.visible = false;
      }
    },
  };
}

const visitsKey = 'belgrade-drive.landmarks';

export function landmarkVisits() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(visitsKey));
  } catch {
    saved = [];
  }
  const visited = new Set(sites.filter(site => Array.isArray(saved) && saved.includes(site.id)).map(site => site.id));
  return {
    visited,
    record(id) {
      visited.add(id);
      try {
        localStorage.setItem(visitsKey, JSON.stringify([...visited]));
      } catch {
        // Keep this session's visits when storage is unavailable.
      }
    },
  };
}
