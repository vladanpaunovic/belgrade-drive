import * as THREE from 'three';

export function cityTileBuilder(config) {
  const jobs = new Map();
  let worker;
  function startWorker() {
    worker = new Worker(new URL('./city-tile-worker.js',import.meta.url),{type:'module'});
    worker.onerror = event => {
      for (const job of jobs.values()) job.reject(new Error(event.message));
      jobs.clear();
      worker.terminate();
      worker = undefined;
    };
    worker.onmessage = ({data}) => {
      const job = jobs.get(data.key);
      jobs.delete(data.key);
      if (data.error) job.reject(new Error(data.error));
      else job.resolve(data);
    };
    worker.postMessage({config});
  }
  // Download the worker's code while the first tile requests are in flight.
  startWorker();
  return request => new Promise((resolve,reject)=>{
    if (!worker) startWorker();
    jobs.set(request.key,{resolve,reject});
    worker.postMessage(request);
  });
}

// These groups are attached to the untransformed city scene and never move.
export function freezeStaticTransforms(group) {
  group.updateMatrixWorld(true);
  group.traverse(object => {
    object.matrixAutoUpdate = false;
    object.matrixWorldAutoUpdate = false;
  });
}

export function restoreCityTile(key, packets, materials) {
  const group = new THREE.Group();
  group.userData.streetMeshes = [];
  group.name = `Belgrade tile ${key}`;
  for (const packet of packets) {
    const {center,radius} = packet.sphere;
    const sphere = new THREE.Sphere(new THREE.Vector3(center.x,center.y,center.z),radius);
    let mesh;
    if (packet.instances) {
      const [geometry,side,front,shrub,crown] = materials.tree;
      const material = {shrub,treeSide:side,treeFront:front,matureTree:crown}[packet.material];
      mesh = new THREE.InstancedMesh(geometry,material,0);
      mesh.instanceMatrix = new THREE.InstancedBufferAttribute(packet.instances,16);
      mesh.count = mesh.instanceMatrix.count;
      mesh.boundingSphere = sphere;
    } else {
      const geometry = packet.instanceCount === undefined ? new THREE.BufferGeometry() : new THREE.InstancedBufferGeometry();
      if (geometry.isInstancedBufferGeometry) geometry.instanceCount = packet.instanceCount;
      for (const {name,array,itemSize,normalized,instanced} of packet.attributes) {
        const Attribute = instanced ? THREE.InstancedBufferAttribute : THREE.BufferAttribute;
        geometry.setAttribute(name,new Attribute(array,itemSize,normalized));
      }
      if (packet.index) geometry.setIndex(new THREE.BufferAttribute(packet.index,1));
      geometry.boundingSphere = sphere;
      mesh = new THREE.Mesh(geometry,materials[packet.material]);
    }
    if (packet.streetCenter) {
      mesh.userData.streetCenter = packet.streetCenter;
      group.userData.streetMeshes.push(mesh);
    }
    mesh.castShadow = packet.castShadow;
    mesh.receiveShadow = packet.receiveShadow;
    group.add(mesh);
  }
  return group;
}
