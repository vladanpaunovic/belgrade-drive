// Lateral offsets in metres. End sections meet the original map vertices and junction fans.
export function roadBed(road, bends, junctions, spacing = 4.5) {
  const {a, dx, dz, length, width} = road;
  const half = width / 2;
  const steps = Math.ceil(length / spacing);
  const offsets = [new Float32Array(steps + 1), new Float32Array(steps + 1)];
  const centers = new Float32Array(steps + 1);
  const amplitude = width < 8 ? .36 : .14;
  const reach = Math.min(12, length / 2);
  const startPocket = junctions.has(a) ? half + 2.8 : 0;
  const endPocket = junctions.has(road.b) ? half + 2.8 : 0;
  const turn = (d, slope) => d < reach ? slope * d * (1 - d / reach) ** 2 : 0;
  for (let i = 1; i < steps; i++) {
    const d = length * i / steps;
    // Bow towards the common tangent of two connected arms of a mapped bend.
    const fade = Math.max(0, Math.min(1, (d-startPocket)/5, (length-d-endPocket)/5));
    if (bends) centers[i] = turn(d, bends[0]) + turn(length-d, bends[1]);
    for (let index = 0; index < 2; index++) {
      const sign = index * 2 - 1;
      const x = a[0] + dx * d - dz * half * sign, z = a[1] + dz * d + dx * half * sign;
      // Sample in world space so reversing the way preserves the same physical edges.
      const drift = .60 * Math.sin(x * .073 + z * .106) + .40 * Math.sin(z * .24 - x * .19);
      offsets[index][i] = sign * amplitude * fade * drift;
    }
  }
  return {
    steps,
    lateral(meter, side) {
      const at = Math.max(0, Math.min(steps, meter / length * steps));
      const i = Math.min(steps - 1, Math.floor(at)), f = at - i;
      const edge = offsets[side < 0 ? 0 : 1];
      const shift = centers[i] + (centers[i+1] - centers[i]) * f;
      const shoulder = edge[i] + (edge[i+1] - edge[i]) * f;
      return side + shift + shoulder * Math.min(1, Math.abs(side) / half);
    },
  };
}
