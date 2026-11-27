export function circleCollider(kind, x, z, radius) {
  return {
    kind,
    distance: (px, pz) => Math.hypot(px - x, pz - z) - radius,
    overlaps: (px, pz, margin) => (px - x) ** 2 + (pz - z) ** 2 < (radius + margin) ** 2,
  };
}

export function segmentCollider(kind, { a, dx, dz, length }, radius = 0) {
  return {
    kind,
    distance(x, z) {
      const along = Math.max(0, Math.min(length, (x - a[0]) * dx + (z - a[1]) * dz));
      return Math.hypot(x - a[0] - along * dx, z - a[1] - along * dz) - radius;
    },
  };
}

export function vehicleCollider(kind, body, width, length) {
  return {
    kind,
    distance(x, z) {
      const dx = x - body.position.x;
      const dz = z - body.position.z;
      if (Math.max(Math.abs(dx), Math.abs(dz)) > (length + width) / 2 + 2) return Infinity;
      const sin = Math.sin(body.rotation.y);
      const cos = Math.cos(body.rotation.y);
      const side = Math.abs(dx * cos - dz * sin) - width / 2;
      const end = Math.abs(dx * sin + dz * cos) - length / 2;
      return Math.hypot(Math.max(0, side), Math.max(0, end)) + Math.min(0, Math.max(side, end));
    },
  };
}
