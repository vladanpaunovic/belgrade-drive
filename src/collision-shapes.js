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
      return boxDistance(x - body.position.x, z - body.position.z, body.rotation.y, width, length);
    },
  };
}

function boxDistance(dx, dz, heading, width, length) {
  if (Math.max(Math.abs(dx), Math.abs(dz)) > (length + width) / 2 + 2) return Infinity;
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  const side = Math.abs(dx * cos - dz * sin) - width / 2;
  const end = Math.abs(dx * sin + dz * cos) - length / 2;
  return Math.hypot(Math.max(0, side), Math.max(0, end)) + Math.min(0, Math.max(side, end));
}

function articulatedHalf(body, end) {
  // The two boxes overlap across the joint to cover the bellows at full bend.
  const length = body.length / 2 + .30;
  const offset = end * (body.length - length) / 2;
  const heading = body.heading + end * body.bend;
  return { x: body.x + Math.sin(heading) * offset, z: body.z + Math.cos(heading) * offset,
    heading, length, width: body.width, y: body.y, height: body.height };
}

// Signed separation on the four horizontal axes of two oriented bodies.
export function vehicleSeparation(a, b) {
  if (Number.isFinite(a.y) && Number.isFinite(b.y) &&
      (a.y >= b.y + b.height || b.y >= a.y + a.height)) return { gap: Infinity };
  if (a.bend || b.bend) {
    const rear = a.bend ? vehicleSeparation(articulatedHalf(a, -1), b) : vehicleSeparation(a, articulatedHalf(b, -1));
    const front = a.bend ? vehicleSeparation(articulatedHalf(a, 1), b) : vehicleSeparation(a, articulatedHalf(b, 1));
    return rear.gap < front.gap ? rear : front;
  }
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
  return {
    kind, body,
    distance(x, z) {
      if (!body.bend) return boxDistance(x - body.x, z - body.z, body.heading, body.width, body.length);
      const rear = articulatedHalf(body, -1), front = articulatedHalf(body, 1);
      return Math.min(boxDistance(x - rear.x, z - rear.z, rear.heading, rear.width, rear.length),
        boxDistance(x - front.x, z - front.z, front.heading, front.width, front.length));
    },
  };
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
