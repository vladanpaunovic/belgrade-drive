import * as THREE from 'three';
import { createTerrain } from './terrain.js';
import { blendElevation, mapLayer, rasterSample, readTileGeometry } from './city-tile-data.js';
import { buildCityTile } from './city-tile-mesh.js';

// Material names travel with the geometry. Textures and GPU materials stay on the renderer thread.
const materials = {};
for (const name of ['grass','walls','roofs','cityFacade','asphalt','paths','setts','details','water','usceGlass','stopText','treeSide','treeFront']) {
  materials[name] = new THREE.MeshBasicMaterial({name});
}
materials.tree = [new THREE.PlaneGeometry(1,1).translate(0,.5,0),materials.treeSide,materials.treeFront];

let config, centerHeight;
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
    const rasters = new Map(neighbours.map(([k,raster])=>{
      const [i,j] = k.split('_').map(Number);
      return [k,rasterSample(raster,step,size,i*size,j*size)];
    }));
    rasters.set(key,tile.height);
    const height = (x,z) => blendElevation(x,z,core,centerHeight,
      rasters.get(`${Math.floor(x/size)}_${Math.floor(z/size)}`) ?? tile.height);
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
        geometry.computeBoundingSphere();
        packet.sphere = geometry.boundingSphere;
        packet.attributes = Object.entries(geometry.attributes).map(([name,{array,itemSize}])=>{
          transfers.push(array.buffer);
          return {name,array,itemSize};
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
