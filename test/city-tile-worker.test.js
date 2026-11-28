import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {restoreCityTile} from '../src/city-tile-builder.js';
import {buildCityTile} from '../src/city-tile-mesh.js';
import {readTile,blendElevation,rasterSample} from '../src/city-tile-data.js';
import {createTerrain} from '../src/terrain.js';

test('transferred tile preserves geometry, instance placement, bounds, and shadows',async () => {
  const read = name=>JSON.parse(readFileSync(new URL('../public/data/'+name,import.meta.url)));
  const raw = read('city/-2_0.json'), key = '-2_0', size = 1536, step = 48;
  const canopy = Buffer.alloc((size/24)**2/4);
  canopy[0] = 0b111001;
  raw.cover = [raw.cover[0], null, canopy.toString('base64')];
  const elevations = read('elevation.json'), core = read('stari-grad.json').bounds;
  const neighbour = read('city/-1_0.json');
  let response;
  globalThis.self = {postMessage:(data,transfer)=>{response = structuredClone(data,{transfer});}};
  try {
    await import('../src/city-tile-worker.js');
    self.onmessage({data:{config:{core,size,step,elevations}}});
    self.onmessage({data:{key,raw,neighbours:[['-1_0',neighbour.height]],hidden:[]}});
  } finally {
    delete globalThis.self;
  }
  assert.ifError(response.error);
  const materials = Object.fromEntries(response.meshes.map(({material})=>[material,new THREE.MeshBasicMaterial({name:material})]));
  materials.tree = [new THREE.PlaneGeometry(1,1).translate(0,.5,0), materials.treeSide, materials.treeFront];
  const tile = readTile(raw,key,size,step);
  const center = createTerrain(elevations);
  const nextHeight = rasterSample(neighbour.height,step,size,-size,0);
  const height = (x,z)=>blendElevation(x,z,core,center.height,
    x>=-size && x<0 && z>=0 && z<size ? nextHeight : tile.height);
  const original = buildCityTile(tile,height,materials,core,step,size,()=>false);
  const restored = restoreCityTile(key,response.meshes,materials);
  assert.equal(restored.children.length,original.children.length);
  const packedTypes = new Set();
  for (const [i,mesh] of restored.children.entries()) {
    const expected = original.children[i];
    assert.equal(mesh.material,expected.material);
    assert.equal(mesh.castShadow,expected.castShadow);
    assert.equal(mesh.receiveShadow,expected.receiveShadow);
    const object = mesh.isInstancedMesh ? mesh : mesh.geometry;
    const reference = mesh.isInstancedMesh ? expected : expected.geometry;
    if (!reference.boundingSphere) reference.computeBoundingSphere();
    assert(object.boundingSphere.equals(reference.boundingSphere));
    if (mesh.material.name === 'woodland') {
      assert(mesh.geometry.isInstancedBufferGeometry);
      assert.equal(mesh.geometry.instanceCount,expected.geometry.instanceCount);
      assert(mesh.geometry.instanceCount > 0);
      assert(mesh.geometry.attributes.canopyCenter.isInstancedBufferAttribute);
      assert(mesh.geometry.attributes.canopyShape.isInstancedBufferAttribute);
      assert(mesh.geometry.attributes.canopyShape.normalized);
    }
    if (mesh.isInstancedMesh) {
      assert.equal(mesh.count,expected.count);
      assert.deepEqual(mesh.instanceMatrix.array,expected.instanceMatrix.array);
    }
    for (const [name,attr] of Object.entries(expected.geometry.attributes)) {
      const actual = mesh.geometry.attributes[name];
      if (actual.normalized && !attr.normalized) {
        assert(['color','normal'].includes(name));
        packedTypes.add(name);
        const scale = name === 'normal' ? 32767 : 65535;
        assert.equal(actual.array.byteLength,attr.array.byteLength / 2);
        let maxError = 0;
        for (let offset=0;offset<attr.array.length;offset++) {
          maxError = Math.max(maxError,Math.abs(actual.array[offset]/scale-attr.array[offset]));
        }
        assert(maxError <= .50001/scale);
      } else {
        assert.deepEqual(actual.array,attr.array);
      }
    }
    assert.deepEqual(mesh.geometry.index?.array,expected.geometry.index?.array);
  }
  assert(restored.children.some(mesh => mesh.material.name === 'woodland'));
  assert.deepEqual(packedTypes,new Set(['color','normal']));
});
