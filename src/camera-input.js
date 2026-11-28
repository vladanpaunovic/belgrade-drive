export function bindCameraInput(canvas, look, { active, canZoom, startOrbit }) {
  const touches = new Map();
  const hasGestureEvents = typeof window.GestureEvent === 'function';
  let controlHeld = false;
  let touchDistance;
  let gestureScale;

  function distanceBetweenTouches() {
    const [a, b] = touches.values();
    return Math.max(12, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
  }

  function release(id) {
    look.endDrag(id, performance.now());
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  function cancel() {
    const id = look.pointerId;
    if (id !== undefined && !touches.has(id)) release(id);
    if (touchDistance !== undefined || gestureScale !== undefined) look.hold(performance.now());
    touchDistance = gestureScale = undefined;
    for (const id of touches.keys()) release(id);
    touches.clear();
  }

  canvas.addEventListener('pointerdown', event => {
    const { pointerId, pointerType, clientX, clientY } = event;
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || !active()) return;
    if (pointerType === 'touch' && touches.size === 1 && canZoom()) {
      touches.set(pointerId, event);
      canvas.setPointerCapture(pointerId);
      look.endDrag(look.pointerId, performance.now());
      touchDistance = distanceBetweenTouches();
    } else if (event.isPrimary && !touches.size && look.beginDrag(pointerId, clientX, clientY)) {
      startOrbit();
      if (pointerType === 'touch') touches.set(pointerId, event);
      canvas.setPointerCapture(pointerId);
    }
  });
  canvas.addEventListener('pointermove', event => {
    const { pointerId, clientX, clientY } = event;
    if (!active()) return cancel();
    const trackedTouch = touches.has(pointerId);
    if (trackedTouch) touches.set(pointerId, event);
    if (touchDistance !== undefined && trackedTouch) {
      const distance = distanceBetweenTouches();
      look.zoomBy(Math.log(distance / touchDistance));
      touchDistance = distance;
      look.hold(performance.now());
    } else if (look.pointerId === pointerId) {
      if (event.buttons & 1) look.moveDrag(pointerId, clientX, clientY);
      else endPointer(event);
    }
  });
  function endPointer({ pointerId }) {
    if (touches.delete(pointerId) && touchDistance !== undefined) {
      touchDistance = undefined;
      look.hold(performance.now());
      const [finger] = touches.values();
      look.beginDrag(finger.pointerId, finger.clientX, finger.clientY);
    }
    release(pointerId);
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, endPointer);
  }

  // A Chromium pinch has ctrlKey but does not press a keyboard key.
  function trackControl(event) { controlHeld = event.ctrlKey; }
  window.addEventListener('keydown', trackControl, true);
  window.addEventListener('keyup', trackControl, true);
  window.addEventListener('pointermove', trackControl, true);
  window.addEventListener('blur', () => {
    controlHeld = false;
    cancel();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel();
  });

  canvas.addEventListener('wheel', event => {
    if (!active() || event.metaKey || event.altKey || event.shiftKey || event.buttons || touches.size) return;
    const mode = event.deltaMode;
    const { deltaX, deltaY } = event;
    if ((!deltaX && !deltaY) || !Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return;
    const now = performance.now();
    if (event.ctrlKey) {
      if (controlHeld || hasGestureEvents || !canZoom() || mode !== 0 || deltaX || !event.cancelable) return;
      event.preventDefault();
      look.zoomBy(-deltaY / 100);
      look.hold(now);
      return;
    }
    event.preventDefault();
    startOrbit();
    const dx = deltaX * (mode === 1 ? 16 : mode === 2 ? canvas.clientWidth : 1);
    const dy = deltaY * (mode === 1 ? 16 : mode === 2 ? canvas.clientHeight : 1);
    look.swipe(dx, dy, now);
  }, { passive: false });

  canvas.addEventListener('gesturestart', event => {
    if (!canZoom() || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !event.cancelable) return;
    event.preventDefault();
    gestureScale = 1;
    look.hold(performance.now());
  }, { passive: false });
  canvas.addEventListener('gesturechange', event => {
    if (gestureScale === undefined || !canZoom()) return;
    event.preventDefault();
    if (touches.size || !Number.isFinite(event.scale) || event.scale <= 0) return;
    look.zoomBy(Math.log(event.scale / gestureScale));
    gestureScale = event.scale;
    look.hold(performance.now());
  }, { passive: false });
  canvas.addEventListener('gestureend', event => {
    if (gestureScale === undefined) return;
    event.preventDefault();
    gestureScale = undefined;
    look.hold(performance.now());
  }, { passive: false });

  return { cancel, get pinching() { return touchDistance !== undefined || gestureScale !== undefined; } };
}
