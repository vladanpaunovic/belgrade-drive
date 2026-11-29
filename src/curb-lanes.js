import curbTiles from './curb-lanes.json' with {type:'json'};
import crossSections from './street-cross-sections.json' with {type:'json'};

const transition = 8;

export function readCurbLanes(tile) {
  const mapped = curbTiles[tile]?.runs, fitted = crossSections[tile]?.runs;
  const runs = fitted ? [...(mapped ?? []),...fitted] : mapped;
  if (!runs) return;
  const bySegment = new Map();
  for (const [road,vertex,side,first,last,depth] of runs) {
    const id = road+':'+vertex;
    if (!bySegment.has(id)) bySegment.set(id, []);
    const sides = bySegment.get(id);
    const index = side < 0 ? 0 : 1;
    const range = sides[index];
    // Hold a steady lane through short breaks for doors and driveways.
    sides[index] = {
      from:Math.min(first/4,range?.from ?? Infinity),
      to:Math.max(last/4,range?.to ?? -Infinity),
      depth:depth/20,
    };
  }
  return bySegment;
}

export function tileParking(raw,tile) {
  const parked = raw.realm?.parking;
  const curb = curbTiles[tile]?.parking;
  const fitted = crossSections[tile]?.parking;
  return curb || fitted ? [...(parked ?? []),...(curb ?? []),...(fitted ?? [])] : parked;
}

export function travelEdges(road,meter) {
  const half = road.width/2;
  const inset = bay => bay ? bay.depth*Math.max(0,Math.min(1,
    1+(meter-bay.from)/transition,1+(bay.to-meter)/transition)) : 0;
  return [-half+inset(road.curbLanes?.[0]),half-inset(road.curbLanes?.[1])];
}

export function curbBreaks(road) {
  return road.curbLanes?.flatMap(bay=>bay ? [bay.from-transition,bay.from,bay.to,bay.to+transition] : []).sort((a,b)=>a-b) ?? [];
}
