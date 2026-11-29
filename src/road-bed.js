import { spatialIndex } from './spatial-index.js';

// Associate a trunk with the nearest road margin. The trunk is mapped, the clearance is modelled.
export function curbTrees(roads, trees, index) {
  if (!index) {
    index = spatialIndex(32);
    for (const road of roads) index.insert(road,[road.a,road.b],road.width/2+1.4);
  }
  const result = new Map();
  for (const [x,z] of trees) {
    let chosen, nearest = 1.4;
    for (const road of index.at(x,z)) {
      if (road.mode || road.layer || road.startY !== undefined || road.form & 112 ||
          road.width < 4.5 || road.width > 8 || road.curbParking?.length || road.curbLanes) continue;
      const px=x-road.a[0], pz=z-road.a[1];
      const meter=px*road.dx+pz*road.dz, across=pz*road.dx-px*road.dz;
      const gap=Math.abs(across)-road.width/2;
      if (meter<5 || meter>road.length-5 || gap < -.35 || Math.abs(gap)>=nearest) continue;
      nearest=Math.abs(gap);
      chosen={road,meter,side:Math.sign(across),depth:Math.min(.95,1.4-gap)};
    }
    if (!chosen) continue;
    if (!result.has(chosen.road)) result.set(chosen.road,[]);
    result.get(chosen.road).push(chosen);
  }
  return result;
}

// Lateral offsets in metres. End sections meet the original map vertices and junction fans.
export function roadBed(road, bends, junctions, spacing = 4.5, trees, fixed = false) {
  const {a, dx, dz, length, width} = road;
  const half = width / 2;
  const local = !fixed && !road.curbParking?.length && !road.curbLanes && width >= 4.5 && width <= 8;
  const steps = Math.ceil(length / (local && trees?.length ? Math.min(spacing,2.2) : spacing));
  const offsets = [new Float32Array(steps + 1), new Float32Array(steps + 1)];
  const centers = new Float32Array(steps + 1);
  const amplitude = width < 8 ? .36 : .14;
  const reach = Math.min(12, length / 2);
  const startPocket = junctions.has(a) ? half + 2.8 : 0;
  const endPocket = junctions.has(road.b) ? half + 2.8 : 0;
  // A long local block can bow between surveyed nodes. Give both travel directions the same world-space bow.
  const middleX = (a[0]+road.b[0])/2, middleZ = (a[1]+road.b[1])/2;
  const handedness = (Math.abs(dx) > Math.abs(dz) ? dx : dz) >= 0 ? 1 : -1;
  const phase = Math.sin(middleX*.121 + middleZ*.093);
  const bow = handedness * (.56 + .24*Math.abs(phase)) * Math.sign(phase);
  const turn = (d, slope) => d < reach ? slope * d * (1 - d / reach) ** 2 : 0;
  for (let i = 1; i < steps; i++) {
    const d = length * i / steps;
    // Bow towards the common tangent of two connected arms of a mapped bend.
    const fade = Math.max(0, Math.min(1, (d-startPocket)/5, (length-d-endPocket)/5));
    if (bends) centers[i] = turn(d, bends[0]) + turn(length-d, bends[1]);
    if (local) {
      const t = d/length;
      const envelope = Math.min(1, Math.max(0,(Math.min(d,length-d)-7)/10));
      centers[i] += bow * envelope * Math.sin(Math.PI*t)**2 * Math.min(1,length/52);
    }
    for (let index = 0; index < 2; index++) {
      const sign = index * 2 - 1;
      const x = a[0] + dx * d - dz * half * sign, z = a[1] + dz * d + dx * half * sign;
      // Sample in world space so reversing the way preserves the same physical edges.
      const drift = .60 * Math.sin(x * .073 + z * .106) + .40 * Math.sin(z * .24 - x * .19);
      const irregularity = local ? .46 : amplitude;
      const outer = sign*centers[i] + fade*irregularity*drift;
      let setback = 0;
      if (local && trees) for (const tree of trees) {
        if (tree.side !== sign) continue;
        const t = Math.min(1,Math.abs(d-tree.meter)/4.25);
        setback = Math.max(setback,(outer+tree.depth)*(1-t*t*(3-2*t)));
      }
      const edge = sign*(outer-fade*setback);
      offsets[index][i] = Math.max(-.98,Math.min(.98,edge)) - centers[i];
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
