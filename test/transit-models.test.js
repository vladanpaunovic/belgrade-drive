import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { vehiclePlacement } from '../src/terrain.js';
import { buildTatraTram } from '../src/tatra-tram-model.js';
import { createTransit } from '../src/transit.js';
import { TATRA_KT4, transitDimensions } from '../src/transit-dimensions.js';
import { buildTram, makeTransitVehicle } from '../src/transit-models.js';

const canvasDocument = {
  createElement: () => ({ getContext: () => ({
    createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillText() {},
  }) }),
};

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
  const saloon = new THREE.Raycaster(new THREE.Vector3(4, 1.4, .64), new THREE.Vector3(-1, 0, 0))
    .intersectObject(model, true);
  assert.ok(saloon[0].object.material.transparent);
  assert.ok(saloon.some(({ point, object }) => !object.material.transparent && Math.abs(point.x) < 1.1));

  const triangles = model.children.reduce((total, child) => total + child.geometry.attributes.position.count / 3, 0);
  assert.ok(triangles < 6500);
  assert.ok(model.children.length <= 8);
});

test('pooled tram geometry, displays and collector align with the vehicle and track', () => {
  globalThis.document = canvasDocument;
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

    const tatra = makeTransitVehicle(scene, buildTatraTram(), 0, TATRA_KT4);
    const size = transitDimensions(0, TATRA_KT4);
    const shell = tatra.body.children[0];
    // Test the shared model envelope before adding projected contact planes.
    const model = buildTatraTram();
    const kt4Bounds = new THREE.Box3().setFromObject(model);
    assert.ok(Math.abs(kt4Bounds.max.x - size.width / 2) < .0001);
    assert.ok(Math.abs(kt4Bounds.max.z - size.length / 2) < .0001);
    assert.ok(Math.abs(kt4Bounds.max.y - 5.5) < .0001);
    let meshes = 0, triangles = 0;
    model.traverse(part => {
      if (part.isMesh) {
        meshes++;
        triangles += part.geometry.attributes.position.count / 3;
      }
    });
    assert.ok(meshes <= 7 && triangles < 4200);
    assert.equal(tatra.sections[0], shell.children[0]);
    assert.equal(tatra.sections[1], shell.children[1]);
    const bend = .2;
    tatra.sections[0].rotation.y = -bend;
    tatra.sections[1].rotation.y = bend;
    scene.updateMatrixWorld(true);
    for (const [end, sign] of [[1, tatra.front], [-1, tatra.rear]]) {
      const world = sign.getWorldPosition(new THREE.Vector3());
      const direction = new THREE.Vector3(-Math.sin(bend), 0, -end * Math.cos(bend));
      const ray = new THREE.Raycaster(world.clone().addScaledVector(direction, -4), direction);
      assert.equal(ray.intersectObject(tatra.body, true)[0].object, sign);
    }
  } finally {
    delete globalThis.document;
  }
});

test('the first Tatra snapshot renders the articulated tram and marker alongside its collider', t => {
  globalThis.document = canvasDocument;
  t.after(() => { delete globalThis.document; });
  const scene = new THREE.Scene();
  const transit = createTransit(scene, { place: vehiclePlacement(() => 0) },
    { querySelector: () => ({}) }, new Promise(() => {}));
  const row = ['kt4', 12, 35, .5, 8, 0, '7', 'Ustanička', 0, 1, TATRA_KT4, .2];
  transit.receive({ state: 'live', mode: 'live', vehicles: [row] }, 1);
  transit.update({ x: 12, z: 35 }, 1, 1 / 60);

  assert.equal(transit.colliderAt(12, 35, .1)?.body.bend, .2);
  assert.deepEqual(transit.markers, [{ x: 12, z: 35, yaw: .5, speed: 8, type: 0, line: '7' }]);
  const [body] = scene.children;
  assert.ok(body.visible);
  assert.deepEqual([body.position.x, body.position.z], [12, 35]);
  const [rear, front] = body.children[0].children;
  assert.deepEqual([rear.rotation.y, front.rotation.y], [-.2, .2]);
});
