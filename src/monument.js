import * as THREE from 'three';

export function addMonument(scene, footprint, terrain) {
  if (!footprint?.length) return;

  const [x, z] = footprint.reduce(([sx, sz], [px, pz]) =>
    [sx + px / footprint.length, sz + pz / footprint.length], [0, 0]);
  const group = new THREE.Group();
  group.name = 'Prince Mihailo Monument';
  group.position.set(x, terrain.height(x, z) + 0.06, z);
  group.rotation.y = Math.PI * 0.74;
  const limestone = new THREE.MeshStandardMaterial({ color: '#b9b3a3', roughness: 0.88 });
  const stone = new THREE.MeshStandardMaterial({ color: '#c6bfb0', roughness: 0.84 });
  const bronze = new THREE.MeshStandardMaterial({ color: '#4c6352', metalness: 0.61, roughness: 0.47 });
  const sphere = new THREE.SphereGeometry(1, 12, 9);

  function mesh(geometry, material, at, scale) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(...at);
    if (scale) object.scale.set(...scale);
    object.castShadow = true;
    object.receiveShadow = true;
    group.add(object);
    return object;
  }
  function stoneBox(y, width, height, length, material = stone) {
    mesh(new THREE.BoxGeometry(width, height, length), material, [0, y, 0]);
  }
  function limb(from, to, lowerRadius, upperRadius, material = bronze) {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const center = a.clone().lerp(b, 0.5);
    const geometry = new THREE.CylinderGeometry(upperRadius, lowerRadius, a.distanceTo(b), 8);
    const object = mesh(geometry, material, center.toArray());
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  }
  function ellipsoid(at, scale, angle = 0) {
    mesh(sphere, bronze, at, scale).rotation.x = angle;
  }

  stoneBox(0.17, 5.85, 0.34, 6.4, limestone);
  stoneBox(0.47, 5.25, 0.26, 5.85);
  stoneBox(0.73, 4.72, 0.26, 5.31);
  stoneBox(1.02, 4.26, 0.32, 4.73, limestone);
  stoneBox(1.85, 2.89, 1.4, 3.47);
  stoneBox(2.57, 3.12, 0.205, 3.66, bronze);
  stoneBox(2.76, 3.08, 0.19, 3.63, limestone);
  for (const side of [-1, 1]) {
    mesh(new THREE.BoxGeometry(0.045, 0.59, 1.88), bronze, [side * 1.458, 1.83, 0]);
  }

  // Bronze silhouettes read against the square even from the district camera.
  ellipsoid([0, 4.27, -0.04], [0.51, 0.51, 1.24]);
  ellipsoid([0, 4.34, -0.83], [0.49, 0.5, 0.55]);
  ellipsoid([0, 4.54, 0.77], [0.41, 0.77, 0.39], -0.57);
  ellipsoid([0, 5.07, 1.23], [0.26, 0.29, 0.46], 0.32);
  ellipsoid([0, 4.92, 1.57], [0.21, 0.19, 0.27], 0.38);
  for (const side of [-1, 1]) {
    const m = side * 0.28;
    limb([m, 4.14, -0.80], [m, 3.56, -1.08], 0.155, 0.099);
    limb([m, 3.56, -1.08], [m, 2.85, -0.96], 0.086, 0.11);
    limb([m, 4.16, 0.71], [m, 3.56, side > 0 ? 1.07 : 0.63], 0.155, 0.096);
    limb([m, 3.56, side > 0 ? 1.07 : 0.63], [m, side > 0 ? 3.24 : 2.85, side > 0 ? 0.89 : 0.78], 0.081, 0.11);
    limb([side * 0.15, 5.18, 1.12], [side * 0.17, 5.45, 1.16], 0.08, 0.01);
    limb([side * 0.24, 4.91, -0.12], [side * 0.51, 4.24, 0.27], 0.162, 0.09);
  }
  limb([0, 4.56, -1.07], [0, 3.77, -1.56], 0.145, 0.065);
  ellipsoid([0, 5.35, -0.18], [0.33, 0.58, 0.29], -0.092);
  ellipsoid([0, 5.94, -0.11], [0.18, 0.22, 0.19]);
  limb([-0.23, 5.61, -0.08], [-0.42, 5.28, 0.5], 0.11, 0.082);
  limb([0.25, 5.55, -0.09], [0.47, 5.69, 0.48], 0.11, 0.071);
  limb([0.47, 5.69, 0.48], [0.46, 5.78, 0.96], 0.077, 0.051);
  scene.add(group);
}
