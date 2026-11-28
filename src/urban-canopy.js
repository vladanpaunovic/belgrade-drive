// Horizontal spans in street-tree-atlas.webp. The legacy cards retain their
// original dimensions after the transparent margins are trimmed.
export const treeCardSpans = [[0,232],[232,328],[560,208]];
export const matureCanopyHeight = 8;

export function* urbanTrees(packed, left, top) {
  if (!packed) return;
  const bytes = Uint8Array.from(atob(packed), byte => byte.charCodeAt(0));
  const data = new DataView(bytes.buffer);
  for (let offset = 0; offset + 4 <= bytes.length; offset += 4) {
    const word = data.getUint32(offset,true);
    yield [left+(word & 2047), top+((word >>> 11) & 2047), 0, (word >>> 22) & 31, (word >>> 27)/2];
  }
}
