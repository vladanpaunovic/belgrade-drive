import { Color, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, OctahedronGeometry } from 'three';

const colors = { hit: '#ffd17a', counter: '#97f8da', block: '#b8e8ff', down: '#ffad92', heavy: '#ff963c', break: '#f3adff' };

export function createMeleeImpact(scene, reducedMotion) {
  const burst = new Group();
  const geometry = new OctahedronGeometry(1);
  const material = () => new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  const flash = new Mesh(geometry, material());
  const shards = new InstancedMesh(geometry, material(), 9);
  shards.instanceMatrix.setUsage(DynamicDrawUsage);
  shards.frustumCulled = false;
  burst.add(flash, shards);
  burst.visible = false;
  scene.add(burst);
  const matrix = new Object3D();
  const warmWhite = new Color('#fff1d6');
  let at = -Infinity, strength = 1, local = false;

  return {
    show(position, heading, kind, now, force, involved) {
      if (!position || (!involved && local && now - at < 200)) return;
      burst.position.copy(position);
      burst.position.x -= Math.sin(heading) * .28;
      burst.position.y += 1.35;
      burst.position.z -= Math.cos(heading) * .28;
      burst.rotation.y = heading;
      shards.material.color.set(colors[kind]);
      flash.material.color.copy(shards.material.color).lerp(warmWhite, .5);
      strength = kind === 'block' ? .71 : kind === 'break' ? 1.55 : kind === 'down' || kind === 'heavy' ? 1.35 : Math.min(1.25, .55 + force * .15);
      local = involved;
      at = now;
    },
    update(now, paused) {
      const age = Math.max(0, now - at) / 200;
      const reduce = reducedMotion.matches;
      burst.visible = !paused && age < 1;
      if (!burst.visible) return 0;
      flash.visible = age < (reduce ? .58 : .38);
      flash.material.opacity = (reduce ? .78 : .98) * (1 - Math.min(1, age * (reduce ? 1.65 : 2.4)));
      flash.scale.setScalar((reduce ? .115 : .09 + age * .20) * strength);
      shards.visible = !reduce;
      if (reduce) return 0;
      shards.material.opacity = .96 * (1 - age) ** 1.35;
      for (let i = 0; i < shards.count; i++) {
        const angle = i * 2.39996;
        const travel = (.11 + age * (.43 + (i % 3) * .21)) * strength;
        matrix.position.set(Math.cos(angle) * travel, Math.sin(angle) * travel - age * age * .16, (i % 3 - 1) * travel * .7);
        matrix.rotation.set(.15 * i, 0, angle - Math.PI / 2);
        matrix.scale.set(.022, (.059 + (i % 3) * .02) * (1 - age * .68) * strength, .029);
        matrix.updateMatrix();
        shards.setMatrixAt(i, matrix.matrix);
      }
      shards.instanceMatrix.needsUpdate = true;
      return local ? .026 * strength * Math.sin(Math.PI * age) * (1 - age) : 0;
    },
    clear() {
      at = -Infinity;
      burst.visible = false;
    },
  };
}
