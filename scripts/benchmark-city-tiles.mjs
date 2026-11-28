import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sites from '../src/landmark-sites.json' with {type:'json'};
import skyline from '../src/skyline-sites.json' with {type:'json'};

// In-process worker audit. Thread CPU separates compute from scheduling delays on shared hosts.
const root=new URL('../public/data/',import.meta.url);
const read=path=>JSON.parse(readFileSync(new URL(path,root)));
const {tiles,tileSize:size,step}=read('city/manifest.json');
const core=read('stari-grad.json').bounds, elevations=read('elevation.json');
const rasters=new Map(tiles.map(key=>[key,read('city/'+key+'.json').height]));
const hidden=[...sites,...skyline].map(site=>site.id);
const sample=process.argv.slice(2);
for (const key of sample) assert.ok(tiles.includes(key),key);
let result;
globalThis.self={postMessage:data=>{result=data;}};
await import('../src/city-tile-worker.js');
self.onmessage({data:{config:{size,step,core,elevations}}});
const times=[], cpuTimes=[], sizes=[], triangles=[], batches=[];
for (const key of sample.length ? sample : tiles) {
  const [i,j]=key.split('_').map(Number), neighbours=[];
  for (let a=i-1;a<=i+1;a++) for (let b=j-1;b<=j+1;b++) {
    const other=a+'_'+b;
    if (other!==key && rasters.has(other)) neighbours.push([other,rasters.get(other)]);
  }
  const raw=read('city/'+key+'.json');
  if (process.env.NO_URBAN_CANOPY === '1') delete raw.urbanCanopy;
  if (process.env.NO_COLLECTOR_FRONTAGES === '1' && raw.realm) delete raw.realm.collectorFrontages;
  const cpuStart=process.threadCpuUsage();
  const start=performance.now();
  self.onmessage({data:{key,raw,neighbours,hidden}});
  const elapsed=performance.now()-start;
  const {user,system}=process.threadCpuUsage(cpuStart);
  times.push({key,value:elapsed});
  cpuTimes.push({key,value:(user+system)/1000});
  assert.equal(result.key,key);
  assert.ifError(result.error);
  let bytes=0, visibleTriangles=0;
  for (const m of result.meshes) {
    assert.ok(Number.isFinite(m.sphere.radius),key);
    if (m.instances) {
      bytes+=m.instances.byteLength;
      visibleTriangles+=2*m.instances.length/16;
    } else {
      for (const a of m.attributes) bytes+=a.array.byteLength;
      bytes+=m.index?.byteLength??0;
      visibleTriangles+=(m.instanceCount ?? 1) * (m.index?.length ?? m.attributes.find(a=>a.name==='position').array.length/3)/3;
    }
  }
  sizes.push({key,value:bytes}); triangles.push({key,value:visibleTriangles});
  batches.push({key,value:result.meshes.length});
}
function distribution(data) {
  data.sort((a,b)=>a.value-b.value);
  const percentile=p=>+data[Math.ceil(data.length*p)-1].value.toFixed(2);
  return {median:percentile(.5),p95:percentile(.95),max:percentile(1),maxTile:data.at(-1).key};
}
const total = data=>data.reduce((sum,{value})=>sum+value,0);
const totals = {geometryBytes:total(sizes),triangles:total(triangles),batches:total(batches)};
console.log(JSON.stringify({tiles:times.length,node:process.version,totals,workerBuildMs:distribution(times),
  workerThreadCpuMs:distribution(cpuTimes),geometryBytes:distribution(sizes),
  tileTriangles:distribution(triangles),tileMeshBatches:distribution(batches),
  samples:sample.length<=24 && sample.length ? Object.fromEntries(sample.map(key=>[key,{
    geometryBytes:sizes.find(row=>row.key===key).value,triangles:triangles.find(row=>row.key===key).value,
    batches:batches.find(row=>row.key===key).value,cpuMs:cpuTimes.find(row=>row.key===key).value,
  }])) : undefined}));
