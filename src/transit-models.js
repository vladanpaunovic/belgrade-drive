import * as THREE from 'three';
import { addVehicleContact } from './road-surface.js';
import { buildTram, tramDisplay } from './tram-model.js';
import { transitDimensions } from './transit-dimensions.js';

export { buildTram };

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

export function makeTransitVehicle(scene, source, type) {
  const tram = type === 0;
  const { width, length } = transitDimensions(type);
  const model = source.clone();
  const body = new THREE.Group();
  // The railhead sits 0.178 m above terrain, including the shared 0.075 m vehicle lift.
  model.position.y = tram ? .103 : .086;
  body.add(model);
  model.traverse(node => {
    if (!node.isMesh) return;
    node.receiveShadow = true;
    node.castShadow = true;
  });
  addVehicleContact(body, width, length);

  const front = new THREE.Mesh(signGeometry);
  front.position.set(0, tram ? tramDisplay.height + model.position.y : 2.53, tram ? tramDisplay.z : 5.89);
  const rear = new THREE.Mesh(signGeometry);
  rear.position.set(0, front.position.y, tram ? -tramDisplay.z : -5.975);
  rear.scale.setScalar(.72);
  rear.rotation.y = Math.PI;
  if (tram) {
    front.rotation.set(tramDisplay.pitch, 0, 0, 'YXZ');
    rear.rotation.set(tramDisplay.pitch, Math.PI, 0, 'YXZ');
    front.scale.y = .66;
    rear.scale.y = .55;
  }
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
