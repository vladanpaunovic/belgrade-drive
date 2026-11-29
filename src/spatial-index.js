export function spatialIndex(size) {
  const columns = new Map();
  const empty = [];
  return {
    insert(item, points, margin = 0, keepBounds = false) {
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      for (const [x,z] of points) {
        left = Math.min(left,x);
        right = Math.max(right,x);
        top = Math.min(top,z);
        bottom = Math.max(bottom,z);
      }
      const x0 = Math.floor((left-margin)/size), x1 = Math.floor((right+margin)/size);
      const z0 = Math.floor((top-margin)/size), z1 = Math.floor((bottom+margin)/size);
      for (let i=x0;i<=x1;i++) {
        let column = columns.get(i);
        if (!column) {
          column = new Map();
          columns.set(i,column);
        }
        for (let j=z0;j<=z1;j++) {
          const cell = column.get(j);
          if (cell) cell.push(item);
          else column.set(j,[item]);
        }
      }
      if (keepBounds) return [left,right,top,bottom];
    },
    at(x,z) {
      return columns.get(Math.floor(x/size))?.get(Math.floor(z/size)) ?? empty;
    },
  };
}
