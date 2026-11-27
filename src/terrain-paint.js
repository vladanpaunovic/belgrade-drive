// Split at the same X, Z and diagonal edges as the terrain raster triangles.
// Asphalt and markings then share a plane on either side of every change of grade.
export function drapePolygon(layer, vertices, height, lift, shade, step) {
  let pieces=[vertices];
  for (let axis=0;axis<3;axis++) {
    const coordinate = p => axis===0 ? p[0] : axis===1 ? p[2] : p[0]+p[2];
    let min=Infinity,max=-Infinity;
    for (const point of vertices) {
      const v=coordinate(point);
      min=Math.min(min,v); max=Math.max(max,v);
    }
    for (let cut=(Math.floor(min/step)+1)*step;cut<max-1e-7;cut+=step) {
      const next=[];
      for (const polygon of pieces) {
        const low=[],high=[];
        let a=polygon.at(-1), da=coordinate(a)-cut;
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
    for (let i=2;i<polygon.length;i++) layer.tri(polygon[0],polygon[i-1],polygon[i],shade);
  }
}
