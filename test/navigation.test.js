import test from 'node:test';
import assert from 'node:assert/strict';
import { createAddressSearch } from '../src/navigation-search.js';
import { createRouteFinder } from '../src/navigation-route.js';

test('exact address lookup accepts Serbian Cyrillic, an alias, and a district', () => {
  const search = createAddressSearch({
    addresses: [
      ['Kneza Mihaila', '48A', 50, 20, 'Stari Grad'],
      ['Kneza Mihaila', '48A', 600, 20, 'Grocka'],
      ['Kneza Mihaila', '49', 49, 20, 'Stari Grad'],
    ],
    streets: [['Kneza Mihaila', 55, 25]],
  }, [], [['Stari Grad', 0, 0], ['Grocka', 600, 0]]);
  const origin = { x: 0, z: 0 };
  const result = search('Кнез Михаилова 48А, Гроцка', origin);
  assert.equal(result.length, 1);
  assert.deepEqual([result[0].name, result[0].area, result[0].type], ['Kneza Mihaila 48A', 'Grocka', 'Address']);
  const missing = search('Kneza Mihaila 9999', origin);
  assert.deepEqual(missing.map(place => [place.type, place.missingNumber]), [['Street', true]]);
});

test('routing follows one-way travel and ends at the projected approach', () => {
  const find = createRouteFinder({
    names: ['One-way street'],
    nodes: [[0, 0], [400, 0]],
    ways: [[0, 1, 100, [0, 1]]],
  });
  assert.deepEqual(find({ x: 100, z: 0 }, { x: 250, z: 12 }).path, [[100, 0], [250, 0]]);
  assert.throws(() => find({ x: 250, z: 0 }, { x: 100, z: 12 }), /No connected driving route/);
});

test('routing detours around a forbidden turn and keeps grade-separated roads separate', () => {
  const find = createRouteFinder({
    names: ['Entry', 'Exit', 'Detour', 'Overpass'],
    nodes: [[0, 0], [200, 0], [400, 0], [200, 160], [400, 160], [300, -200], [300, 200]],
    ways: [
      [0, 1, 100, [0, 1]], [1, 1, 100, [1, 2]],
      [2, 1, 100, [1, 3, 4, 2]], [3, 0, 100, [5, 6]],
    ],
    turns: [[1, 0, 1, 0]],
  });
  assert.deepEqual(find({ x: 0, z: 0 }, { x: 400, z: 0 }).path, [[0, 0], [200, 0], [200, 160], [400, 160], [400, 0]]);
  assert.throws(() => find({ x: 0, z: 0 }, { x: 300, z: -140 }), /No connected driving route/);
});
