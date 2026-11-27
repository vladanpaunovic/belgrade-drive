import * as THREE from 'three';

const VEHICLE_Y_OFFSET = 0.075;
const blend = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;

export function createTerrain(data) {
  const { west, north, step, columns, rows, values } = data;

  function height(x, z) {
    const u = clamp((x - west) / step, 0, columns - 1);
    const v = clamp((z - north) / step, 0, rows - 1);
    const col = Math.min(columns - 2, Math.floor(u));
    const row = Math.min(rows - 2, Math.floor(v));
    const i = row * columns + col;
    return blend(
      blend(values[i], values[i + 1], u - col),
      blend(values[i + columns], values[i + columns + 1], u - col),
      v - row,
    );
  }

  function mesh(texture, normal, bounds = [west, west + (columns - 1) * step, north, north + (rows - 1) * step]) {
    const [left, right, top, bottom] = bounds;
    const width = right - left;
    const depth = bottom - top;
    const geometry = new THREE.PlaneGeometry(width, depth, Math.ceil(width / step * 2), Math.ceil(depth / step * 2));
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(left + width / 2, 0, top + depth / 2);
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      position.setY(i, height(x, z));
      uv.setXY(i, x / 2.45, z / 2.45);
    }
    geometry.computeVertexNormals();
    const ground = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      color: '#b4aea1', map: texture, roughness: 0.98,
      normalMap: normal, normalScale: new THREE.Vector2(0.42, 0.42),
    }));
    ground.receiveShadow = true;
    return ground;
  }

  return { height, place: vehiclePlacement(height), mesh };
}

export function vehiclePlacement(height, surfaceAt = height) {
  return (object, x, z, heading, halfAxle, pitch = 0, roll = 0, lift = 0) => {
    const surface = surfaceAt(x, z);
    const dx = Math.sin(heading);
    const dz = Math.cos(heading);
    const front = height(x + dx * halfAxle, z + dz * halfAxle, surface);
    const rear = height(x - dx * halfAxle, z - dz * halfAxle, surface);
    const left = height(x + dz, z - dx, surface);
    const right = height(x - dz, z + dx, surface);
    object.position.set(x, (front + rear) / 2 + VEHICLE_Y_OFFSET + lift, z);
    object.rotation.set(pitch - Math.atan2(front - rear, halfAxle * 2), heading, roll + Math.atan2(left - right, 2), 'YXZ');
  };
}
