import * as THREE from 'three';

const concrete = new THREE.MeshStandardMaterial({ color: '#8c8c80', roughness: .91 });
const steel = new THREE.MeshStandardMaterial({ color: '#7a8987', roughness: .69, metalness: .21 });

export function addSavaRailBridge(scene, legs) {
  const spans = [];
  for (const leg of legs) {
    for (let i = 1; i < leg.length; i++) {
      const a = leg[i - 1], b = leg[i];
      if (!(a[2] & 2) || !(b[2] & 2)) continue;
      const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
      if (x < -1780 || x > -1580 || z < 1880 || z > 2130 ||
          Math.hypot(b[0] - a[0], b[1] - a[1]) < 320) continue;
      if (spans.some(({ middle }) => Math.hypot(middle[0] - x, middle[1] - z) < 1)) continue;
      spans.push({ a, b, middle: [x, z] });
    }
  }
  if (!spans.length) return;
  const { a, b, middle } = spans[0];
  const parallel = spans.find(({ middle: [x, z] }, index) => index && Math.hypot(x - middle[0], z - middle[1]) < 12);
  const bridge = new THREE.Group();
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
  bridge.rotation.y = yaw;
  bridge.position.set((middle[0] + (parallel?.middle[0] ?? middle[0])) / 2, (a[3] + b[3]) / 2 - .17,
    (middle[1] + (parallel?.middle[1] ?? middle[1])) / 2);

  function box(width, height, depth, x, y, z, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    bridge.add(mesh);
  }
  function cable(a, b) {
    const start = new THREE.Vector3(...a);
    const direction = new THREE.Vector3(...b).sub(start);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(.115, .115, direction.length(), 5), steel);
    mesh.position.copy(start.addScaledVector(direction, .5));
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    bridge.add(mesh);
  }

  box(10.3, 2.8, length + 8, 0, -1.54, 0, steel);
  for (const x of [-5.15, 5.15]) box(.22, .92, length + 8, x, .3, 0, steel);
  for (const sign of [-1, 1]) {
    const tower = sign * 127;
    box(11.65, 22, 5.8, 0, -13.55, tower, concrete);
    box(10.17, 2.1, 3.8, 0, 38, tower, steel);
    for (const x of [-4.9, 4.9]) {
      box(1.55, 40.8, 2.72, x, 18.9, tower, steel);
      for (const [index, distance] of [24, 47, 70, 93, 116].entries()) {
        cable([x, 25 + index * 2.8, tower], [x, .26, tower - sign * distance]);
      }
      for (const [index, distance] of [18, 35, 53].entries()) {
        cable([x, 28 + index * 4.2, tower], [x, .26, tower + sign * distance]);
      }
    }
  }
  bridge.name = 'Novi železnički most';
  scene.add(bridge);
}
