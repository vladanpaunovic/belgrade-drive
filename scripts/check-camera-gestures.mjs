import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { chromiumTestArgs, muteWebKitPlayback } from './browser-playback.mjs';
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
  const browser = await engine.launch(isChromium ? { args: chromiumTestArgs } : {});
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    if (!isChromium) await page.addInitScript(muteWebKitPlayback);
    const cdp = isChromium && await page.context().newCDPSession(page);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem('belgrade-drive.player-profile', JSON.stringify({ name: 'Replay', character: 'miki', carModel: 'yugo' }));
      window.cameraEvents = [];
      for (const name of ['wheel', 'gesturestart', 'gesturechange', 'gestureend', 'lostpointercapture', 'keydown']) {
        window.addEventListener(name, event => {
          window.cameraEvents.push({
            name, target: event.target.tagName, id: event.target.id, ctrl: event.ctrlKey,
            key: event.key, prevented: event.defaultPrevented, trusted: event.isTrusted, pointerId: event.pointerId,
            ...(name === 'wheel' && event.shiftKey ? {
              shift: true, mode: event.deltaMode, dx: event.deltaX, dy: event.deltaY,
            } : {}),
          });
        });
      }
    });
    await page.route(/\/src\/main\.js(?:\?.*)?$/, async route => {
      const response = await route.fetch();
      const source = await response.text();
      const render = 'cityRenderer.render(scene, camera);';
      const sweep = 'const lateral = view.shoulder / view.distance;';
      const obstacle = 'function cameraBlocked(x, z, station) {';
      assert.ok(source.includes(render) && source.includes(sweep) && source.includes(obstacle));
      // Sample the exact camera passed to the renderer without adding an app debug API.
      await route.fulfill({ response, body: `import { polygonCollider as replayCollider } from '/src/world-collision.js';
        ${source.replace(obstacle, `${obstacle}
          if (window.cameraWall?.distance(x, z) < .27) return true;`)
        .replace(sweep, `${sweep}
        const near = window.cameraWallNear;
        if (near === undefined) window.cameraWall = undefined;
        else {
          const point = (depth, side) => [
            follow.x + depth * Math.sin(look.yaw) + side * Math.cos(look.yaw),
            follow.z + depth * Math.cos(look.yaw) - side * Math.sin(look.yaw),
          ];
          window.cameraWall = replayCollider([
            point(near, -2), point(near, 2), point(near + .18, 2), point(near + .18, -2),
          ]);
        }
        `).replace(render, `${render}
        window.cameraFrame = { yaw: look.yaw, pitch: look.pitch, fov: camera.fov, lensZoom: camera.zoom,
          forward: Math.atan2(-camera.matrixWorld.elements[8], -camera.matrixWorld.elements[10]),
          walkYawOffset: view.walkYawOffset,
          zoom: look.zoom, arm: view.arm, distance: view.distance, pinching: cameraInput.pinching,
          horizontalDistance: Math.hypot(camera.position.x - follow.x, camera.position.z - follow.z),
          wallNear: window.cameraWallNear, wallClearance: window.cameraWall?.distance(camera.position.x, camera.position.z),
          rayClearance: window.cameraWall && Math.min(...Array.from({ length: 41 }, (_, i) =>
            window.cameraWall.distance(follow.x + (camera.position.x - follow.x) * i / 40,
              follow.z + (camera.position.z - follow.z) * i / 40))),
          projection: camera.projectionMatrix.elements[5], heading: player.rotation.y, sky: !!skyTrack,
          driving: state.driving, speed: state.speed, footSpeed, mode: view.mode, pointer: look.pointerId };
      `)}` });
    });
    await page.route('**/api/flights', route => route.fulfill({ json: {
      observedAt: now, aircraft: [{ id: '1', callsign: 'REPLAY', lat: latitude, lon: longitude,
        heading: 0, knots: 0, age: 0, feet: 5000, climb: 0 }],
    } }));
    await page.route('**/api/{transit,city-events,politics,weather-bulletin}*', route => route.fulfill({ status: 503 }));
    await page.route('**/api.open-meteo.com/**', route => route.fulfill({ status: 503 }));

    const [x, z] = spawn;
    const drive = packDrive({ ...makeDriveState(), speed: 12 });
    let steeringCommands = 0;
    let lastFootInput;
    let lastWalkDirection;
    await page.routeWebSocket(/\/(?:city-ws|api\/ws)$/, socket => {
      const body = { x, z, h: initialHeading, car: 0, owned: 2, role: 'foot', model: 'yugo', garageModel: 'yugo',
        ack: 0, speed: 0, vx: 0, vz: 0 };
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
          if (body.role !== 'driver') {
            lastFootInput = message.input.slice(1, 4);
            if (message.input[1] === 1) lastWalkDirection = Math.atan2(message.input[4], message.input[5]);
            return;
          }
          const steer = message.input[2];
          if (steer) steeringCommands++;
          body.h += steer * .018;
          if (body.ack % 3 === 0) send({ t: 'state', tick: body.ack, players: [], cars: [] });
        }
      });
    });

    const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve(window.cameraFrame))));
    const event = () => page.evaluate(() => window.cameraEvents.at(-1));
    const wait = (condition, argument) => page.waitForFunction(condition, argument, { timeout: 12000 }).catch(async error => {
      throw new Error(`${engine.name()} timed out waiting for ${condition}. ${JSON.stringify(await frame())}`, { cause: error });
    });
    const close = (actual, expected, tolerance = .001) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`);
    const waitForOrbit = yaw => wait(expected => Math.abs(window.cameraFrame.yaw - expected) < .001, yaw);
    const dispatchWheel = init => page.locator(world).evaluate((canvas, init) =>
      !canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init })), init);
    const mouseWheel = async (dx, dy) => {
      const count = await page.evaluate(() => window.cameraEvents.length);
      await page.mouse.wheel(dx, dy);
      await wait(count => window.cameraEvents.length > count && window.cameraEvents.at(-1).name === 'wheel', count);
      return event();
    };
    const gesture = (type, options = {}, point = center) => page.evaluate(({ type, options, point }) => {
      const target = document.elementFromPoint(point.x, point.y);
      const { cancelable = true, ...properties } = options;
      const event = Object.assign(new Event(type, { bubbles: true, cancelable }), { scale: 1, ...properties });
      return !target.dispatchEvent(event);
    }, { type, options, point });
    const pinch = isChromium
      ? (point, scaleFactor) => cdp.send('Input.synthesizePinchGesture', { ...point, scaleFactor, gestureSourceType: 'mouse' })
      : async (point, scale) => [
        await gesture('gesturestart', {}, point),
        await gesture('gesturechange', { scale }, point),
        await gesture('gestureend', {}, point),
      ];
    const settled = () => wait(() => Math.abs(window.cameraFrame.arm - window.cameraFrame.distance) < .02);
    const sameLens = (a, b) => {
      close(a.fov, b.fov);
      close(a.lensZoom, b.lensZoom);
      close(a.projection, b.projection);
    };
    const wall = async () => {
      const open = await frame();
      async function obstruct(near) {
        await page.evaluate(value => { window.cameraWallNear = value; }, near);
        await wait(value => window.cameraFrame.wallNear === value, near);
        const pose = await frame();
        assert(pose.wallClearance >= .27 && pose.rayClearance > 0, JSON.stringify(pose));
        sameLens(pose, open);
        return pose;
      }
      const blocked = await obstruct(.78);
      const closest = await obstruct(.55);
      let forwardError;
      if (!open.driving) {
        await wait(() => Math.abs(window.cameraFrame.walkYawOffset) > .9);
        await page.waitForTimeout(350);
        lastWalkDirection = undefined;
        await page.keyboard.down('KeyW');
        try {
          await wait(() => window.cameraFrame.footSpeed > .25);
          forwardError = Math.abs(angleDelta((await frame()).forward, lastWalkDirection));
          assert(forwardError < .15, `Wall view and walking direction differ by ${forwardError} rad`);
        } finally { await page.keyboard.up('KeyW'); }
      }
      await page.evaluate(() => { delete window.cameraWallNear; });
      await wait(() => window.cameraFrame.wallNear === undefined);
      await settled();
      sameLens(await frame(), open);
      return { arm: blocked.arm, clearance: blocked.wallClearance, closestClearance: closest.wallClearance, forwardError };
    };

    const enterGame = async () => {
      await page.goto(url);
      await page.waitForSelector('#game:not(.city-pending):not([inert])', { timeout: 90000 });
      await wait(() => window.cameraFrame && document.getElementById('loading').hidden).catch(error => {
        throw new Error(`Game never produced an interactive frame. ${errors.join('\n')}`, { cause: error });
      });
      assert(await page.locator(world).evaluate((canvas, { x, y }) => document.elementFromPoint(x, y) === canvas, center));
      await page.mouse.move(center.x, center.y);
    };
    await enterGame();
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    await wait(() => window.cameraFrame.footSpeed > 3.5);
    const beforeSprintOrbit = await frame();
    for (const [dx, dy] of [[36, 2], [0, 46]]) {
      const before = await frame();
      const wheel = await mouseWheel(dx, dy);
      assert(wheel.trusted && wheel.prevented && wheel.shift, JSON.stringify(wheel));
      assert.deepEqual([wheel.mode, wheel.dx, wheel.dy], [0, dx, dy]);
      await waitForOrbit(before.yaw - dx * .0036);
      await wait(expected => Math.abs(window.cameraFrame.pitch - expected) < .001, before.pitch + dy * .0024);
      const after = await frame();
      close(after.yaw - before.yaw, -dx * .0036);
      close(after.pitch - before.pitch, dy * .0024);
      assert(after.footSpeed > 3.5);
    }
    // Replay non-cancelable momentum without an event flag while Shift stays down.
    const beforeSprintMomentum = await frame();
    assert.equal(await dispatchWheel({ deltaX: 5, cancelable: false }), false);
    close((await frame()).yaw - beforeSprintMomentum.yaw, -5 * .0036);
    const sprintOrbit = await frame();
    close(sprintOrbit.zoom, beforeSprintOrbit.zoom);
    for (const deltaMode of [1, 2]) assert.equal(await dispatchWheel({ deltaX: 2, deltaMode, shiftKey: true }), false);
    assert.equal(await dispatchWheel({ deltaY: -20, ctrlKey: true }), false);
    assert.equal(await gesture('gesturestart'), false);
    const phoneButton = page.getByRole('button', { name: /^Phone/ });
    await phoneButton.hover();
    assert.equal((await mouseWheel(36, 0)).prevented, false);
    await page.mouse.move(center.x, center.y);
    close((await frame()).yaw, sprintOrbit.yaw);
    close((await frame()).zoom, sprintOrbit.zoom);
    await page.keyboard.up('ShiftLeft');
    await wait(() => window.cameraFrame.footSpeed > 1 && window.cameraFrame.footSpeed < 2.6);
    assert.deepEqual(lastFootInput, [1, 0, 0]);

    await page.keyboard.down('ShiftRight');
    await page.keyboard.down('KeyA');
    const beforeSteer = await frame();
    assert((await mouseWheel(-24, 0)).prevented);
    await wait(before => Math.abs(Math.atan2(Math.sin(window.cameraFrame.heading - before),
      Math.cos(window.cameraFrame.heading - before))) > .2, beforeSteer.heading);
    assert.deepEqual(lastFootInput, [1, 1, 1]);
    close((await frame()).yaw - beforeSteer.yaw, 24 * .0036);
    await page.keyboard.up('KeyA');
    await page.keyboard.up('KeyW');
    assert.equal((await mouseWheel(30, 15)).prevented, false);
    await page.keyboard.down('KeyW');
    await wait(() => window.cameraFrame.footSpeed > 3.5);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await wait(() => window.cameraFrame.footSpeed < .18);
    assert.deepEqual(lastFootInput, [0, 0, 0]);
    assert.equal((await mouseWheel(30, 15)).prevented, false);
    assert(await dispatchWheel({ deltaX: 12 }));
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftRight');
    assert((await mouseWheel(12, 0)).prevented);

    const sensitivity = page.getByRole('combobox', { name: 'Scroll orbit sensitivity' });
    await phoneButton.click();
    assert.equal(await sensitivity.inputValue(), '100');
    const modal = await frame();
    assert.equal(await dispatchWheel({ deltaX: 42, shiftKey: true }), false);
    await sensitivity.hover();
    assert.equal((await mouseWheel(42, 0)).prevented, false);
    close((await frame()).yaw, modal.yaw);
    await sensitivity.selectOption('125');
    await enterGame();
    await phoneButton.click();
    assert.equal(await sensitivity.inputValue(), '125');
    await page.getByRole('button', { name: 'Put away' }).click();
    const beforeFasterOrbit = await frame();
    assert(await dispatchWheel({ deltaX: 32 }));
    await waitForOrbit(beforeFasterOrbit.yaw - 32 * .0036 * 1.25);
    close((await frame()).yaw - beforeFasterOrbit.yaw, -32 * .0036 * 1.25);
    await phoneButton.click();
    await sensitivity.selectOption('75');
    await page.getByRole('button', { name: 'Put away' }).click();
    assert(await dispatchWheel({ deltaX: -32 * 1.25 / .75 }));
    await waitForOrbit(beforeFasterOrbit.yaw);
    close((await frame()).yaw, beforeFasterOrbit.yaw);
    await phoneButton.click();
    await sensitivity.selectOption('100');
    await page.getByRole('button', { name: 'Put away' }).click();
    await page.mouse.move(center.x, center.y);
    await wait(() => Math.abs(window.cameraFrame.arm - 3.9) < .02);
    const initial = await frame();
    await page.mouse.wheel(40, 65);
    await waitForOrbit(initial.yaw - 40 * .0036);
    assert.deepEqual(await event(), { name: 'wheel', target: 'CANVAS', id: '', ctrl: false, key: undefined,
      prevented: true, trusted: true, pointerId: undefined });
    const swiped = await frame();
    close(swiped.yaw - initial.yaw, -40 * .0036);
    sameLens(swiped, initial);
    close(swiped.horizontalDistance, initial.horizontalDistance, .03);
    const beforeCoalesced = await frame();
    const yawSteps = await page.locator(world).evaluate(async canvas => {
      const expected = window.cameraFrame.yaw + 216 * .0036;
      const yaw = [window.cameraFrame.yaw];
      canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaX: -216, deltaY: -36 }));
      for (let i = 0; i < 120 && Math.abs(yaw.at(-1) - expected) > .001; i++) {
        await new Promise(requestAnimationFrame);
        yaw.push(window.cameraFrame.yaw);
      }
      return yaw.slice(1).map((angle, i) => angle - yaw[i]);
    });
    const peakCoalescedStep = Math.max(...yawSteps);
    assert(peakCoalescedStep > 0 && peakCoalescedStep <= Math.PI / 15 + .001);
    const afterCoalesced = await frame();
    close(afterCoalesced.yaw - beforeCoalesced.yaw, 216 * .0036);
    close(afterCoalesced.pitch - beforeCoalesced.pitch, -36 * .0024);
    // Restore the initial orbit so later camera-distance checks use the same geometry.
    await dispatchWheel({deltaX:216, deltaY:36});
    await waitForOrbit(beforeCoalesced.yaw);
    for (const [deltaMode, deltaX] of [[0, 32], [1, 2], [2, 32 / width]]) {
      const before = await frame();
      assert(await dispatchWheel({ deltaMode, deltaX }));
      await waitForOrbit(before.yaw - 32 * .0036);
      close((await frame()).yaw - before.yaw, -32 * .0036);
    }
    const beforeLine = await frame();
    assert(await dispatchWheel({ deltaMode: 1, deltaY: 2 }));
    const afterLine = await frame();
    close(afterLine.pitch - beforeLine.pitch, 32 * .0024);
    close(afterLine.zoom, beforeLine.zoom);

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
    for (const modifier of ['Meta', 'Control']) {
      for (const key of ['Equal', 'Minus', 'Digit0']) {
        await page.keyboard.press(`${modifier}+${key}`);
        assert.equal((await event()).prevented, false);
      }
    }
    for (const deltaMode of [1, 2]) {
      assert.equal(await dispatchWheel({ deltaMode, deltaY: -2, ctrlKey: true }), false);
    }

    const zoomIn = page.getByRole('button', { name: /Zoom in/ });
    const zoomOut = page.getByRole('button', { name: /Zoom out/ });
    await zoomIn.click();
    await wait(() => window.cameraFrame.arm < 3.7);
    await page.keyboard.press('KeyX');
    await wait(() => window.cameraFrame.arm > 3.88);
    await page.keyboard.press('KeyZ');
    await wait(() => window.cameraFrame.arm < 3.7);
    await zoomOut.click();
    await wait(() => window.cameraFrame.arm > 3.88);
    await page.mouse.move(center.x, center.y);

    const beforePinch = await frame();
    const scaleBefore = await page.evaluate(() => visualViewport.scale);
    const handled = await pinch(center, 1.8);
    if (!isChromium) assert.deepEqual(handled, [true, true, true]);
    await wait(() => window.cameraFrame.zoom > 1.44);
    await wait(() => Math.abs(window.cameraFrame.arm - 3.9 / 1.45) < .02);
    const zoomed = await frame();
    close(zoomed.yaw, beforePinch.yaw);
    close(zoomed.pitch, beforePinch.pitch);
    sameLens(zoomed, beforePinch);
    close(await page.evaluate(() => visualViewport.scale), scaleBefore);
    assert(zoomed.horizontalDistance < beforePinch.horizontalDistance * .75);
    const walkWall = await wall();
    await pinch(center, .35);
    await wait(() => window.cameraFrame.zoom === .8 && Math.abs(window.cameraFrame.arm - 3.9 / .8) < .02);
    const walkFar = await frame();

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
      assert.equal(await gesture('gesturestart'), false);
      assert.equal(await dispatchWheel({ deltaY: -15, ctrlKey: true }), false);
      await touch('touchEnd', [2, 560, 270]);
      await wait(() => !window.cameraFrame.pinching && window.cameraFrame.pointer !== undefined);
      close((await frame()).yaw, dragged.yaw);
      await touch('touchMove', [1, 380, 270]);
      await wait(yaw => window.cameraFrame.yaw < yaw - .06, dragged.yaw);
      await touch('touchStart', [1, 380, 270], [2, 560, 270]);
      await wait(() => window.cameraFrame.pinching);
      await touch('touchCancel');
      await wait(() => !window.cameraFrame.pinching && window.cameraFrame.pointer === undefined);
      assert((await page.evaluate(() => window.cameraEvents.filter(event => event.name === 'lostpointercapture'))).length >= 2);
      close(await page.evaluate(() => visualViewport.scale), scaleBefore);
    }

    for (const [key, field] of [['Control', 'ctrlKey'], ['Meta', 'metaKey'], ['Shift', 'shiftKey'], ['Alt', 'altKey']]) {
      assert.equal(await gesture('gesturestart', { [field]: true }), false);
      await page.keyboard.down(key);
      assert.equal(await gesture('gesturestart'), false, key);
      await page.keyboard.up(key);
    }
    const mixed = await frame();
    assert(await gesture('gesturestart'));
    assert.equal(await dispatchWheel({ deltaX: 32 }), false);
    await page.keyboard.down('Alt');
    assert.equal(await gesture('gesturechange', { scale: 2 }), false);
    await page.keyboard.up('Alt');
    assert.equal(await gesture('gesturechange', { scale: 2 }), false);
    assert.equal(await gesture('gestureend'), false);
    assert(await gesture('gesturestart'));
    assert.equal(await gesture('gesturechange', { scale: 2, metaKey: true }), false);
    assert.equal(await gesture('gesturechange', { scale: 2 }), false);
    assert(await gesture('gesturestart'));
    assert.equal(await gesture('gesturechange', { scale: 2, cancelable: false }), false);
    assert.equal(await gesture('gesturechange', { scale: 2 }), false);
    assert(await gesture('gesturestart'));
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.equal(await gesture('gesturechange', { scale: 2 }), false);
    assert(await gesture('gesturestart'));
    await page.mouse.down();
    await wait(() => !window.cameraFrame.pinching && window.cameraFrame.pointer !== undefined);
    const { pointer } = await frame();
    assert.equal(await gesture('gesturechange', { scale: 2 }), false);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await wait(() => window.cameraFrame.pointer === undefined);
    assert.equal(await page.locator(world).evaluate((canvas, id) => canvas.hasPointerCapture(id), pointer), false);
    await page.mouse.up();
    close((await frame()).zoom, mixed.zoom);
    close((await frame()).yaw, mixed.yaw);
    assert(await gesture('gesturestart'));
    assert(await gesture('gesturechange', { scale: 1.08 }));
    assert(await gesture('gestureend'));
    close((await frame()).zoom, Math.min(1.45, 1.08 * mixed.zoom), .002);

    await page.keyboard.press('KeyF');
    await wait(() => window.cameraFrame.sky);
    const sky = await frame();
    close(sky.fov, 29);
    close(sky.lensZoom, 1);
    assert(await zoomIn.isDisabled());
    await page.keyboard.press('KeyF');
    await wait(() => !window.cameraFrame.sky);
    await page.keyboard.press('KeyC');
    await wait(() => window.cameraFrame.mode === 1);
    assert(await zoomIn.isEnabled());
    assert(await dispatchWheel({ deltaX: 18 }));
    await page.keyboard.press('KeyC');
    await wait(() => window.cameraFrame.mode === 2);
    assert(await zoomIn.isDisabled());
    assert.equal(await dispatchWheel({ deltaX: 18 }), false);
    assert.equal(await gesture('gesturestart'), false);
    await page.keyboard.press('KeyC');
    await wait(() => window.cameraFrame.mode === 3);
    assert.equal(await dispatchWheel({ deltaX: 18 }), false);

    await page.keyboard.press('KeyE');
    await wait(() => window.cameraFrame.driving);
    const driveSettled = async zoom => {
      await wait(zoom => {
        const { speed, zoom: current, arm } = window.cameraFrame;
        const expected = (5.85 + Math.min(1, Math.abs(speed) / 26) * 1.65) / zoom;
        return current === zoom && Math.abs(arm - expected) < .12;
      }, zoom);
      return frame();
    };
    await pinch(center, 1.85);
    const driveNear = await driveSettled(1.45);
    const driveWall = await wall();
    await pinch(center, .35);
    const driveFar = await driveSettled(.8);
    assert(driveFar.horizontalDistance > driveNear.horizontalDistance * 1.6);
    sameLens(driveFar, driveNear);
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
    const beforeTilt = await frame();
    await page.mouse.wheel(0, 80);
    await wait(pitch => window.cameraFrame.pitch > pitch + .12, beforeTilt.pitch);
    const beforeMomentum = await frame();
    await page.mouse.wheel(-60, 0);
    await waitForOrbit(beforeMomentum.yaw + 60 * .0036);
    await page.keyboard.down('KeyD');
    let momentum = await frame();
    for (const delta of [12, 5, 2]) {
      await page.waitForTimeout(440);
      close((await frame()).yaw, momentum.yaw);
      close((await frame()).pitch, momentum.pitch);
      await page.mouse.wheel(-delta, 0);
      await wait(yaw => window.cameraFrame.yaw > yaw, momentum.yaw);
      momentum = await frame();
    }
    assert(Math.abs(angleDelta(momentum.heading, beforeMomentum.heading)) > .12);
    await page.keyboard.up('KeyD');
    await page.waitForTimeout(900);
    close((await frame()).yaw, momentum.yaw);
    await wait(pitch => window.cameraFrame.pitch < pitch - .04, momentum.pitch);

    const phone = await page.locator('#open-phone').boundingBox();
    const outside = { x: phone.x + phone.width / 2, y: phone.y + phone.height / 2 };
    const outsideStart = await frame();
    const outsideHandled = await pinch(outside, 1.4);
    if (isChromium) await wait(scale => visualViewport.scale > scale + .1, scaleBefore);
    else assert.deepEqual(outsideHandled, [false, false, false]);
    close((await frame()).zoom, outsideStart.zoom, .003);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ engine: engine.name(), version: browser.version(), swipeYawRadians: swiped.yaw - initial.yaw,
      peakCoalescedStepDegrees: peakCoalescedStep * 180 / Math.PI,
      fovDegrees: swiped.fov, walkArmMeters: [zoomed.arm, walkFar.arm], driveArmMeters: [driveNear.arm, driveFar.arm],
      walkWall, driveWall, steeringCommands, dragHoldMs: 1550, momentumIntervalsMs: 440,
      sprintOrbit: { speedMetersPerSecond: sprintOrbit.footSpeed, yawRadians: sprintOrbit.yaw - beforeSprintOrbit.yaw,
        pitchRadians: sprintOrbit.pitch - beforeSprintOrbit.pitch },
      outsideBrowserScale: await page.evaluate(() => visualViewport.scale),
      pinchInput: isChromium ? 'CDP trackpad pinch and touchscreen contacts' : 'in-page GestureEvent replay' }));
  } finally {
    await browser.close();
  }
}

const engines = { chromium, webkit };
for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(engines)) {
  assert.ok(engines[name], `Unknown engine ${name}`);
  await check(engines[name]);
}
