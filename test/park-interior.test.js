import assert from 'node:assert/strict';
import test from 'node:test';
import {parkInterior} from '../src/park-interior.js';
import {signedDistance} from '../src/world-collision.js';

test('park strips preserve ground and tree clearance on both sides of holes and strip seams', () => {
  const ring = radius => Array.from({length:24}, (_,i) => {
    const angle = i * Math.PI / 12;
    return [Math.cos(angle)*radius, 48 + Math.sin(angle)*radius];
  });
  const outer = ring(110), hole = ring(24);
  outer.push(outer[0]);
  const contains = parkInterior([outer,hole]);
  for (const z of [-64,-48,-4,0,24,44,47.999,48,48.001,52,72,96,158]) {
    for (let x=-115; x<=115; x++) {
      for (const clearance of [0,4]) {
        const expected = signedDistance(x,z,outer) < -clearance && signedDistance(x,z,hole) >= clearance;
        assert.equal(contains(x,z,clearance===4), expected, JSON.stringify({x,z,clearance}));
      }
    }
  }
});
