import blocks from './usce-blocks.json' with { type: 'json' };

// Keep solid street furniture in the base tile even when its visual detail is unloaded.
export function usceSolids(left, top, size) {
  return blocks.filter(({bounds:[west,north,east,south]}) =>
    east >= left && south >= top && west <= left+size && north <= top+size).flatMap(block => block.solids);
}
