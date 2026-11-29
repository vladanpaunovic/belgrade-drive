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

// World height of the car's roof plane at a point in its footprint (YXZ rotation).
export function carRoofAt(body, height, x, z) {
  const {position, rotation} = body;
  const dx = x - position.x, dz = z - position.z;
  const sin = Math.sin(rotation.y), cos = Math.cos(rotation.y);
  const side = dx * cos - dz * sin, forward = dx * sin + dz * cos;
  return position.y + (height / Math.cos(rotation.z) + side * Math.tan(rotation.z)) / Math.cos(rotation.x)
    - forward * Math.tan(rotation.x);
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

// Signed separation on the four horizontal axes of two oriented bodies.
export function vehicleSeparation(a, b) {
  if (Number.isFinite(a.y) && Number.isFinite(b.y) &&
      (a.y >= b.y + b.height || b.y >= a.y + a.height)) return { gap: Infinity };
  const as = Math.sin(a.heading), ac = Math.cos(a.heading);
  const bs = Math.sin(b.heading), bc = Math.cos(b.heading);
  const dx = a.x - b.x, dz = a.z - b.z;
  let gap = -Infinity, nx, nz, reach;
  for (const [x, z] of [[ac, -as], [as, ac], [bc, -bs], [bs, bc]]) {
    const distance = dx * x + dz * z;
    const extent = (Math.abs(x * ac - z * as) * a.width + Math.abs(x * as + z * ac) * a.length) / 2;
    const other = (Math.abs(x * bc - z * bs) * b.width + Math.abs(x * bs + z * bc) * b.length) / 2;
    const separation = Math.abs(distance) - extent - other;
    if (separation <= gap) continue;
    const sign = distance < 0 ? -1 : 1;
    gap = separation;
    nx = x * sign;
    nz = z * sign;
    reach = extent;
  }
  const tangent = -nz * (b.x - a.x) + nx * (b.z - a.z);
  const limit = (Math.abs(-nz * ac - nx * as) * a.width + Math.abs(-nz * as + nx * ac) * a.length) / 2;
  const offset = Math.max(-limit, Math.min(limit, tangent));
  return { gap, nx, nz, px: a.x - nx * reach - nz * offset, pz: a.z - nz * reach + nx * offset };
}

export function vehicleBodyCollider(kind, body) {
  return Object.assign(vehicleCollider(kind, {
    position: body, rotation: { get y() { return body.heading; } },
  }, body.width, body.length), { body });
}

export function vehicleContact(pose, candidates, place) {
  let placed;
  const radius = Math.hypot(pose.width, pose.length) / 2;
  for (const collider of candidates) {
    const body = collider.body;
    const reach = radius + Math.hypot(body.width, body.length) / 2;
    if (Math.abs(pose.x - body.x) >= reach || Math.abs(pose.z - body.z) >= reach) continue;
    placed ??= { ...pose, y: place(pose) };
    const contact = vehicleSeparation(placed, body);
    if (contact.gap < 0) return { ...contact, collider };
  }
}
