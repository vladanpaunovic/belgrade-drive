import * as THREE from 'three';

export function makeEventCones(scene, ground, blocked) {
  const rubber = new THREE.MeshStandardMaterial({ color: '#343431', roughness: .94 });
  const orange = new THREE.MeshStandardMaterial({ color: '#ee691b', roughness: .72 });
  const stripe = new THREE.MeshStandardMaterial({ color: '#eae3d0', roughness: .48 });
  const cone = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(.32, .04, .32), rubber);
  base.position.y = .02;
  cone.add(base);
  for (const [bottom, top, height, center, material] of [
    [.127, .091, .19, .135, orange], [.091, .066, .13, .295, stripe], [.066, .024, .22, .47, orange],
  ]) {
    const section = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, 12), material);
    section.position.y = center;
    section.receiveShadow = true;
    section.castShadow = true;
    cone.add(section);
  }
  const cones = [cone, cone.clone()];
  for (const item of cones) item.visible = false;
  scene.add(...cones);

  return stage => {
    for (const item of cones) item.visible = false;
    if (!stage?.path) return;
    const [x, z] = stage.point;
    const approach = stage.path.at(-2);
    const run = Math.hypot(x - approach[0], z - approach[1]);
    if (run < .01) return;
    const dx = (x - approach[0]) / run;
    const dz = (z - approach[1]) / run;
    for (const [i, item] of cones.entries()) {
      const px = x - dz * 2.8 - dx * (1 + i * 2.5);
      const pz = z + dx * 2.8 - dz * (1 + i * 2.5);
      if (blocked(px, pz, .24)) continue;
      item.position.set(px, ground(px, pz), pz);
      item.visible = true;
    }
  };
}
