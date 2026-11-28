import assert from 'node:assert/strict';
import test from 'node:test';
import { bindCameraInput } from '../src/camera-input.js';
import { createCameraLook } from '../src/camera-look.js';

function pointer(target, type, pointerId, properties = {}) {
  target.dispatchEvent(Object.assign(new Event(type), {
    pointerId, pointerType: 'touch', isPrimary: false, button: 0, buttons: 1,
    clientX: 0, clientY: 0, ...properties,
  }));
}

function surface() {
  const captured = new Set();
  return Object.assign(new EventTarget(), {
    setPointerCapture(id) { captured.add(id); },
    hasPointerCapture(id) { return captured.has(id); },
    releasePointerCapture(id) {
      captured.delete(id);
      pointer(this, 'lostpointercapture', id);
    },
  });
}

function setup(t) {
  const window = globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  const canvas = surface();
  const look = createCameraLook(0);
  const sensitivity = Object.assign(new EventTarget(), { options: [], value: '100' });
  const input = bindCameraInput(canvas, look, {
    active: () => true,
    canZoom: () => true,
    startOrbit() {},
    shiftMoving: () => false,
    sensitivity,
  });
  return { window, canvas, look, input };
}

for (const lifted of [2, 3]) {
  test(`a held HUD touch allows canvas orbit, pinch and handoff when contact ${lifted} lifts`, t => {
    const { canvas, look, input } = setup(t);
    const hud = surface();
    hud.addEventListener('pointerdown', event => hud.setPointerCapture(event.pointerId));
    pointer(hud, 'pointerdown', 1, { isPrimary: true });

    pointer(canvas, 'pointerdown', 2);
    assert.equal(look.pointerId, 2);
    assert.equal(canvas.hasPointerCapture(2), true);
    pointer(canvas, 'pointermove', 2, { clientX: 20, clientY: 10 });
    const { yaw, pitch } = look;
    assert.ok(yaw < 0 && pitch > 0);

    pointer(canvas, 'pointerdown', 3, { clientX: 60, clientY: 10 });
    assert.equal(look.pointerId, undefined);
    assert.equal(input.pinching, true);
    assert.equal(canvas.hasPointerCapture(3), true);
    pointer(canvas, 'pointermove', 3, { clientX: 73, clientY: 10 });
    assert.ok(look.zoom > 1);
    assert.equal(look.yaw, yaw);
    assert.equal(look.pitch, pitch);

    pointer(canvas, 'pointerup', lifted);
    const remaining = lifted === 2 ? 3 : 2;
    const x = remaining === 3 ? 73 : 20;
    assert.equal(input.pinching, false);
    assert.equal(look.pointerId, remaining);
    assert.equal(canvas.hasPointerCapture(lifted), false);
    assert.equal(canvas.hasPointerCapture(remaining), true);
    pointer(canvas, 'pointermove', remaining, { clientX: x, clientY: 10 });
    assert.equal(look.yaw, yaw);
    assert.equal(look.pitch, pitch);
    pointer(canvas, 'pointermove', remaining, { clientX: x + 4, clientY: 10 });
    assert.equal(look.yaw, yaw - .006);

    pointer(canvas, 'pointerup', remaining);
    assert.equal(look.pointerId, undefined);
    assert.equal(canvas.hasPointerCapture(remaining), false);
    assert.equal(hud.hasPointerCapture(1), true);
  });
}

test('a primary mouse drag stays exclusive and a lost capture ends it', t => {
  const { canvas, look, input } = setup(t);
  pointer(canvas, 'pointerdown', 1, { pointerType: 'mouse' });
  assert.equal(look.pointerId, undefined);
  pointer(canvas, 'pointerdown', 1, { pointerType: 'mouse', isPrimary: true });
  pointer(canvas, 'pointerdown', 2);
  assert.equal(look.pointerId, 1);
  assert.equal(input.pinching, false);
  assert.equal(canvas.hasPointerCapture(2), false);
  pointer(canvas, 'pointermove', 1, { pointerType: 'mouse', clientX: 4 });
  assert.equal(look.yaw, -.006);
  canvas.releasePointerCapture(1);
  pointer(canvas, 'pointermove', 1, { pointerType: 'mouse', clientX: 30 });
  assert.equal(look.pointerId, undefined);
  assert.equal(look.yaw, -.006);
});

for (const stop of ['pointercancel', 'blur']) {
  test(`${stop} clears both canvas touches without handing off to either contact`, t => {
    const { window, canvas, look, input } = setup(t);
    pointer(canvas, 'pointerdown', 2);
    pointer(canvas, 'pointerdown', 3, { clientX: 40 });
    assert.equal(input.pinching, true);
    if (stop === 'blur') window.dispatchEvent(new Event('blur'));
    else pointer(canvas, stop, 2);
    assert.equal(input.pinching, false);
    assert.equal(look.pointerId, undefined);
    for (const id of [2, 3]) {
      assert.equal(canvas.hasPointerCapture(id), false);
      pointer(canvas, 'pointermove', id, { clientX: 60 });
    }
    assert.equal(look.yaw, 0);
  });
}
