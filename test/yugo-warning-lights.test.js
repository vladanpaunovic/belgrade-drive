import assert from 'node:assert/strict';
import test from 'node:test';
import { createYugoWarningLights } from '../src/yugo-warning-lights.js';

function dashboard(random) {
  const lamps = createYugoWarningLights(random);
  const faults = [];
  const state = { driving: true, paused: false, revs: 900, handbrake: false };
  const tick = seconds => lamps.update(seconds, state, lamp => faults.push(lamp));
  function advance(seconds) {
    let display;
    for (let i = 0; i < Math.round(seconds * 20); i++) display = tick(.05);
    return display;
  }
  return { state, faults, lamps, advance, tick };
}

test('servicing the Yugo delays a warning light fault', () => {
  const stock = dashboard(() => 0);
  const serviced = dashboard(() => 0);
  serviced.state.serviced = true;
  stock.advance(18);
  serviced.advance(35);
  assert.deepEqual(stock.faults, ['charge']);
  assert.deepEqual(serviced.faults, []);
  serviced.advance(11);
  assert.deepEqual(serviced.faults, ['charge']);
});

test('the charging lamp flickers at idle and goes out with a rev', () => {
  const { state, faults, lamps, advance, tick } = dashboard(() => 0);
  assert.equal(tick(0).lamp, 'ignition');
  assert.equal(advance(16), undefined);
  assert.deepEqual(faults, []);
  assert.equal(advance(1).lamp, 'charge');
  assert.equal(advance(.6).strength, 1);
  state.revs = 2300;
  assert.equal(tick(.05), undefined);
  assert.deepEqual(faults, ['charge']);
  assert.equal(advance(27), undefined);
  assert.equal(advance(2).lamp, 'oil');
  lamps.reset();
  assert.equal(tick(0).lamp, 'ignition');
});

test('paused and on-foot time cannot trigger lamps or leave a stale fault on re-entry', () => {
  const { state, faults, advance, tick } = dashboard(() => .99);
  advance(27);
  state.paused = true;
  advance(60);
  assert.deepEqual(faults, []);
  state.paused = false;
  assert.equal(advance(3).lamp, 'brake');
  state.paused = true;
  const frame = tick(0);
  assert.deepEqual(advance(60), frame);
  state.driving = false;
  assert.equal(advance(70), undefined);
  state.paused = false;
  state.driving = true;
  assert.equal(tick(.05), undefined);
  assert.deepEqual(faults, ['brake']);
});

test('a random brake warning waits for the handbrake to be released', () => {
  const { state, faults, advance } = dashboard(() => .99);
  state.revs = 2500;
  advance(29);
  assert.deepEqual(faults, ['brake']);
  state.handbrake = true;
  advance(60);
  assert.deepEqual(faults, ['brake', 'oil']);
  advance(60);
  assert.deepEqual(faults, ['brake', 'oil']);
  state.handbrake = false;
  assert.equal(advance(.1).lamp, 'brake');
});
