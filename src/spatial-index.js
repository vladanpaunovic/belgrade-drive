export function spatialIndex(size) {
  const cells = new Map();
  const empty = [];
  const key = (i,j) => `${i},${j}`;
  return {
    insert(item, points, margin = 0) {
      const x = points.map(p => p[0]), z = points.map(p => p[1]);
      const x0 = Math.floor((Math.min(...x)-margin)/size), x1 = Math.floor((Math.max(...x)+margin)/size);
      const z0 = Math.floor((Math.min(...z)-margin)/size), z1 = Math.floor((Math.max(...z)+margin)/size);
      for (let j=z0;j<=z1;j++) {
        for (let i=x0;i<=x1;i++) {
          const cell = key(i,j);
          if (!cells.has(cell)) cells.set(cell, []);
          cells.get(cell).push(item);
        }
      }
    },
    at(x,z) {
      return cells.get(key(Math.floor(x/size),Math.floor(z/size))) ?? empty;
    },
  };
}
