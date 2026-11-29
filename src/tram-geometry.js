import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function tramBatch(group) {
  // Merge the materials once. The transit pool clones only the mesh nodes.
  const parts = new Map();
  function collect(geometry, finish) {
    const [base, tint] = Array.isArray(finish) ? finish : [finish];
    if (tint) {
      const colors = new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3);
      for (let i = 0; i < colors.count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
      geometry.setAttribute('color', colors);
    }
    if (!parts.has(base)) parts.set(base, []);
    geometry.deleteAttribute('uv');
    parts.get(base).push(geometry);
  }
  const pose = new THREE.Object3D();
  function solid(geometry, finish, x, y, z, rx = 0, rz = 0) {
    pose.position.set(x, y, z);
    pose.rotation.set(rx, 0, rz);
    pose.updateMatrix();
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    if (part !== geometry) geometry.dispose();
    collect(part.applyMatrix4(pose.matrix), finish);
  }
  const box = (w, h, l, finish, x, y, z) =>
    solid(new THREE.BoxGeometry(w, h, l), finish, x, y, z);
  function bar(a, b, width, finish) {
    const start = new THREE.Vector3(...a);
    const end = new THREE.Vector3(...b);
    const direction = end.clone().sub(start);
    const geometry = new THREE.BoxGeometry(width, direction.length(), width);
    pose.position.copy(start.lerp(end, .5));
    pose.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    pose.updateMatrix();
    collect(geometry.toNonIndexed().applyMatrix4(pose.matrix), finish);
    geometry.dispose();
  }

  // Keep smooth normals across the paint bands and around the swept cab corners.
  function skin(rows, finishAt, reverse = false) {
    const columns = rows[0].length;
    const indices = [];
    const bands = new Map();
    for (let row = 0; row < rows.length - 1; row++) {
      for (let column = 0; column < columns - 1; column++) {
        const a = row * columns + column;
        const b = a + 1;
        const c = a + columns;
        const d = c + 1;
        const face = reverse ? [a, c, b, b, c, d] : [a, b, c, b, d, c];
        indices.push(...face);
        const finish = finishAt(row, column);
        if (!finish) continue;
        if (!bands.has(finish)) bands.set(finish, []);
        bands.get(finish).push(...face);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    for (const [finish, faces] of bands) {
      geometry.setIndex(faces);
      collect(geometry.toNonIndexed(), finish);
    }
    geometry.dispose();
  }

  function finish() {
    for (const [finish, geometries] of parts) {
      group.add(new THREE.Mesh(mergeGeometries(geometries), finish));
      for (const geometry of geometries) geometry.dispose();
    }
  }
  return { solid, box, bar, skin, finish };
}

export const tramMaterial = (color, roughness, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

export const tramLens = (color, emissiveIntensity) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity, roughness: .28 });

export function tramGlass(vertexColors = false) {
  const glass = new THREE.MeshStandardMaterial({
    color: vertexColors ? '#ffffff' : '#496168', vertexColors,
    roughness: .21, transparent: true, opacity: .43, depthWrite: false,
  });
  // A lightweight sky/streetscape reflection leaves the saloon readable face-on.
  glass.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 eye = normalize(vViewPosition);
      vec3 reflected = transformDirectionByInverseViewMatrix(reflect(-eye, normal), viewMatrix);
      float sky = smoothstep(-0.12, 0.36, reflected.y);
      float fresnel = pow(1.0 - clamp(dot(eye, normal), 0.0, 1.0), 3.0);
      outgoingLight += mix(vec3(0.04, 0.048, 0.05), vec3(0.31, 0.45, 0.55), sky) * (0.42 + fresnel);
      diffuseColor.a = mix(diffuseColor.a, 0.92, fresnel);
      #include <opaque_fragment>
    `);
  };
  return glass;
}
