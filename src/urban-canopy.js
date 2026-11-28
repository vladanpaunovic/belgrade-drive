import shards from './urban-canopy-index.json' with {type:'json'};

const available = new Set(shards);

export function urbanCanopyLoader(baseUrl) {
  const cache = new Map();
  return async key => {
    const shard = key.split('_').map(n => Math.floor(Number(n)/4)).join('_');
    if (!available.has(shard)) return;
    let request = cache.get(shard);
    if (!request) {
      request = fetch(`${baseUrl}data/urban-canopy/${shard}.json`)
        .then(response => {
          if (!response.ok) throw new Error('Canopy data unavailable');
          return response.json();
        })
        .catch(() => {
          if (cache.get(shard) === request) cache.delete(shard);
        });
    }
    cache.delete(shard);
    cache.set(shard,request);
    if (cache.size > 12) cache.delete(cache.keys().next().value);
    return (await request)?.[key];
  };
}

export function* urbanTrees(packed, left, top) {
  if (!packed) return;
  const bytes = Uint8Array.from(atob(packed), byte => byte.charCodeAt(0));
  const data = new DataView(bytes.buffer);
  for (let offset = 0; offset + 4 <= bytes.length; offset += 4) {
    const word = data.getUint32(offset,true);
    yield [left+(word & 2047), top+((word >>> 11) & 2047), 0, (word >>> 22) & 31, (word >>> 27)/2];
  }
}
