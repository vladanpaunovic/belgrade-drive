import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {restoreCityTile} from '../src/city-tile-builder.js';
import {buildCityTile,buildingMeshes} from '../src/city-tile-mesh.js';
import {readTile,blendElevation,rasterSample} from '../src/city-tile-data.js';
import {createTerrain} from '../src/terrain.js';
import surveyed from '../src/zemun-frontages.json' with {type:'json'};
import towns from '../src/town-frontages.json' with {type:'json'};
import corridors from '../src/corridor-frontages.json' with {type:'json'};
import corridorBarriers from '../src/corridor-barriers.json' with {type:'json'};
import corridorStreets from '../src/corridor-streets.json' with {type:'json'};
import storefronts from '../src/mapped-storefronts.json' with {type:'json'};
import crossSections from '../src/street-cross-sections.json' with {type:'json'};
import { facadeBatch } from '../src/streamed-facades.js';
import { residentialWallFinish, residentialWallLayout } from '../src/residential-facades.js';
import {createCityCollision} from '../server/multiplayer/map.js';
import {streamedBuildings} from '../src/building-massing.js';

test('transferred tile preserves geometry, instance placement, bounds, and shadows',async () => {
  const read = name=>JSON.parse(readFileSync(new URL('../public/data/'+name,import.meta.url)));
  const raw = read('city/-2_0.json'), key = '-2_0', size = 1536, step = 48;
  const canopy = Buffer.alloc((size/24)**2/4);
  canopy[0] = 0b111001;
  raw.cover = [raw.cover[0], null, canopy.toString('base64')];
  const elevations = read('elevation.json'), core = read('stari-grad.json').bounds;
  const neighbour = read('city/-1_0.json');
  const tree = Buffer.alloc(4);
  tree.writeUInt32LE((200 | (425 << 11) | (13 << 22) | (17 << 27)) >>> 0);
  raw.urbanCanopy = tree.toString('base64');
  let response;
  globalThis.self = {postMessage:(data,transfer)=>{response = structuredClone(data,{transfer});}};
  try {
    await import('../src/city-tile-worker.js');
    self.onmessage({data:{config:{core,size,step,elevations}}});
    for (const [key,atlas] of [['-10_1','surcinPanorama'],['-13_11','obrenovacPanorama'],
      ['-1_-4','borcaPanorama'],['13_10','grockaPanorama']]) {
      self.onmessage({data:{key,raw:read(`city/${key}.json`),neighbours:[],hidden:[]}});
      assert.ifError(response.error);
      assert(response.meshes.some(mesh=>mesh.material===atlas && mesh.attributes.some(attr=>attr.name==='uv')));
      assert(response.meshes.every(mesh=>mesh.material),key);
    }
    const bankTile = '3_8';
    const bank = read(`city/${bankTile}.json`);
    self.onmessage({data:{key:bankTile,raw:bank,neighbours:[],hidden:[]}});
    assert.ifError(response.error);
    const bankCards = response.meshes.find(mesh=>mesh.material==='matureTree').instances;
    const bankHeight = rasterSample(bank.height,step,size,3*size,8*size);
    assert(crossSections[bankTile].understory.length >= 10);
    for (const [x,z,height,width] of crossSections[bankTile].understory) {
      let matches = 0;
      for (let at=0; at<bankCards.length; at+=16) {
        if (bankCards[at+12]!==x || bankCards[at+14]!==z || Math.abs(bankCards[at+5]-height)>1e-5) continue;
        assert.ok(Math.abs(bankCards[at+13]-(bankHeight(x,z)+.04-height*.43)) < 1e-4);
        assert.ok(Math.abs(Math.hypot(bankCards[at],bankCards[at+2])-width) < 1e-5);
        matches++;
      }
      assert.equal(matches,2);
    }
    self.onmessage({data:{key,raw,neighbours:[['-1_0',neighbour.height]],hidden:[]}});
    assert(!response.meshes.some(mesh=>mesh.material.endsWith('Panorama')));
  } finally {
    delete globalThis.self;
  }
  assert.ifError(response.error);
  const materials = Object.fromEntries(response.meshes.map(({material})=>[material,new THREE.MeshBasicMaterial({name:material})]));
  materials.tree = [new THREE.PlaneGeometry(1,1).translate(0,.5,0), materials.treeSide, materials.treeFront,
    materials.shrub, materials.matureTree];
  const tile = readTile(raw,key,size,step);
  tile.storefronts = storefronts[key];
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
    if (mesh.material.name === 'asphalt') {
      const run = object.getAttribute('pavingRun');
      assert(run.array instanceof Uint8Array);
      assert.equal(run.count,object.getAttribute('position').count);
      assert.equal(run.normalized,false);
    }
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
        const signed = name === 'normal';
        assert(actual.array instanceof (signed ? Int8Array : Uint8Array));
        const scale = signed ? 127 : 255;
        assert.equal(actual.array.byteLength,attr.array.byteLength / 4);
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
  const crowns = restored.children.find(mesh => mesh.material === materials.matureTree);
  let measuredCards = 0;
  for (let i=0; i<crowns.count; i++) {
    const treeTransform = new THREE.Matrix4();
    crowns.getMatrixAt(i,treeTransform);
    const position = new THREE.Vector3(), scale = new THREE.Vector3();
    treeTransform.decompose(position,new THREE.Quaternion(),scale);
    if (position.x!==-2*size+200 || position.z!==425) continue;
    measuredCards++;
    assert.ok(Math.abs(position.y-height(position.x,position.z)-.04)<1e-5);
    assert.equal(scale.y,13);
    assert.ok(Math.abs(scale.x-8.5)<1e-5);
  }
  assert.equal(measuredCards,2);
  assert.deepEqual(packedTypes,new Set(['color','normal']));
});

test('every surveyed façade keys to a distinct shipped footprint edge', () => {
  const edges = new Set(['-3_-2','-3_-3','12_27','-13_11','-14_11','-10_1','-9_1','-1_-4','-1_-5','13_10'].flatMap(key => {
    const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
    return streamedBuildings(raw).flatMap(([, ,packed])=>{
      const ring = packed.map(([x,z])=>[x/2,z/2]);
      return ring.map((a,i)=>[a,ring[(i+1)%ring.length]].sort().join('|'));
    });
  }));
  const keys = [...surveyed,...towns,...corridors].flatMap(({faces})=>faces.map(({edge})=>edge.toSorted().join('|')));
  assert.equal(new Set(keys).size,keys.length);
  for (const key of keys) assert.ok(edges.has(key),key);
});

test('corridor atlas panels have attributable sources and bounded texture cost', () => {
  const source = JSON.parse(readFileSync(new URL('../public/data/panoramax-frontages.json',import.meta.url)));
  const edge = points => points.toSorted().join('|');
  for (const [key,{atlas,atlasSize = [2048,1024],items,walls,street}] of Object.entries(source.areas)) {
    const packed = readFileSync(new URL('../public/'+atlas,import.meta.url));
    assert(packed.length < 160_000,key);
    const runtime = corridors.filter(site=>site.panorama===key+'Panorama').flatMap(site=>site.faces);
    for (const face of runtime) {
      const record = walls.find(wall=>edge(wall.edge)===edge(face.edge));
      assert(record);
      assert.notEqual(record.source,record.matchFrame);
      for (const id of [record.source,record.matchFrame]) {
        assert.equal(items[id].license,source.license);
        assert.equal(items[id].creator,'BrackoNe');
        assert(items[id].item.endsWith(id));
      }
      if (!face.box) continue;
      assert.deepEqual(face.box,record.box);
      assert.match(items[record.source].sha256,/^[a-f0-9]{64}$/);
      const [x,y,width,height] = face.box;
      assert(x>=2 && y>=2 && width>0 && height>0 && x+width<=atlasSize[0]-2 && y+height<=atlasSize[1]-2);
    }
    if (!street) continue;
    for (const entry of Object.values(street).flat()) {
      assert.equal(new Set(entry.items).size,2);
      for (const id of entry.items) {
        assert.equal(items[id].license,source.license);
        assert.equal(items[id].creator,'BrackoNe');
        assert(Number.isFinite(items[id].imageCenterBearing));
        assert.notEqual(items[id].imageCenterBearing,items[id].heading+180);
      }
    }
  }
});

test('surveyed boundaries and utility poles share client and server collision footprints', () => {
  const map = createCityCollision();
  for (const [key,rows] of Object.entries(corridorBarriers)) {
    const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
    const tile = readTile(raw,key,1536,48);
    assert.deepEqual(tile.realm.barriers.slice(-rows.length),rows);
    for (const [,[a,b]] of rows) {
      const x = (a[0]+b[0])/4, z = (a[1]+b[1])/4;
      const client = tile.buildingIndex.at(x,z).find(wall=>wall.kind==='street' && wall.distance(x,z)<0);
      assert(client);
      assert.equal(map.collide(x,z,.1)?.distance(x,z),client.distance(x,z));
    }
  }
  for (const [key,{poles = []}] of Object.entries(corridorStreets)) {
    const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
    const tile = readTile(raw,key,1536,48);
    for (const [,x,z] of poles) {
      const client = tile.buildingIndex.at(x,z).find(pole=>pole.kind==='street' && pole.distance(x,z)<0);
      assert(client,`${key} pole ${x},${z}`);
      assert.equal(map.collide(x,z,.1)?.distance(x,z),client.distance(x,z));
    }
  }
});

test('mapped shops decorate real walls on both sides of the city', () => {
  for (const key of ['-2_0','12_27','-13_11','-9_1']) {
    const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
    const edges = new Set(raw.buildings.flatMap(([, ,ring])=>
      ring.map((point,i)=>[point,ring[(i+1)%ring.length]].sort().join('|'))));
    assert(storefronts[key].length > 1,key);
    for (const [ax,az,bx,bz,fraction,kind] of storefronts[key]) {
      assert(edges.has([[ax,az],[bx,bz]].sort().join('|')),key);
      assert(fraction >= 0 && fraction <= 99 && kind >= 1 && kind <= 6,key);
    }
  }
});

test('a corner retail footprint uses one entrance and keeps the side elevation unsigned', () => {
  const ring = [[0,0],[12,0],[12,9],[0,9]];
  const road = (a, dx, dz) => ({a,dx,dz,length:30,mode:0,width:7});
  const roads = [road([-5,-6],1,0),road([20,-5],0,1)];
  const materials = Object.fromEntries(['walls','roofs','details','cityFacade'].map(name=>
    [name,new THREE.MeshBasicMaterial()]));
  for (const mapped of [undefined,[[0,0,24,0,50,2]]]) {
    const group = new THREE.Group();
    buildingMeshes(group,{
      buildings:[{ring,meters:3.9,style:1,form:3}],
      roadIndex:{at:()=>roads},buildingIndex:{at:()=>[]},storefronts:mapped,
    },()=>0,materials,()=>false);
    const {facadeStyle} = group.children.find(mesh=>mesh.material===materials.cityFacade).geometry.attributes;
    const frontage = Array.from({length:facadeStyle.count},(_,i)=>facadeStyle.getZ(i));
    assert.deepEqual(new Set(frontage.slice(0,-12)),new Set([mapped ? 65 : 225]));
    assert.deepEqual(frontage.slice(-12),[1,1,1,1,0,0,0,0,0,0,0,0]);
  }
});

test('long house roofs use their short span and preserve a mapped flat roof', () => {
  const ring = [[0,0],[21,0],[21,5],[0,5]];
  const materials = Object.fromEntries(['walls','roofs','details','cityFacade'].map(name=>
    [name,new THREE.MeshBasicMaterial()]));
  const levels = form => {
    const group = new THREE.Group();
    buildingMeshes(group,{
      buildings:[{ring,meters:5.6,style:2,form}],
      roadIndex:{at:()=>[]},buildingIndex:{at:()=>[]},
    },()=>0,materials,()=>false);
    const roof = group.children.find(mesh=>mesh.material===materials.roofs).geometry.attributes.position;
    const y = Array.from({length:roof.count},(_,i)=>roof.getY(i));
    return Math.max(...y)-Math.min(...y);
  };
  assert.ok(Math.abs(levels(1)-2.3)<1e-5);
  assert.equal(levels(1 | 4 << 3),0);
});

test('streamed openings use the wall UVs and extend inward on either winding', () => {
  for (const reverse of [false,true]) {
    const layer = facadeBatch();
    const group = new THREE.Group();
    layer.add([0,0],[5,0],-.3,3,0,0,{tint:new THREE.Color(),levels:1},
      {family:1,bays:1,frontage:2},0,reverse,{left:.2,right:.6,low:.2,high:.8,depth:.25});
    layer.render(group,new THREE.MeshBasicMaterial());
    const {position,uv} = group.children[0].geometry.attributes;
    const reveal = Array.from({length:position.count},(_,i)=>i).filter(i=>position.getZ(i)!==0);
    assert.equal(reveal.length,4);
    for (const i of reveal) {
      assert.equal(position.getZ(i),reverse ? .25 : -.25);
      assert.ok(Math.abs(position.getX(i)/5-uv.getX(i))<.00001);
      assert.ok(Math.abs(position.getY(i)/3-uv.getY(i))<.00001);
    }
  }
});

test('ordinary elevations fit openings to the full wall and preserve designated material paths', () => {
  const profile = {levels:2,family:0};
  const brick = residentialWallFinish(profile,1,105,6,2,'#ab7964',false,0);
  assert.equal(brick,9);
  for (const mapped of ['#a5bfca','#b7af9d','#a78768']) {
    assert.equal(residentialWallFinish(profile,1,105,6,2,mapped,false,0),undefined);
  }
  for (const family of [2,4]) {
    assert.equal(residentialWallFinish({family,levels:4},2,200,14,1,undefined,false,0),undefined);
  }
  const options = {primary:true,street:true,gable:false,blocked:false,traditional:false,
    levels:2,use:1,seed:2 << 18,edge:0,finish:brick};
  const left = residentialWallLayout(11,options);
  const right = residentialWallLayout(11,{...options,edge:1});
  assert.equal(left.bays,1);
  assert.equal(left.frontage,44);
  assert.equal(right.phase-left.phase,32);
  assert.ok(Math.abs((left.entry.right-left.entry.left)*11-2.32)<1e-8);
  assert.ok(Math.abs(right.entry.left+left.entry.right-1)<1e-8);
  assert.equal(left.entry.depth,.34);
  assert.equal(residentialWallLayout(5,options).entry.depth,.16);
  assert.ok(left.balcony.low > 1 && left.balcony.high < 2);
  assert.equal(residentialWallLayout(11,{...options,levels:1}).balcony,undefined);
  assert.equal(residentialWallLayout(11,{...options,primary:false,street:false,blocked:true}).phase,0);
  assert.notEqual(residentialWallLayout(5,options).phase,left.phase);
});

test('modeled residential compositions reach the comparison roads and independent suburbs', () => {
  const materials = Object.fromEntries(['walls','roofs','details','cityFacade','borcaPanorama'].map(name=>
    [name,new THREE.MeshBasicMaterial()]));
  const sites = [
    ['-1_-4',-386.99,-5739.64], ['-1_-5',-231.166956,-6936.092541],
    ['-13_-3',-19701.493687,-3964.199295], ['5_4',8261.480441,6610.989256],
  ];
  for (const [key,x,z] of sites) {
    const raw = JSON.parse(readFileSync(new URL(`../public/data/city/${key}.json`,import.meta.url)));
    const tile = readTile(raw,key,1536,48);
    tile.buildings = tile.buildings.filter(({ring:[a]})=>Math.hypot(a[0]-x,a[1]-z)<130);
    const group = new THREE.Group();
    buildingMeshes(group,tile,tile.height,materials,()=>false);
    const {position,facadeStyle} = group.children.find(mesh=>mesh.material===materials.cityFacade).geometry.attributes;
    const finishes = new Set(), layouts = new Set();
    for (let i=0;i<facadeStyle.count;i++) {
      if (Math.hypot(position.getX(i)-x,position.getZ(i)-z)>85 || facadeStyle.getX(i)<8) continue;
      const layout = facadeStyle.getY(i)%32;
      if (!layout) continue;
      finishes.add(facadeStyle.getX(i));
      layouts.add(layout);
    }
    assert.ok(finishes.size>=2,key);
    assert.ok(layouts.size>=8,key);
  }
});
