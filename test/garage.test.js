import assert from 'node:assert/strict';
import test from 'node:test';
import { Raycaster, Vector3 } from 'three';
import { buildClassicCar } from '../src/classic-cars.js';
import { buildGarageCar } from '../src/garage-car.js';
import { makeDriveState, motionStep, packDrive, simulateDrive } from '../src/multiplayer-motion.js';
import { engineBands, engineBandWeights, engineWave } from '../src/vehicle-engine.js';
import { garage, vehicleSpecs } from '../src/vehicles.js';

test('a guest can render a nearby Yugo while its detailed model is still loading', () => {
  const entry = buildGarageCar({}, 'yugo');
  assert.equal(entry.car.userData.vehicle, 'yugo');
  assert.equal(entry.car.name, vehicleSpecs('yugo').name);
  entry.setBraking(true);
  entry.dispose();
});

function drive(model, speed, throttle, steering) {
  const profile = vehicleSpecs(model).drive;
  const state = makeDriveState();
  state.speed = speed;
  state.gear = profile.gears.findIndex(limit => limit > speed);
  const body = { x: 0, z: 0, heading: 0 };
  for (let i = 0; i < 15; i++) simulateDrive(body, state, [i, throttle, steering, 0], () => undefined, profile);
  return { ...state, ...body };
}

test('the garage cars corner, pull and settle differently in the shared simulation', () => {
  const turning = garage.map(model => drive(model, 2, 0, 1).heading);
  const [yugo, fica, stojadin, florida] = turning;
  assert.ok(fica > yugo && yugo > stojadin && stojadin > florida);
  assert.ok(Math.abs(drive('fica', 13, 0, 1).slip) > Math.abs(drive('fica', 13, 1, 1).slip));
  assert.ok(drive('stojadin', 13, 0, 1).heading > drive('stojadin', 13, 1, 1).heading);
  assert.ok(drive('florida', 13, 1, 1).roll < drive('stojadin', 13, 1, 1).roll);
  assert.ok(drive('florida', 20, 1, 0).speed > drive('yugo', 20, 1, 0).speed);
  assert.deepEqual(garage.map(model => vehicleSpecs(model).drive.gears.length), [4, 4, 4, 5]);
});

test('the stock garage cars reach their flat-road acceleration and top speed targets', () => {
  const targets = [
    ['yugo', 17, 145, .5],
    ['fica', 54, 110, 3],
    ['stojadin', 19, 135, 1],
    ['florida', 14.5, 160, .5],
  ];
  for (const [model, seconds, topSpeed, tolerance] of targets) {
    const profile = vehicleSpecs(model).drive;
    const state = makeDriveState();
    const body = { x: 0, z: 0, heading: 0 };
    let sprintTime;
    for (let tick = 1; tick <= 180 / motionStep; tick++) {
      simulateDrive(body, state, [tick, 1, 0, 0], () => undefined, profile);
      if (state.speed * 3.6 >= 100) sprintTime ??= tick * motionStep;
    }
    assert.ok(Math.abs(sprintTime - seconds) <= tolerance, `${model} 0–100 km/h in ${sprintTime}s`);
    assert.ok(Math.abs(state.speed * 3.6 - topSpeed) <= 2, `${model} top speed ${state.speed * 3.6} km/h`);
    assert.equal(state.gear, profile.gears.length - 1);
  }
});

test('the stock reverse ratios give each car its own RPM at its in-game reverse limit', () => {
  const expectedRpm = { yugo: 2870, fica: 3890, stojadin: 2500, florida: 2650 };
  for (const model of garage) {
    const profile = vehicleSpecs(model).drive;
    const state = makeDriveState();
    const body = { x: 0, z: 0, heading: 0 };
    for (let tick = 1; tick <= 8 / motionStep; tick++) {
      simulateDrive(body, state, [tick, -1, 0, 0], () => undefined, profile);
    }
    assert.ok(Math.abs(state.speed + profile.reverseSpeed) < .1);
    assert.ok(Math.abs(state.revs - expectedRpm[model]) < 120, `${model} backing up at ${state.revs} RPM`);
  }
});

test('the procedural classics have solid bodies and individually framed windows', () => {
  for (const model of ['fica', 'stojadin', 'florida']) {
    const { car, wheels } = buildClassicCar(model);
    const shell = car.children[0];
    const body = shell.geometry;
    body.computeBoundingBox();
    assert.ok(body.boundingBox.max.y > vehicleSpecs(model).height * .51);
    assert.ok(body.boundingBox.min.y > .10);
    const cabin = new Raycaster(new Vector3(0, 1.05, 0), new Vector3(0, -1, 0), 0, .64);
    assert.equal(cabin.intersectObject(shell).length, 0, `${model} has a clear cabin below the window line`);
    assert.equal(wheels.length, 4);
    const windows = car.children.filter(child => child.isMesh && child.material.transparent);
    assert.equal(windows.length, model === 'florida' ? 8 : 6);
    assert.ok(windows.every(window => !window.castShadow && !window.material.depthWrite));
  }
});

test('the Florida fascia leaves both brake lenses and registration plates visible', () => {
  const { car, setBraking } = buildClassicCar('florida');
  car.updateMatrixWorld(true);
  const face = (x, y, end) => new Raycaster(new Vector3(x, y, end * 4), new Vector3(0, 0, -end))
    .intersectObject(car).find(hit => hit.object.isMesh);

  for (const x of [-.48, .48]) {
    const lens = face(x, .53, -1).object;
    assert.equal(lens.name, 'brake lamp');
    setBraking(false);
    const idle = lens.material.emissiveIntensity;
    setBraking(true);
    assert.ok(lens.material.emissiveIntensity > idle);
  }
  for (const [y, z] of car.userData.plateMounts) {
    const end = Math.sign(z);
    for (const x of [-.25, 0, .25]) for (const offset of [-.05, 0, .05]) {
      const gap = (z - face(x, y + offset, end).point.z) * end;
      assert.ok(gap > 0 && gap < .022, 'the plate sits in front of and close to its backing');
    }
  }
});

test('every car pulls less uphill and shifts from engine load to overrun without a brake rev', () => {
  for (const model of garage) {
    const profile = vehicleSpecs(model).drive;
    function run(grade) {
      const state = makeDriveState();
      const body = {x:0,z:0,heading:0};
      const step = throttle => simulateDrive(body, state, [0,throttle,0,0], () => undefined, profile, grade);
      let shifted = false;
      for (let tick = 0; tick < 9 / motionStep; tick++) {
        const previous = state.gear;
        step(1);
        if (state.gear > previous) {
          step(1);
          assert.ok(state.engineLoad < .3);
          shifted = true;
        }
      }
      assert.ok(shifted);
      const speed = state.speed;
      step(0);
      assert.ok(state.engineLoad < 0);
      step(-1);
      assert.equal(state.brakeLights, 1);
      const restored = makeDriveState(packDrive(state));
      assert.ok(restored.engineLoad <= 0);
      assert.equal(restored.brakeLights, 1);
      const legacy = makeDriveState(packDrive(state).slice(0, 13));
      assert.equal(legacy.engineLoad, 0);
      return speed;
    }
    assert.ok(run(0) - run(.10) > 1);
  }
});

test('the Fića can hold first gear on a steep climb and engine-brakes past redline downhill', () => {
  const profile = vehicleSpecs('fica').drive;
  const openRoad = () => undefined;
  const hillRun = grade => {
    const state = makeDriveState();
    const body = { x: 0, z: 0, heading: 0 };
    let highestGear = 0;
    for (let tick = 1; tick <= 180 / motionStep; tick++) {
      simulateDrive(body, state, [tick, 1, 0, 0], openRoad, profile, grade);
      highestGear = Math.max(highestGear, state.gear);
    }
    return { speed: state.speed * 3.6, highestGear };
  };
  const uphill = hillRun(.16);
  assert.equal(uphill.highestGear, 0);
  assert.ok(uphill.speed > 20 && uphill.speed < 30);
  const downhill = hillRun(-.1);
  assert.equal(downhill.highestGear, 3);
  assert.ok(downhill.speed > 110 && downhill.speed < 140);
});

test('all engine load bands crossfade and each loop is normalized and continuous', () => {
  const sounds = new Set();
  for (const rpm of [900, 1200, 1950, 2700, 3600, 4500, 6800]) {
    const weights = engineBandWeights(rpm);
    assert.equal(weights.reduce((sum, weight) => sum + weight, 0), 1);
    assert.ok(weights.every(weight => weight >= 0 && weight <= 1));
  }
  for (const model of garage) for (const rpm of engineBands) {
    for (const loaded of [false, true]) {
      const wave = engineWave(model, loaded, 16000, rpm);
      const rms = Math.sqrt(wave.reduce((energy, sample) => energy + sample ** 2, 0) / wave.length);
      assert.ok(Math.abs(rms - .125) < .001);
      assert.ok(Math.abs(wave[0] - wave.at(-1)) < .115);
      sounds.add(wave[201]);
    }
  }
  assert.equal(sounds.size, 24);
});
