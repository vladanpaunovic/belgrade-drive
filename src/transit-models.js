import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addVehicleContact } from './road-surface.js';

const signGeometry = new THREE.PlaneGeometry(1.45, 0.3);
const poleGeometry = new THREE.CylinderGeometry(0.018, 0.028, 4.2, 7);
const hardware = new THREE.MeshStandardMaterial({ color: '#303940', metalness: 0.35, roughness: 0.67 });

export function transitSign(line, destination) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 68;
  const context = canvas.getContext('2d');
  context.fillStyle = '#151a1b';
  context.fillRect(0, 0, 320, 68);
  context.fillStyle = '#ffd18c';
  context.font = 'bold 38px monospace';
  context.fillText(line, destination ? 9 : 118, 46, destination ? 94 : 106);
  if (destination) {
    context.font = '600 22px sans-serif';
    context.fillText(destination, 105, 41, 204);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map });
}

export function buildTram() {
  const pieces = new THREE.Group();
  const blue = new THREE.MeshStandardMaterial({ color: '#23618d', metalness: .3, roughness: .4 });
  const glass = new THREE.MeshStandardMaterial({ color: '#223a47', metalness: .6, roughness: .26 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#22272a', roughness: .92 });
  const silver = new THREE.MeshStandardMaterial({ color: '#aebcc5', metalness: .53, roughness: .37 });
  const white = new THREE.MeshStandardMaterial({ color: '#f0f5ef', emissive: '#e6e8dc', emissiveIntensity: .28 });
  const red = new THREE.MeshStandardMaterial({ color: '#e04237', emissive: '#bd150b', emissiveIntensity: .41 });
  const box = (w, h, l, material, x, y, z, bevel = 0) => {
    const geometry = bevel ? new RoundedBoxGeometry(w, h, l, 2, bevel) : new THREE.BoxGeometry(w, h, l);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    pieces.add(mesh);
    return mesh;
  };

  // Modern five-section Belgrade low-floor tram. Model coordinates face +Z.
  for (const center of [-12, -6, 0, 6, 12]) {
    box(2.44, 2.9, 5.57, blue, 0, 1.75, center, .19);
    box(2.23, .32, 4.85, hardware, 0, 3.25, center, .12);
    box(1.58, .34, 2.88, hardware, 0, .27, center, .09);
    for (const offset of [-1.55, .08, 1.57]) {
      box(2.46, 1.12, offset === .08 ? 1.17 : 1.27, glass, 0, 1.99, center + offset, .045);
    }
    for (const side of [-1, 1]) {
      box(.024, .075, 5.07, silver, side * 1.222, .88, center);
      if (center !== 0 && side === 1) {
        box(.035, 2.12, 1.4, hardware, side * 1.221, 1.53, center + .08, .012);
        box(.047, 1.18, 1.16, glass, side * 1.229, 2.01, center + .08, .019);
        box(.053, 2.04, .03, silver, side * 1.231, 1.53, center + .08);
      }
    }
    if (center < 12) {
      box(2.19, 2.58, .75, rubber, 0, 1.68, center + 3, .09);
      for (const rib of [-.22, -.04, .14, .32]) {
        box(2.24, 2.61, .043, hardware, 0, 1.68, center + 3 + rib, .016);
      }
    }
  }

  for (const end of [-1, 1]) {
    box(2.26, 2, .6, blue, 0, 1.66, end * 14.6, .25);
    box(2.08, 1.37, .35, glass, 0, 2.23, end * 14.81, .15);
    for (const side of [-1, 1]) {
      box(.31, .15, .1, end > 0 ? white : red, side * .83, .96, end * 14.89, .045);
    }
  }

  for (const axle of [-11.28, -9.82, -.76, .76, 9.82, 11.28]) {
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, .13, 12), hardware);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * .76, .34, axle);
      pieces.add(wheel);
    }
  }
  box(1.33, .19, 1.48, hardware, 0, 3.46, 0, .06);
  for (const side of [-1, 1]) {
    box(.07, 1.3, .08, hardware, side * .45, 3.95, -.29).rotation.x = -.66;
    box(.07, .92, .08, hardware, side * .45, 4.61, -.41).rotation.x = .64;
  }
  box(1.57, .075, .17, hardware, 0, 4.96, -.12);
  const tram = new THREE.Group();
  for (const material of new Set(pieces.children.map(mesh => mesh.material))) {
    const parts = pieces.children.filter(mesh => mesh.material === material).map(mesh => {
      mesh.updateMatrix();
      const { geometry } = mesh;
      const part = geometry.index ? geometry.toNonIndexed() : geometry;
      if (part !== geometry) geometry.dispose();
      return part.applyMatrix4(mesh.matrix);
    });
    tram.add(new THREE.Mesh(mergeGeometries(parts), material));
    for (const part of parts) part.dispose();
  }
  return tram;
}

export function makeTransitVehicle(scene, source, type) {
  const tram = type === 0;
  const width = tram ? 2.44 : 2.58;
  const length = tram ? 30 : 12;
  const model = source.clone();
  const body = new THREE.Group();
  model.position.y = tram ? 0.03 : 0.086;
  body.add(model);
  model.traverse(node => {
    if (!node.isMesh) return;
    node.receiveShadow = true;
    node.castShadow = true;
  });
  addVehicleContact(body, width, length);

  const front = new THREE.Mesh(signGeometry);
  front.position.set(0, tram ? 2.56 : 2.53, tram ? 14.996 : 5.89);
  const rear = new THREE.Mesh(signGeometry);
  rear.position.set(0, tram ? 2.56 : 2.53, tram ? -14.996 : -5.975);
  rear.scale.setScalar(.72);
  rear.rotation.y = Math.PI;
  body.add(front, rear);
  if (type === 11) {
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(poleGeometry, hardware);
      pole.position.set(side * .34, 4.03, -1.86);
      pole.rotation.x = -1.09;
      body.add(pole);
    }
  }
  body.visible = false;
  scene.add(body);
  return { body, front, rear, width, length, type, marker: { x: 0, z: 0, line: '', speed: 0, type } };
}
