import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { billboardArtwork, billboardPosts, billboardSites, postRadius } from './billboard-sites.js';

const materials = {
  steel: new THREE.MeshStandardMaterial({ color: '#747a77', roughness: .82, metalness: .43 }),
  dark: new THREE.MeshStandardMaterial({ color: '#313638', roughness: .87, metalness: .23 }),
  concrete: new THREE.MeshStandardMaterial({ color: '#96918a', roughness: .99 }),
  lens: new THREE.MeshStandardMaterial({ color: '#b5bfbf', emissive: '#fff0d7', emissiveIntensity: 0, roughness: .45 }),
};

function billboardModel(site, height, createFace) {
  const frame = new THREE.Group();
  frame.name = 'Billboard · ' + site.name;
  const [x, z] = site.point;
  const ground = height(x, z);
  frame.position.set(x, ground, z);
  frame.rotation.y = THREE.MathUtils.degToRad(site.facing);

  const [width, tall] = site.size;
  const middle = site.bottom + tall / 2;
  const print = !site.mount;
  const depth = print ? .21 : .32;
  const hardware = new Map();
  function part(material, geometry, x, y, z) {
    if (!hardware.has(material)) hardware.set(material, []);
    hardware.get(material).push(geometry.translate(x, y, z));
  }
  function box(material, w, h, d, x, y, z) {
    part(material, new THREE.BoxGeometry(w, h, d), x, y, z);
  }

  box(materials.dark, width + .13, tall + .13, depth, 0, middle, 0);
  for (const side of [-1, 1]) {
    box(materials.steel, width + .16, .065, depth + .035, 0, middle + side * (tall / 2 + .065), 0);
    box(materials.steel, .065, tall, depth + .035, side * (width / 2 + .065), middle, 0);
  }

  if (site.mount !== 'wall') {
    if (!site.backAds) {
      for (const y of [site.bottom + tall * .22, site.bottom + tall * .79]) {
        box(materials.steel, width * .98, .09, .14, 0, y, -depth / 2 - .065);
      }
      const sections = Math.ceil(width / 1.5);
      for (let i = 1; i < sections; i++) {
        box(materials.dark, .065, tall * .97, .08, width * (i / sections - .5), middle, -depth / 2 - .04);
      }
    }
    billboardPosts(site).forEach(([px, pz], i) => {
      const offset = site.posts[i];
      const base = height(px, pz) - ground;
      const mast = site.bottom + .03 - base;
      const radius = postRadius(site);
      part(materials.steel, new THREE.CylinderGeometry(radius * .82, radius, mast, 10), offset, base + mast / 2, 0);
      part(materials.concrete, new THREE.CylinderGeometry(radius + .09, radius + .14, .28, 10), offset, base + .035, 0);
      box(materials.dark, radius * 2.25, .23, depth + .09, offset, site.bottom + .025, 0);
    });
    if (site.mount === 'roof') {
      for (const offset of [-width * .33, width * .33]) {
        box(materials.steel, .22, 1, .22, offset, site.bottom - .3, -.12);
      }
    }
  }

  if (print) {
    const lamps = width > 8 ? [-.33, 0, .33] : [-.27, .27];
    for (const side of site.backAds ? [-1, 1] : [1]) {
      for (const fraction of lamps) {
        box(materials.steel, .045, .055, .52, width * fraction, site.bottom - .12, side * .24);
        box(materials.dark, .31, .12, .21, width * fraction, site.bottom - .08, side * .52);
        box(materials.lens, .23, .026, .14, width * fraction, site.bottom - .005, side * .51);
      }
    }
  }

  for (const [material, parts] of hardware) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    parts.forEach(geometry => geometry.dispose());
    mesh.castShadow = mesh.receiveShadow = material !== materials.lens;
    frame.add(mesh);
  }

  const addFace = (ads, side) => {
    const face = createFace(new THREE.PlaneGeometry(width, tall), ads, print);
    face.position.set(0, middle, side * (depth / 2 + .014));
    face.rotation.y = side === 1 ? 0 : Math.PI;
    face.receiveShadow = true;
    frame.add(face);
  };
  addFace(site.ads, 1);
  if (site.backAds) addFace(site.backAds, -1);
  return frame;
}

export function createCityBillboards(keyAt, uploadTexture) {
  const sitesByTile = new Map();
  const textures = new Map();
  const displayMaterials = new Map();
  const screens = new Map();
  const pending = new Map(), retryAt = new Map();
  const neutral = new THREE.DataTexture(new Uint8Array([95, 104, 103, 255]), 1, 1);
  neutral.colorSpace = THREE.SRGBColorSpace;
  neutral.needsUpdate = true;
  const loader = new THREE.TextureLoader();
  let slot = Math.floor(Date.now() / 8000);
  let streaming;

  for (const site of billboardSites) {
    const key = keyAt(...site.point);
    if (!sitesByTile.has(key)) sitesByTile.set(key, []);
    sitesByTile.get(key).push(site);
  }

  function artwork(site, ad, print) {
    const name = billboardArtwork(site, ad);
    const key = `${name}:${print}`;
    if (!displayMaterials.has(key)) {
      const map = textures.get(name) ?? neutral;
      displayMaterials.set(key, {
        ad, name, print,
        material: new THREE.MeshStandardMaterial({
          map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: print ? .025 : .75,
          color: print ? '#f0efe7' : '#858585',
          roughness: print ? .94 : .61,
        }),
      });
    }
    return displayMaterials.get(key);
  }

  function load(name) {
    if (textures.has(name) || (retryAt.get(name) ?? 0) > performance.now()) return;
    if (pending.has(name)) return pending.get(name);
    const request = loader.loadAsync(`${import.meta.env.BASE_URL}${name}`).then(texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      uploadTexture(texture);
      textures.set(name, texture);
      for (const entry of displayMaterials.values()) {
        if (entry.name === name) entry.material.map = entry.material.emissiveMap = texture;
      }
    }).catch(error => {
      retryAt.set(name, performance.now() + 5000);
      console.warn(`Billboard artwork will retry when nearby: ${name}`, error);
    }).finally(() => pending.delete(name));
    pending.set(name, request);
    return request;
  }

  return {
    add(key, group, height) {
      const displays = [];
      let animatedCount = 0;
      for (const [index, site] of (sitesByTile.get(key) ?? []).entries()) {
        const model = billboardModel(site, height, (geometry, ads, print) => {
          const choices = ads.map(ad => artwork(site, ad, print));
          const offset = index + animatedCount;
          if (choices.length > 1) animatedCount++;
          const face = new THREE.Mesh(geometry, choices[(slot + offset) % choices.length].material);
          displays.push({ face, choices, offset, point: site.point });
          return face;
        });
        group.add(model);
      }
      if (displays.length) screens.set(key, displays);
    },
    remove(key) {
      screens.delete(key);
    },
    politicalArtwork(position, camera, blocked) {
      let nearest = 47;
      let topic;
      for (const displays of screens.values()) {
        for (const { face, point, choices } of displays) {
          const distance = Math.hypot(position.x - point[0], position.z - point[1]);
          if (distance >= nearest) continue;
          const current = choices.find(choice => choice.material === face.material);
          if (!current || !textures.has(current.name)) continue;
          const subject = current.ad.startsWith('ana-') ? 'ana' : current.ad === 'saicic' ? 'students' :
            current.ad.startsWith('vucic') ? 'vucic' : undefined;
          if (!subject) continue;
          const center = face.getWorldPosition(new THREE.Vector3());
          const eye = new THREE.Vector3(position.x, position.y + 1.6, position.z);
          const toward = eye.clone().sub(center);
          if (face.getWorldDirection(new THREE.Vector3()).dot(toward) <= 0) continue;
          const screen = center.clone().project(camera);
          if (Math.abs(screen.x) > 1 || Math.abs(screen.y) > 1 || Math.abs(screen.z) > 1) continue;
          let obscured = false;
          for (let step = 2; step < distance - 1; step += 2) {
            const ray = eye.clone().lerp(center, step / distance);
            if (blocked(ray.x, ray.z, .1, ray.y)) { obscured = true; break; }
          }
          if (!obscured) { nearest = distance; topic = subject; }
        }
      }
      return topic;
    },
    prepare(x, z) {
      const names = new Set();
      for (const displays of screens.values()) {
        for (const { choices, offset, point } of displays) {
          if (Math.hypot(x - point[0], z - point[1]) < 185) names.add(choices[(slot + offset) % choices.length].name);
        }
      }
      return Promise.all([...names].map(load));
    },
    light(darkness, position, stream) {
      materials.lens.emissiveIntensity = darkness * 1.35;
      for (const { material, print } of displayMaterials.values()) {
        material.emissiveIntensity = print ? .025 + darkness * .38 : .75 - darkness * .24;
      }
      slot = Math.floor(Date.now() / 8000);
      for (const displays of screens.values()) {
        for (const { face, choices, offset, point } of displays) {
          const index = (slot + offset) % choices.length;
          const { name, material } = choices[index];
          if (textures.has(name)) face.material = material;
          if (!stream || streaming || Math.hypot(position.x - point[0], position.z - point[1]) > 260) continue;
          const request = load(name) ?? load(choices[(index + 1) % choices.length].name);
          if (request) streaming = request.finally(() => { streaming = undefined; });
        }
      }
    },
  };
}
