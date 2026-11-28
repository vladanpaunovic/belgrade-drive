function modified(event) {
  return event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
}

export function bindCameraInput(canvas, look, { active, canZoom, startOrbit }) {
  const touches = new Map();
  const hasGestureEvents = typeof window.GestureEvent === 'function';
  let keyboardModified = false;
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

  function endGesture() {
    if (gestureScale === undefined) return;
    gestureScale = undefined;
    look.hold(performance.now());
  }

  function cancel() {
    endGesture();
    if (touchDistance !== undefined) look.hold(performance.now());
    touchDistance = undefined;
    const id = look.pointerId;
    if (id !== undefined && !touches.has(id)) release(id);
    for (const id of touches.keys()) {
      touches.delete(id);
      release(id);
    }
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
      endGesture();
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
  canvas.addEventListener('pointerup', endPointer);
  for (const name of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, ({ pointerId }) => {
      if (look.pointerId === pointerId || touches.has(pointerId)) cancel();
    });
  }

  // Chromium adds Ctrl to pinch wheels, while macOS WebKit can omit modifiers on gestures.
  function trackModifiers(event) {
    keyboardModified = modified(event);
    if (keyboardModified) endGesture();
  }
  window.addEventListener('keydown', trackModifiers, true);
  window.addEventListener('keyup', trackModifiers, true);
  window.addEventListener('pointermove', trackModifiers, true);
  function loseFocus() {
    keyboardModified = false;
    cancel();
  }
  window.addEventListener('blur', loseFocus);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) loseFocus();
  });

  canvas.addEventListener('wheel', event => {
    if (!active() || keyboardModified || event.metaKey || event.altKey || event.shiftKey || event.buttons ||
        look.pointerId !== undefined || touches.size || gestureScale !== undefined) return;
    const mode = event.deltaMode;
    const { deltaX, deltaY } = event;
    if ((!deltaX && !deltaY) || !Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return;
    const now = performance.now();
    if (event.ctrlKey) {
      if (hasGestureEvents || !canZoom() || mode !== 0 || deltaX || !event.cancelable) return;
      event.preventDefault();
      look.zoomBy(-deltaY / 100);
      look.hold(now);
      return;
    }
    if (event.cancelable) event.preventDefault();
    startOrbit();
    const dx = deltaX * (mode === 1 ? 16 : mode === 2 ? canvas.clientWidth : 1);
    const dy = deltaY * (mode === 1 ? 16 : mode === 2 ? canvas.clientHeight : 1);
    const scale = mode === 0 ? 1 : Math.min(1, 96 / Math.hypot(dx, dy));
    look.swipe(dx * scale, dy * scale, now);
  }, { passive: false });

  document.addEventListener('gesturestart', event => {
    endGesture();
    if (event.target !== canvas || !canZoom() || keyboardModified || modified(event) ||
        !event.cancelable || touches.size || look.pointerId !== undefined) return;
    event.preventDefault();
    gestureScale = 1;
    look.hold(performance.now());
  }, { passive: false });
  document.addEventListener('gesturechange', event => {
    if (gestureScale === undefined) return;
    if (event.target !== canvas || !canZoom() || keyboardModified || modified(event) || !event.cancelable) {
      endGesture();
      return;
    }
    event.preventDefault();
    if (!Number.isFinite(event.scale) || event.scale <= 0) return;
    look.zoomBy(Math.log(event.scale) - Math.log(gestureScale));
    gestureScale = event.scale;
    look.hold(performance.now());
  }, { passive: false });
  document.addEventListener('gestureend', event => {
    if (gestureScale === undefined) return;
    if (event.target === canvas && canZoom() && !keyboardModified && !modified(event)) event.preventDefault();
    endGesture();
  }, { passive: false });

  return { cancel, get pinching() { return touchDistance !== undefined || gestureScale !== undefined; } };
}
