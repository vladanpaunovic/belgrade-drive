import assert from 'node:assert/strict';
import test from 'node:test';
import { addTramTracks } from '../src/tram-track-mesh.js';

test('tram rails keep metre gauge, grade and continuous offsets across a curved tile seam', () => {
  const height = (x,z)=>z*.05 + Math.max(0,z-48)*.1;
  const build = track=>{
    const rails = [], bed = [];
    const record = vertices=>({tri:(a,b,c)=>vertices.push(a,b,c)});
    addTramTracks([track],record(bed),record(rails),height,48,[100,110,100,110]);
    assert(bed.length && rails.length);
    return {bed,rails};
  };
  const start = build([1,[[0,4600],[0,4800]],null,[100,4900]]);
  const end = build([1,[[0,4800],[100,4900]],[0,4600],null]);
  const clearance = ([x,y,z])=>+(y-height(x,z)).toFixed(3);
  const innerEdges = start.rails.filter(point=>point[2]===46 && clearance(point)===.178).map(([x])=>x);
  assert.equal(Math.min(...innerEdges.filter(x=>x>0))-Math.max(...innerEdges.filter(x=>x<0)),1);
  assert.deepEqual(new Set(start.rails.map(clearance)),new Set([.174,.178,5.678]));
  assert.deepEqual(new Set(build([0,[[0,4600],[0,4800]]]).rails.map(clearance)),new Set([.174,.178]));
  // Select the shared miter section through the original polyline vertex.
  const seam = vertices=>new Set(vertices.filter(([x,,z])=>Math.abs(z-48+x*Math.tan(Math.PI/8))<1e-7)
    .map(point=>point.map(value=>value.toFixed(8)).join(',')));
  assert(seam(start.rails).size >= 10);
  assert.deepEqual(seam(start.rails),seam(end.rails));
  assert.deepEqual(seam(start.bed),seam(end.bed));
});
