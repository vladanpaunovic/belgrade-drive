import test from 'node:test';
import assert from 'node:assert/strict';
import { startCarHorn } from '../src/car-horns.js';
import { setupHornInput } from '../src/horn-input.js';

function audioContext() {
  const parameter = () => {
    const events = [];
    return {
      events,
      setValueAtTime: (...args) => events.push(['value', ...args]),
      exponentialRampToValueAtTime: (...args) => events.push(['ramp', ...args]),
      setTargetAtTime: (...args) => events.push(['target', ...args]),
      cancelScheduledValues: at => events.push(['cancel', at]),
    };
  };
  const node = () => ({
    connect: next => next,
    disconnect() { this.disconnected = true; },
  });
  const gains = [];
  const oscillators = [];
  return {
    currentTime: 2,
    gains, oscillators,
    createBiquadFilter: () => ({ ...node(), frequency: parameter() }),
    createPeriodicWave() {},
    createGain() {
      const gain = { ...node(), gain: parameter() };
      gains.push(gain);
      return gain;
    },
    createOscillator() {
      const oscillator = {
        ...node(), frequency: parameter(),
        starts: [], stops: [],
        setPeriodicWave() {},
        start(at) { this.starts.push(at); },
        stop(at) { this.stops.push(at); },
      };
      oscillators.push(oscillator);
      return oscillator;
    },
  };
}

test('the horn sustains a single note per voice until release, then cleans up both voices', () => {
  const context = audioContext();
  const release = startCarHorn(context, {}, 'stojadin');
  const [envelope] = context.gains;
  const [low, high] = context.oscillators;
  assert.deepEqual(envelope.gain.events, [['value', .0001, 2], ['ramp', .29, 2.018]]);
  assert.deepEqual(low.starts, [2]);
  assert.deepEqual(high.starts, [2]);
  context.currentTime = 9;
  assert.deepEqual(low.stops, []);
  assert.deepEqual(high.stops, []);

  release();
  release();
  assert.deepEqual(envelope.gain.events.slice(2), [['value', .29, 9], ['ramp', .0001, 9.05]]);
  assert.deepEqual(low.stops, [9.05]);
  assert.deepEqual(high.stops, [9.05]);
  high.onended();
  assert.equal(envelope.disconnected, undefined);
  low.onended();
  assert.equal(envelope.disconnected, true);
});

test('releasing a short horn tap takes over the rising gain and pitch immediately', () => {
  const context = audioContext();
  const release = startCarHorn(context, {}, 'yugo');
  const [voice] = context.oscillators;
  const [envelope] = context.gains;
  const at = context.currentTime += .008;
  release();
  const [cancel, attack, tail] = envelope.gain.events.slice(2);
  assert.deepEqual(cancel, ['cancel', at]);
  assert.equal(attack[0], 'ramp');
  assert(attack[1] > .0001 && attack[1] < .29);
  assert.equal(attack[2], at);
  assert.deepEqual(tail, ['ramp', .0001, at + .05]);
  assert.deepEqual(voice.frequency.events.at(-1), ['target', 334 * .978, at, .018]);
  assert.deepEqual(voice.stops, [at + .05]);
});

test('a moving horn changes distance gain without restarting the note', () => {
  const context = audioContext();
  const release = startCarHorn(context, {}, 'yugo', {level:.27, pan:0, cutoff:4500});
  const [envelope, distance] = context.gains;
  release.setPerspective({level:.08,pan:-.5,cutoff:1600});
  assert.deepEqual(distance.gain.events, [['target', .08 / .29, 2, .040]]);
  assert.equal(envelope.gain.events.length, 2);
  assert.deepEqual(context.oscillators[0].starts, [2]);
  release();
});

test('the horn combines held keyboard and pointer inputs and clears canceled presses', t => {
  const window = new EventTarget();
  globalThis.window = window;
  t.after(() => { delete globalThis.window; });
  const control = new EventTarget();
  control.setPointerCapture = () => {};
  const edges = [];
  const clear = setupHornInput([control], () => {
    edges.push('start');
    return () => edges.push('stop');
  });
  const emit = (target, type, fields) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), fields));
  const key = (type, code = 'KeyH', repeat = false) => emit(window, type, { code, repeat });
  const pointer = (type, pointerId = 1) => emit(control, type, { pointerId, button: 0 });

  key('keydown');
  key('keydown', 'KeyH', true);
  pointer('pointerdown');
  pointer('pointerdown', 2);
  key('keyup');
  pointer('lostpointercapture');
  assert.deepEqual(edges, ['start']);
  pointer('pointercancel', 2);
  pointer('lostpointercapture', 2);
  assert.deepEqual(edges, ['start', 'stop']);

  pointer('pointerdown');
  pointer('pointerup');
  emit(control, 'click', { detail: 1 });
  assert.deepEqual(edges.slice(2), ['start', 'stop']);

  key('keydown');
  clear();
  key('keydown', 'KeyH', true);
  key('keyup');
  assert.deepEqual(edges.slice(4), ['start', 'stop']);

  assert.equal(emit(control, 'keydown', { code: 'Space' }), false);
  key('keyup', 'Space');
  emit(control, 'keydown', { code: 'Enter' });
  emit(control, 'blur');
  assert.deepEqual(edges.slice(6), ['start', 'stop', 'start', 'stop']);
});
