// Split at the same X, Z and diagonal edges as the terrain raster triangles.
// Asphalt and markings then share a plane on either side of every change of grade.
export function drapePolygon(layer, vertices, height, lift, shade, step, surfaceUV) {
  let minX=Infinity, minZ=Infinity, minDiagonal=Infinity;
  let maxX=-Infinity, maxZ=-Infinity, maxDiagonal=-Infinity;
  for (const point of vertices) {
    const x=point[0], z=point[2], diagonal=x+z;
    minX=Math.min(minX,x); maxX=Math.max(maxX,x);
    minZ=Math.min(minZ,z); maxZ=Math.max(maxZ,z);
    minDiagonal=Math.min(minDiagonal,diagonal); maxDiagonal=Math.max(maxDiagonal,diagonal);
  }
  const cutX=(Math.floor(minX/step)+1)*step;
  const cutZ=(Math.floor(minZ/step)+1)*step;
  const cutDiagonal=(Math.floor(minDiagonal/step)+1)*step;
  // Emit the original fan directly when no terrain edge can split it.
  if (cutX>=maxX-1e-7 && cutZ>=maxZ-1e-7 && cutDiagonal>=maxDiagonal-1e-7) {
    for (let i=2;i<vertices.length;i++) layer.tri(vertices[0],vertices[i-1],vertices[i],shade,surfaceUV);
    return;
  }
  const first=[cutX,cutZ,cutDiagonal], last=[maxX,maxZ,maxDiagonal];
  let pieces=[vertices];
  for (let axis=0;axis<3;axis++) {
    const coordinate = p => axis===0 ? p[0] : axis===1 ? p[2] : p[0]+p[2];
    for (let cut=first[axis];cut<last[axis]-1e-7;cut+=step) {
      const next=[];
      for (const polygon of pieces) {
        const low=[],high=[];
        let a=polygon[polygon.length-1], da=coordinate(a)-cut;
        for (const b of polygon) {
          const db=coordinate(b)-cut;
          if ((da < -1e-7 && db > 1e-7) || (da > 1e-7 && db < -1e-7)) {
            const t=da/(da-db), x=a[0]+(b[0]-a[0])*t, z=a[2]+(b[2]-a[2])*t;
            const p=[x,height(x,z)+lift,z];
            low.push(p); high.push(p);
          }
          if (db<=1e-7) low.push(b);
          if (db>=-1e-7) high.push(b);
          a=b; da=db;
        }
        if (low.length>=3) next.push(low);
        if (high.length>=3) next.push(high);
      }
      pieces=next;
    }
  }
  for (const polygon of pieces) {
    for (let i=2;i<polygon.length;i++) layer.tri(polygon[0],polygon[i-1],polygon[i],shade,surfaceUV);
  }
}
