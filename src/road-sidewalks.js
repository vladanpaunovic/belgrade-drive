import { spatialIndex } from './spatial-index.js';

const sampleSpacing = 4;
const maxFrontageGap = 24;
const minFrontageRun = 12;
const seamReach = 12;
const frontage = 1, separatePath = -1;

export function mappedSidewalk(road, side) {
  return (road.form >> (side < 0 ? 0 : 2)) & 3;
}

function roadsideEvidence(buildingIndex, paths, {road, direction, start}, distance, side) {
  const {a,b,dx,dz,width,layer} = road;
  const offset = (distance-start)*direction;
  const origin = direction === 1 ? a : b;
  const x = origin[0]+offset*dx, z = origin[1]+offset*dz;
  const half = width/2;
  const nx = -dz*side*direction, nz = dx*side*direction;
  for (const path of paths.at(x,z)) {
    if (path.layer !== layer || Math.abs(dx*path.dx+dz*path.dz) < .81) continue;
    const t = Math.max(0,Math.min(path.length,(x-path.a[0])*path.dx+(z-path.a[1])*path.dz));
    const ox = path.a[0]+t*path.dx-x, oz = path.a[1]+t*path.dz-z;
    const lateral = ox*nx+oz*nz;
    if (lateral > half+.8 && lateral < half+7 && Math.abs(ox*dx+oz*dz)<3) return separatePath;
  }
  const px = x+nx*(half+4), pz = z+nz*(half+4);
  return buildingIndex.at(px,pz).some(building => building.kind !== 'street' && building.distance(px,pz) < 5) ? frontage : 0;
}

function frontageRanges(tile, paths, segments, first, end, side, size) {
  const start = segments[first].start, finish = segments[end-1].finish;
  const count = Math.ceil((finish-start-1e-8)/sampleSpacing);
  const stride = (finish-start)/count;
  const evidence = new Int8Array(count);
  let segment = first;
  for (let i=0;i<count;i++) {
    const distance = start+(i+.5)*stride;
    while (distance > segments[segment].finish) segment++;
    evidence[i] = roadsideEvidence(tile.buildingIndex,paths,segments[segment],distance,side);
  }

  const ranges = [];
  let last = -1;
  for (let i=0;i<count;i++) {
    if (evidence[i] === separatePath) last = -1;
    if (evidence[i] !== frontage) continue;
    if (last >= 0 && (i-last-1)*stride <= maxFrontageGap) ranges.at(-1)[1] = i+1;
    else ranges.push([i,i+1]);
    last = i;
  }

  // Tile-local frontage can carry the sidewalk to an edge when support is close.
  const atSeam = point => point.some(coordinate=>coordinate%size === 0);
  const supportsEnd = (adjacent, entry, atStart) => adjacent ? mappedSidewalk(adjacent.road,side*adjacent.direction) === 1 :
    atSeam(entry.road[atStart === (entry.direction === 1) ? 'a' : 'b']);
  const startSupport = supportsEnd(segments[first-1],segments[first],true);
  const endSupport = supportsEnd(segments[end],segments[end-1],false);
  const extend = Math.floor(seamReach/stride);
  for (const range of ranges) {
    const [from,to] = range;
    if (from <= extend && startSupport &&
      !evidence.subarray(0,from).includes(separatePath)) range[0] = 0;
    if (count-to <= extend && endSupport &&
      !evidence.subarray(to).includes(separatePath)) range[1] = count;
  }
  return ranges.filter(([from,to])=>(to-from)*stride >= minFrontageRun ||
    from === 0 && startSupport || to === count && endSupport)
    .map(([from,to])=>[start+from*stride,start+to*stride]);
}

// Follow uniquely connected street sections in metres, independent of how OSM split them.
export function inferredSidewalks(tile, size) {
  const nodes = new Map(), ends = [];
  const paths = spatialIndex(24);
  for (const road of tile.segments) {
    if (road.mode === 1 && road.startY === undefined) paths.insert(road,[road.a,road.b],18);
    if (road.mode !== 0 || road.startY !== undefined || road.form & 64 || !road.name || road.width < 5.4) continue;
    const start = {road,direction:1}, end = {road,direction:-1};
    start.other = end;
    end.other = start;
    for (const [point,entry] of [[road.a,start],[road.b,end]]) {
      const key = point.join(',');
      if (!nodes.has(key)) nodes.set(key,[]);
      nodes.get(key).push(entry);
      ends.push(entry);
    }
  }
  for (const entries of nodes.values()) {
    if (entries.length < 2) continue;
    for (const entry of entries) {
      const {road,direction} = entry;
      const candidates = entries.filter(({road:other,direction:sign})=>other !== road &&
        other.name === road.name && other.layer === road.layer && other.width === road.width &&
        (road.dx*other.dx+road.dz*other.dz)*direction*sign <= -.81);
      if (candidates.length === 1) entry.next = candidates[0];
    }
  }

  const walks = new Map(), joins = new Map(), visited = new Set();
  const connected = entry => entry.next?.next === entry;
  const trace = entry => {
    const chain = [];
    let start = 0;
    while (entry && !visited.has(entry.road)) {
      const {road,direction,other} = entry;
      const finish = start+road.length;
      chain.push({road,direction,start,finish});
      visited.add(road);
      start = finish;
      entry = connected(other) ? other.next : null;
      if (entry) joins.set(road,{direction,next:entry.road,nextDirection:entry.direction});
    }
    for (const side of [-1,1]) {
      let first = 0;
      const unmapped = ({road,direction}) => mappedSidewalk(road,side*direction) === 0;
      while (first < chain.length) {
        if (!unmapped(chain[first])) {
          first++;
          continue;
        }
        let end = first+1;
        while (end < chain.length && unmapped(chain[end])) end++;
        const ranges = frontageRanges(tile,paths,chain,first,end,side,size);
        let r = 0;
        for (let i=first;i<end && r<ranges.length;i++) {
          const {road,direction,start,finish} = chain[i];
          while (r < ranges.length && ranges[r][1] <= start) r++;
          for (let j=r;j<ranges.length && ranges[j][0]<finish;j++) {
            const from = Math.max(0,(ranges[j][0]-start)/road.length);
            const to = Math.min(1,(ranges[j][1]-start)/road.length);
            if (!walks.has(road)) walks.set(road,[[],[]]);
            walks.get(road)[side*direction < 0 ? 0 : 1].push(direction === 1 ? [from,to] : [1-to,1-from]);
          }
        }
        first = end;
      }
    }
  };
  for (const entry of ends) if (!connected(entry) && !visited.has(entry.road)) trace(entry);
  for (const entry of ends) if (!visited.has(entry.road)) trace(entry);
  return {walks,joins};
}
