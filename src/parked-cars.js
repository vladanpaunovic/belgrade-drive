import { polygonCollider } from './world-collision.js';

// Compact hatchbacks, saloons and small estates, with a palette drawn from the local fleet.
const profiles = [
  {width:1.70,length:3.78,top:1.46,back:.41,rear:.28,front:.24},
  {width:1.79,length:4.43,top:1.43,back:.28,rear:.14,front:.23},
  {width:1.82,length:4.58,top:1.51,back:.42,rear:.35,front:.23},
];
export const parkedPaint = ['#bdc2c1','#646d77','#40484a','#aeac9d','#a5a9ad','#665861','#9c5556','#d3d2c5'];

export function parkingFrame([qx,qz,bearing,variant,,surface]) {
  const x = qx/4, z = qz/4, angle = bearing*Math.PI/180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const point = (u,v) => [x+c*u+s*v,z-s*u+c*v];
  const profile = profiles[variant%3];
  return {x,z,point,profile,parkingSurface: surface === 2 ? .168 : .045};
}

export function parkedColliders(rows = []) {
  return rows.flatMap(row => {
    if (row[3] < 0) return [];
    const {profile:{width,length,top},point,parkingSurface} = parkingFrame(row);
    const ring = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>point(u*width/2,v*length/2));
    return [{ring,collider:{...polygonCollider(ring,'street'),roofHeight:top+parkingSurface}}];
  });
}
