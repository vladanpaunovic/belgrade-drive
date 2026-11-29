const clamp = (t, min = 0, max = 1) => Math.max(min, Math.min(t, max));
const mix = (a, b, t) => a + (b - a) * t;

// The survey profile uses the bridge axis. Both carriageways and sidewalks share it.
// Sava River Basin Commission, Album of Bridges, sheet 26.
const profile = [
  [-1184.5, -47.9, .007], [-1060, -42.8, .054], [-990, -39.7, .024],
  [-885, -38.5, .009], [-660, -37.35, .004], [-615, -37.3, -.004],
  [-590, -37.85, -.048], [-565, -39.45, -.08], [-540, -40.92, -.012], [-530, -40.71, .104],
];
export const brankoPiers = [-923, -663];
export const brankoAbutments = [-1000, -578];
export const nearBranko = (x,z)=>x >= -1190 && x <= -523 && Math.abs(z-(235-x*.07)) < 24;
const roadLift = .174;
export const approachPavingLift = .168;
const walkLift = .12;

export function brankoRoadType(key, width, mode, name, layer, points) {
  if (key !== '-1_0') return;
  if (layer === 1 && width === 8.7 && mode === 0 && !name &&
      points.every(([x,z]) => x >= -1185 && x <= -530 && Math.abs(z - (235 - x*.07)) < 9)) {
    return points[0][0] > points.at(-1)[0] ? 'westbound' : 'eastbound';
  }
  if (!layer && mode === 0 && name === 'Brankova' && points.every(([x])=>x>=-531 && x<=-494)) return 'approach';
  if (layer !== 1 || mode !== 1 || name) return;
  if (points.length === 2 && points.some(([x,z])=>x===-651 && z===258)) return 'stairs';
  if (points.every(([x,z])=>x>=-1185 && x<=-525 && Math.abs(z-(235-x*.07))<17)) return 'walk';
}

export function brankoHeight(x, type, ground, pavingLift = 0) {
  const i = profile.findIndex(([right])=>x<=right);
  const [a,b] = i > 0 ? [profile[i-1],profile[i]] : i === 0 ? profile.slice(0,2) : profile.slice(-2);
  const distance = b[0] - a[0];
  const t = clamp((x-a[0])/distance), u = 1-t;
  const base = u*u*(1+2*t)*a[1] + t*t*(3-2*t)*b[1] + t*u*distance*(u*a[2]-t*b[2]);
  // The southeast junction sits slightly lower than the northwest junction.
  const eastTie = clamp((x+560)/30);
  const adjustment = type === 'eastbound' || type === 'walkSouth' ? -.68*eastTie*eastTie*(3-2*eastTie) : 0;
  const sidewalk = type.startsWith('walk') ? walkLift : 0;
  const deck = base + adjustment + roadLift;
  if (ground === undefined) return deck + sidewalk;
  // End each transition inside the carriageway ribbon. Its collision caps extend beyond the mesh.
  const fraction = clamp(Math.min((x+1183)/28,(-531.1-x)/6));
  return mix(ground+pavingLift,deck,fraction*fraction*(3-2*fraction)) + sidewalk;
}

export function brankoWalkSide(x,z) {
  return z > 235-x*.07 ? 'walkSouth' : 'walkNorth';
}

export function brankoRoadHeights(type, points, heights) {
  return type && type !== 'approach' ? points.map(([x,z])=>type === 'stairs' && z === 258 ? -52.65
    : brankoHeight(x,type === 'stairs' || type === 'walk' ? brankoWalkSide(x,z) : type)) : heights;
}

export function brankoSurface(road, x, z, t, ground, pavingLift = 0) {
  // The short quay connection represents the bicycle lift with a level upper landing.
  if (road.branko === 'stairs') return mix(road.startY,road.endY,clamp((t-.12)/.6));
  return brankoHeight(x,road.branko === 'walk' ? brankoWalkSide(x,z) : road.branko,ground,pavingLift);
}

export function bridgeDistance(road,x,z) {
  const along = clamp((x-road.a[0])*road.dx+(z-road.a[1])*road.dz,0,road.length);
  return [Math.hypot(x-road.a[0]-road.dx*along,z-road.a[1]-road.dz*along),along/road.length];
}

export function bridgeAt(roads,x,z,onFoot,ground) {
  let best, nearest = Infinity;
  for (const road of roads) {
    if (road.startY === undefined || (road.branko && !onFoot && (road.branko === 'walk' || road.branko === 'stairs'))) continue;
    const [gap,t] = bridgeDistance(road,x,z);
    const walkway = onFoot && isBrankoCarriageway(road) && outerWalkDistance(road,x,z) <= road.width/2+2.22;
    if (gap >= nearest || (!walkway && gap > road.width/2+.22)) continue;
    const y = road.branko ? brankoSurface(road,x,z,t,ground,onFoot ? approachPavingLift : 0) : mix(road.startY,road.endY,t);
    best = {road,gap,t,y:y+(walkway && gap > road.width/2 ? walkLift : 0)};
    nearest = gap;
  }
  return best;
}

export function brankoDeckState(hit, ground, heading, deck) {
  if (!hit?.road.branko) return;
  if (Math.abs(hit.y-ground) < .85) return true;
  if (deck !== undefined) return deck;
  return Number.isFinite(heading) && Math.abs(Math.sin(heading)*hit.road.dx + Math.cos(heading)*hit.road.dz) > .76;
}

const isBrankoCarriageway = ({branko})=>branko === 'eastbound' || branko === 'westbound';
function outerWalkDistance(road,x,z) {
  const side = Math.sign(road.dx);
  return bridgeDistance(road,x-side*.14,z-side*2)[0];
}

export function brankoRaised(x,z,ground) {
  return x > -1184 && x < -531 && nearBranko(x,z) && brankoHeight(x,'westbound',ground)-ground >= 1.1;
}

export function brankoDeckEdge(roadsAt, onFoot) {
  return {kind:'street',distance(x,z) {
    let clearance = -Infinity;
    for (const road of roadsAt(x,z)) {
      if (!isBrankoCarriageway(road) &&
          !(onFoot && (road.branko === 'walk' || road.branko === 'stairs'))) continue;
      const [gap] = bridgeDistance(road,x,z);
      clearance = Math.max(clearance,road.width/2-gap);
      if (onFoot && isBrankoCarriageway(road)) {
        clearance = Math.max(clearance,road.width/2+2-outerWalkDistance(road,x,z));
      }
    }
    return clearance;
  }};
}
