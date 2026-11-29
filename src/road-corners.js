const tau = 2 * Math.PI;
const cross = (ax,az,bx,bz) => ax*bz-az*bx;

function outerCorner(a, b, gap) {
  const span = gap-Math.PI;
  const start = a.angle+Math.PI/2;
  const count = Math.ceil(span/(Math.PI/8));
  const cap = a === b;
  return Array.from({length:count+1},(_,i)=>{
    const t = i/count, angle = start+span*t;
    const width = a.half+(b.half-a.half)*t;
    // A dead end has a shallow, round crown, keeping it inside its frontage.
    const x = Math.cos(angle)*width, z = Math.sin(angle)*width;
    const shorten = cap ? (x*a.dx+z*a.dz)*(1-Math.min(1,1.35/width)) : 0;
    return [x-shorten*a.dx,z-shorten*a.dz];
  });
}

function innerCorner(a,b,gap) {
  if (gap < .87 || gap > 2.77 || a.road.curbParking?.length || b.road.curbParking?.length) return;
  // Intersect the two facing kerb lines, then round just the resulting hard corner.
  const ax = -a.dz*a.half, az = a.dx*a.half, bx = b.dz*b.half, bz = -b.dx*b.half;
  const sine = cross(a.dx,a.dz,b.dx,b.dz);
  const alongA = cross(bx-ax,bz-az,b.dx,b.dz)/sine;
  const alongB = cross(bx-ax,bz-az,a.dx,a.dz)/sine;
  if (alongA < 0 || alongB < 0) return;
  const reach = Math.min(2.6,.62*Math.min(a.half,b.half),
    a.road.length-alongA-.25,b.road.length-alongB-.25);
  if (reach < .3) return;
  const pivot = [ax+a.dx*alongA,az+a.dz*alongA];
  const rim = Array.from({length:4},(_,i)=>{
    const t = i/3, ta = reach*(1-t)**2, tb = reach*t*t;
    return [pivot[0]+ta*a.dx+tb*b.dx,pivot[1]+ta*a.dz+tb*b.dz];
  });
  return {pivot,rim};
}

function widthTransition(a,b,gap) {
  if (Math.abs(gap-Math.PI) > .13 || Math.abs(a.half-b.half) < .18) return;
  const narrow = a.half < b.half ? a : b;
  if (narrow.road.curbParking?.length) return;
  const reach = Math.min(2.8,1.4*Math.abs(a.half-b.half),narrow.road.length*.36);
  if (reach < .28) return;
  const aSide = [-a.dz*a.half,a.dx*a.half], bSide = [b.dz*b.half,-b.dx*b.half];
  const pivot = narrow === a ? aSide : bSide;
  const end = [pivot[0]+narrow.dx*reach,pivot[1]+narrow.dz*reach];
  return {pivot,rim:narrow === a ? [end,bSide] : [aSide,end]};
}

export function roadCorners(roads, asphalt, atBoundary) {
  const nodes = new Map();
  for (const road of roads) {
    for (const [t, point] of [[0,road.a],[1,road.b]]) {
      if (atBoundary(point)) continue;
      const key = [road.layer ?? 0,...point].join(',');
      if (!nodes.has(key)) nodes.set(key,{point,arms:[]});
      const dx = t ? -road.dx : road.dx, dz = t ? -road.dz : road.dz;
      const angle = Math.atan2(dz,dx);
      nodes.get(key).arms.push({road,t,dx,dz,angle,half:road.width/2,paved:asphalt(road)});
    }
  }
  const corners = [], junctions = new Set(), bends = new Map();
  for (const {point,arms:entries} of nodes.values()) {
    if (!entries.some(arm=>arm.paved)) continue;
    const arms = [];
    for (const arm of entries.sort((a,b)=>a.angle-b.angle || b.half-a.half)) {
      if (!arms.length || arm.angle-arms.at(-1).angle > .002) arms.push(arm);
    }
    if (arms.length>1 && arms[0].angle+tau-arms.at(-1).angle <= .002) arms.pop();
    const bend = arms.length===2 && Math.abs(arms[1].angle-arms[0].angle-Math.PI) > .41;
    const taper = arms.length===2 && Math.abs(arms[0].half-arms[1].half) >= .18;
    if (arms.length === 2 && !bend && !taper && arms.every(arm => arm.paved)) {
      for (const [arm, other] of [[arms[0], arms[1]], [arms[1], arms[0]]]) {
        const dot = arm.dx * other.dx + arm.dz * other.dz;
        const slope = cross(arm.dx,arm.dz,other.dx,other.dz) / (1 - dot);
        if (Math.abs(slope) < .01) continue;
        if (!bends.has(arm.road)) bends.set(arm.road,[0,0]);
        bends.get(arm.road)[arm.t] = (arm.t ? 1 : -1) * Math.max(-.36, Math.min(.36, slope));
      }
    }
    if (arms.length>=3 || bend || taper || arms.length===1) {
      for (const {road,t} of entries) junctions.add(t ? road.b : road.a);
    }
    for (let i=0;i<arms.length;i++) {
      const a = arms[i], b = arms[(i+1)%arms.length];
      if (!a.paved || !b.paved || (a === b && (!a.road.name || a.half > 3.75))) continue;
      const gap = b.angle-a.angle+(i===arms.length-1 ? tau : 0);
      const transition = taper && widthTransition(a,b,gap);
      const outer = !transition && gap > Math.PI+.002;
      const shape = transition || (outer ? {pivot:[0,0],rim:outerCorner(a,b,gap)} : innerCorner(a,b,gap));
      if (shape) corners.push({point,a,b,outer,...shape});
    }
  }
  return {corners,junctions,bends};
}

export function drawRoadCorner({point:[x,z],pivot,rim}, pointAt, tri) {
  const center = pointAt(x+pivot[0],z+pivot[1]);
  let previous = pointAt(x+rim[0][0],z+rim[0][1]);
  for (const [dx,dz] of rim.slice(1)) {
    const next = pointAt(x+dx,z+dz);
    tri(center,next,previous);
    previous = next;
  }
}
