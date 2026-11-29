import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { vehiclePlacement } from '../src/terrain.js';
import { buildTram, makeTransitVehicle } from '../src/transit-models.js';

test('the tram fits the GSP body envelope and retains four recessed gangways', () => {
  const model = buildTram();
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.x - 2.3) < .0001);
  assert.ok(Math.abs(size.z - 32.366) < .0001);

  const hitSide = z => new THREE.Raycaster(new THREE.Vector3(4, 1.9, z), new THREE.Vector3(-1, 0, 0))
    .intersectObject(model, true)[0].point.x;
  for (const z of [-8.995, -2.25, 2.25, 8.995]) assert.ok(hitSide(z) < 1.08);
  for (const z of [-11, -5, 0, 5, 11]) assert.ok(hitSide(z) > 1.14);

  const triangles = model.children.reduce((total, child) => total + child.geometry.attributes.position.count / 3, 0);
  assert.ok(triangles < 6500);
  assert.ok(model.children.length <= 8);
});

test('pooled tram geometry, displays and collector align with the vehicle and track', () => {
  const createRadialGradient = () => ({ addColorStop() {} });
  globalThis.document = {
    createElement: () => ({ getContext: () => ({ createRadialGradient, fillRect() {} }) }),
  };
  try {
    const scene = new THREE.Scene();
    const source = buildTram();
    const tram = makeTransitVehicle(scene, source, 0);
    const copy = makeTransitVehicle(scene, source, 0);
    const bus = makeTransitVehicle(scene, new THREE.Group(), 3);
    assert.equal(tram.width, 2.3);
    assert.equal(tram.length, 32.366);
    assert.equal(bus.width, 2.58);
    assert.equal(bus.length, 12);
    assert.equal(bus.front.position.z, 5.89);
    assert.equal(tram.body.children[0].children[0].geometry, copy.body.children[0].children[0].geometry);

    vehiclePlacement(() => 0)(tram.body, 0, 0, 0, 9);
    scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(tram.body.children[0]);
    assert.ok(Math.abs(bounds.min.y - .178) < .0001);
    assert.ok(Math.abs(bounds.max.y - 5.678) < .0001);

    for (const [end, sign] of [[1, tram.front], [-1, tram.rear]]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(0, sign.position.y + tram.body.position.y, end * 18),
        new THREE.Vector3(0, 0, -end));
      assert.equal(ray.intersectObject(tram.body, true)[0].object, sign);
    }
  } finally {
    delete globalThis.document;
  }
});
