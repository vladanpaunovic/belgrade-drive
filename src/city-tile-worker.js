import * as THREE from 'three';
import { createTerrain } from './terrain.js';
import { blendElevation, elevationBlendWidth, mapLayer, rasterSample, readTileGeometry } from './city-tile-data.js';
import { buildCityTile } from './city-tile-mesh.js';
import storefronts from './mapped-storefronts.json' with {type:'json'};

// Material names travel with the geometry. Textures and GPU materials stay on the renderer thread.
const materials = {};
for (const name of ['grass','fields','woodland','walls','roofs','cityFacade','asphalt','roadPaint','paths','setts','verges','details','fortressStone','water',
  'usceGlass','zemun3','zemun4','townFrontage','surcinPanorama','obrenovacPanorama','borcaPanorama','grockaPanorama',
  'stopText','treeSide','treeFront','shrub','matureTree']) {
  materials[name] = new THREE.MeshBasicMaterial({name});
}
materials.tree = [new THREE.PlaneGeometry(1,1).translate(0,.5,0),materials.treeSide,materials.treeFront,materials.shrub,materials.matureTree];

let config, centerHeight;

// Keep positions and UVs exact. WebGL reads byte normals and tints directly
// as normalized values, with at most half a quantization step per component.
function packAttribute(name, attribute) {
  const {array,itemSize,normalized} = attribute;
  if (name !== 'normal' && name !== 'color' || !(array instanceof Float32Array)) {
    return {name,array,itemSize,normalized};
  }
  const signed = name === 'normal';
  const packed = signed ? new Int8Array(array.length) : new Uint8Array(array.length);
  const minimum = signed ? -1 : 0;
  const scale = signed ? 127 : 255;
  for (let i=0;i<array.length;i++) {
    const value = array[i];
    if (!(value >= minimum && value <= 1)) return {name,array,itemSize,normalized};
    packed[i] = Math.round(value * scale);
  }
  return {name,array:packed,itemSize,normalized:true};
}

self.onmessage = ({data}) => {
  if (data.config) {
    config = data.config;
    centerHeight = createTerrain(config.elevations).height;
    return;
  }
  const {key,raw,neighbours,hidden} = data;
  try {
    const {core,size,step} = config;
    const tile = readTileGeometry(raw,key,size,step);
    tile.storefronts = storefronts[key];
    const rasters = new Map(neighbours.map(([k,raster])=>{
      const [i,j] = k.split('_').map(Number);
      return [k,rasterSample(raster,step,size,i*size,j*size)];
    }));
    const east = tile.left+size, south = tile.top+size;
    const outsideBlend = east <= core[0]-elevationBlendWidth || tile.left >= core[1]+elevationBlendWidth ||
      south <= core[2]-elevationBlendWidth || tile.top >= core[3]+elevationBlendWidth;
    const height = (x,z) => {
      if (x >= tile.left && x < east && z >= tile.top && z < south) {
        return outsideBlend ? tile.height(x,z) : blendElevation(x,z,core,centerHeight,tile.height);
      }
      // Footprints, trees and draped surfaces can extend across the tile boundary.
      const other = rasters.get(`${Math.floor(x/size)}_${Math.floor(z/size)}`) ?? tile.height;
      return blendElevation(x,z,core,centerHeight,other);
    };
    const group = buildCityTile(tile,height,materials,core,step,size,id=>hidden.includes(id));
    const transfers = [];
    const meshes = group.children.map(mesh=>{
      const geometry = mesh.geometry;
      const packet = {streetCenter:mesh.userData.streetCenter,material:mesh.material.name,castShadow:mesh.castShadow,receiveShadow:mesh.receiveShadow};
      if (mesh.isInstancedMesh) {
        packet.instances = mesh.instanceMatrix.array;
        transfers.push(packet.instances.buffer);
        mesh.computeBoundingSphere();
        packet.sphere = mesh.boundingSphere;
      } else {
        if (geometry.isInstancedBufferGeometry) packet.instanceCount = geometry.instanceCount;
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        packet.sphere = geometry.boundingSphere;
        packet.attributes = Object.entries(geometry.attributes).map(([name,attribute])=>{
          const packed = packAttribute(name,attribute);
          if (attribute.isInstancedBufferAttribute) packed.instanced = true;
          transfers.push(packed.array.buffer);
          return packed;
        });
        packet.index = geometry.index?.array;
        if (packet.index) transfers.push(packet.index.buffer);
      }
      return packet;
    });
    const canvas = typeof OffscreenCanvas === 'function' && new OffscreenCanvas(size/3,size/3);
    const mini = canvas && mapLayer(tile,size,canvas).transferToImageBitmap() || null;
    if (mini) transfers.push(mini);
    self.postMessage({key,meshes,mini},transfers);
  } catch (error) {
    self.postMessage({key,error:error.message});
  }
};
