import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { latitude, longitude } from '../src/city-time.js';
import { angleDelta } from '../src/driving.js';
import { makeDriveState, packDrive } from '../src/multiplayer-motion.js';
import { initialHeading, spawn } from '../src/route.js';

const url = process.env.GAME_URL ?? 'http://127.0.0.1:5173';
const width = 900, height = 620;
const center = { x: 450, y: 270 };
const world = '#world canvas';
const now = Date.now();

async function check(engine) {
  const isChromium = engine === chromium;
  const browser = await engine.launch(isChromium && process.platform === 'darwin' ? { args: ['--use-angle=metal'] } : {});
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    const cdp = isChromium && await page.context().newCDPSession(page);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem('belgrade-drive.player-profile', JSON.stringify({ name: 'Replay', character: 'miki', carModel: 'yugo' }));
      window.cameraEvents = [];
      for (const name of ['wheel', 'gesturechange', 'lostpointercapture', 'keydown']) {
        window.addEventListener(name, event => {
          window.cameraEvents.push({
            name, target: event.target.tagName, id: event.target.id, ctrl: event.ctrlKey,
            key: event.key, prevented: event.defaultPrevented, trusted: event.isTrusted, pointerId: event.pointerId,
          });
        });
      }
    });
    await page.route(/\/src\/main\.js(?:\?.*)?$/, async route => {
      const response = await route.fetch();
      const source = await response.text();
      const render = 'cityRenderer.render(scene, camera);';
      assert.ok(source.includes(render));
      // Sample the exact camera passed to the renderer without adding an app debug API.
      await route.fulfill({ response, body: source.replace(render, `${render}
        window.cameraFrame = { yaw: look.yaw, pitch: look.pitch, fov: camera.fov, zoom: camera.zoom,
          projection: camera.projectionMatrix.elements[5], heading: player.rotation.y, sky: !!skyTrack,
          driving: state.driving, mode: view.mode, pointer: look.pointerId };
      `) });
    });
    await page.route('**/api/flights', route => route.fulfill({ json: {
      observedAt: now, aircraft: [{ id: '1', callsign: 'REPLAY', lat: latitude, lon: longitude,
        heading: 0, knots: 0, age: 0, feet: 5000, climb: 0 }],
    } }));
    await page.route('**/api/{transit,city-events,politics,weather-bulletin}*', route => route.fulfill({ status: 503 }));
    await page.route('**/api.open-meteo.com/**', route => route.fulfill({ status: 503 }));

    const [x, z] = spawn;
    const body = { x, z, h: initialHeading, car: 0, owned: 2, role: 'foot', model: 'yugo', garageModel: 'yugo',
      ack: 0, speed: 0, vx: 0, vz: 0 };
    const drive = packDrive({ ...makeDriveState(), speed: 12 });
    let steeringCommands = 0;
    await page.routeWebSocket(/\/(?:city-ws|api\/ws)$/, socket => {
      const send = message => socket.send(JSON.stringify({ ...message, own: body }));
      socket.onMessage(raw => {
        const message = JSON.parse(raw);
        if (message.t === 'hello') send({ t: 'welcome', id: 1, resume: 'camera-replay', names: [[1, 'Replay', 0, true, 'miki']] });
        if (message.t === 'seat') {
          Object.assign(body, { role: 'driver', car: 2, drive, speed: 12 });
          send({ t: 'position' });
        }
        if (message.t === 'input') {
          body.ack = message.input[0];
          if (body.role !== 'driver') return;
          const steer = message.input[2];
          if (steer) steeringCommands++;
          body.h += steer * .018;
          if (body.ack % 3 === 0) send({ t: 'state', tick: body.ack, players: [], cars: [] });
        }
      });
    });

    const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve(window.cameraFrame))));
    const event = () => page.evaluate(() => window.cameraEvents.at(-1));
    const wait = (condition, argument) => page.waitForFunction(condition, argument, { timeout: 12000 });
    const close = (actual, expected, tolerance = .001) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`);
    const dispatchWheel = init => page.locator(world).evaluate((canvas, init) =>
      !canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init })), init);
    const pinch = isChromium
      ? (point, scaleFactor) => cdp.send('Input.synthesizePinchGesture', { ...point, scaleFactor, gestureSourceType: 'mouse' })
      : (point, scale) => page.evaluate(({ point, scale }) => {
        const target = document.elementFromPoint(point.x, point.y);
        return ['gesturestart', 'gesturechange', 'gestureend'].map(type => !target.dispatchEvent(
          Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale })));
      }, { point, scale });

    await page.goto(url);
    await page.waitForSelector('#game:not(.city-pending):not([inert])', { timeout: 90000 });
    await wait(() => window.cameraFrame && document.getElementById('loading').hidden).catch(error => {
      throw new Error(`Game never produced an interactive frame. ${errors.join('\n')}`, { cause: error });
    });
    assert(await page.locator(world).evaluate((canvas, { x, y }) => document.elementFromPoint(x, y) === canvas, center));
    await page.mouse.move(center.x, center.y);
    const initial = await frame();
    await page.mouse.wheel(40, 65);
    await wait(before => window.cameraFrame.yaw < before.yaw && window.cameraFrame.pitch > before.pitch, initial);
    assert.deepEqual(await event(), { name: 'wheel', target: 'CANVAS', id: '', ctrl: false, key: undefined,
      prevented: true, trusted: true, pointerId: undefined });
    const swiped = await frame();
    close(swiped.yaw - initial.yaw, -40 * .0036);
    close(swiped.projection, initial.projection);
    for (const [deltaMode, deltaX] of [[0, 32], [1, 2], [2, 32 / width]]) {
      const before = await frame();
      assert(await dispatchWheel({ deltaMode, deltaX }));
      close((await frame()).yaw - before.yaw, -32 * .0036);
    }

    for (const modifier of ['Control', 'Meta', 'Alt', 'Shift']) {
      await page.keyboard.down(modifier);
      const before = await frame();
      await page.mouse.wheel(0, 40);
      await wait(() => window.cameraEvents.at(-1)?.name === 'wheel');
      assert.equal((await event()).prevented, false, modifier);
      close((await frame()).yaw, before.yaw);
      close((await frame()).zoom, before.zoom);
      await page.keyboard.up(modifier);
    }
    await page.keyboard.press('Meta+Equal');
    assert.equal((await event()).prevented, false);

    const beforePinch = await frame();
    const scaleBefore = await page.evaluate(() => visualViewport.scale);
    const handled = await pinch(center, 1.8);
    if (!isChromium) assert.deepEqual(handled, [true, true, true]);
    await wait(() => window.cameraFrame.zoom > 1.44);
    const zoomed = await frame();
    close(zoomed.yaw, beforePinch.yaw);
    close(zoomed.pitch, beforePinch.pitch);
    close(zoomed.fov, beforePinch.fov);
    close(await page.evaluate(() => visualViewport.scale), scaleBefore);
    assert(zoomed.projection > beforePinch.projection * 1.44);
    await pinch(center, .35);
    await wait(() => window.cameraFrame.zoom < .81);

    if (isChromium) {
      const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type,
        touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });
      const before = await frame();
      await touch('touchStart', [1, 380, 270]);
      await touch('touchMove', [1, 400, 270]);
      await wait(yaw => window.cameraFrame.yaw < yaw - .06, before.yaw);
      const dragged = await frame();
      await touch('touchStart', [1, 400, 270], [2, 520, 270]);
      await touch('touchMove', [1, 360, 270], [2, 560, 270]);
      await wait(() => Math.abs(window.cameraFrame.zoom - 4 / 3) < .01);
      close((await frame()).yaw, dragged.yaw);
      await touch('touchCancel');
      await wait(() => window.cameraFrame.pointer === undefined);
      close(await page.evaluate(() => visualViewport.scale), scaleBefore);
    }

    await page.keyboard.press('KeyF');
    await wait(() => window.cameraFrame.sky);
    const sky = await frame();
    close(sky.fov, 29);
    close(sky.zoom, 1);
    await page.keyboard.press('KeyF');
    await wait(() => !window.cameraFrame.sky);
    await page.keyboard.press('KeyC');
    await wait(() => window.cameraFrame.mode === 1);
    assert(await dispatchWheel({ deltaX: 18 }));
    await page.keyboard.press('KeyC');
    await wait(() => window.cameraFrame.mode === 2);
    assert.equal(await dispatchWheel({ deltaX: 18 }), false);
    await page.keyboard.press('KeyC');
    await wait(() => window.cameraFrame.mode === 3);
    assert.equal(await dispatchWheel({ deltaX: 18 }), false);

    await page.keyboard.press('KeyE');
    await wait(() => window.cameraFrame.driving);
    for (const finish of ['release', 'cancel']) {
      await page.mouse.move(center.x, center.y);
      await page.mouse.down();
      const before = await frame();
      await page.mouse.move(center.x + 4, center.y);
      close((await frame()).yaw - before.yaw, -.006);
      await page.mouse.move(width - 1, center.y + 70);
      await page.keyboard.down('KeyA');
      const edge = await frame();
      await page.waitForTimeout(1550);
      const held = await frame();
      close(held.yaw, edge.yaw);
      close(held.pitch, edge.pitch);
      assert(Math.abs(angleDelta(held.heading, edge.heading)) > .12);
      const captured = await page.locator(world).evaluate((canvas, id) => canvas.hasPointerCapture(id), held.pointer);
      assert(captured);
      if (finish === 'cancel') {
        await page.locator(world).evaluate((canvas, pointerId) =>
          canvas.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId })), held.pointer);
        await page.mouse.move(width - 14, center.y);
      }
      await page.mouse.up();
      await wait(() => window.cameraFrame.pointer === undefined);
      close((await frame()).yaw, held.yaw);
      await page.waitForTimeout(900);
      close((await frame()).yaw, held.yaw);
      await page.keyboard.up('KeyA');
      await wait(yaw => Math.abs(window.cameraFrame.yaw - yaw) > .05, held.yaw);
    }
    assert(steeringCommands > 0);

    await page.mouse.move(center.x, center.y);
    const beforeMomentum = await frame();
    await page.mouse.wheel(-60, 0);
    await wait(yaw => window.cameraFrame.yaw > yaw + .1, beforeMomentum.yaw);
    await page.keyboard.down('KeyD');
    let momentum = await frame();
    for (const delta of [12, 5, 2]) {
      await page.waitForTimeout(440);
      close((await frame()).yaw, momentum.yaw);
      await page.mouse.wheel(-delta, 0);
      await wait(yaw => window.cameraFrame.yaw > yaw, momentum.yaw);
      momentum = await frame();
    }
    assert(Math.abs(angleDelta(momentum.heading, beforeMomentum.heading)) > .12);
    await page.keyboard.up('KeyD');
    await page.waitForTimeout(900);
    close((await frame()).yaw, momentum.yaw);
    await wait(yaw => Math.abs(window.cameraFrame.yaw - yaw) > .05, momentum.yaw);

    const phone = await page.locator('#open-phone').boundingBox();
    const outside = { x: phone.x + phone.width / 2, y: phone.y + phone.height / 2 };
    const outsideStart = await frame();
    const outsideHandled = await pinch(outside, 1.4);
    if (isChromium) await wait(scale => visualViewport.scale > scale + .1, scaleBefore);
    else assert.deepEqual(outsideHandled, [false, false, false]);
    close((await frame()).zoom, outsideStart.zoom, .003);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ engine: engine.name(), version: browser.version(), swipeYawRadians: swiped.yaw - initial.yaw,
      fovDegrees: swiped.fov, maxZoom: zoomed.zoom, steeringCommands, dragHoldMs: 1550, momentumIntervalsMs: 440,
      outsideBrowserScale: await page.evaluate(() => visualViewport.scale),
      pinchInput: isChromium ? 'browser-generated trackpad and touchscreen input' : 'DOM GestureEvent replay' }));
  } finally {
    await browser.close();
  }
}

const engines = { chromium, webkit };
for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(engines)) {
  assert.ok(engines[name], `Unknown engine ${name}`);
  await check(engines[name]);
}
