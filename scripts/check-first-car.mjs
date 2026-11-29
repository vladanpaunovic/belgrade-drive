import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createSharedCity } from '../server/multiplayer/city.js';
import { createCityCollision } from '../server/multiplayer/map.js';
import { chromiumTestArgs } from './browser-playback.mjs';

const url = process.env.GAME_URL ?? 'http://127.0.0.1:5489';
const browser = await chromium.launch({ args: chromiumTestArgs });

async function checkSeat(guide, touch) {
  const viewport = touch ? { width: 390, height: 690 } : { width: 1000, height: 620 };
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  const map = createCityCollision();
  // Both parked cars are reachable. The starter is across the gap from its owner.
  let placingNeighbor = true;
  map.spawnNear = (_x, _z, onFoot) => {
    const x = placingNeighbor ? (onFoot ? 163 : 165.4) : (onFoot ? 167 : 170.3);
    return { x, z: 64, heading: 0 };
  };
  const city = createSharedCity({ map, trafficEnabled: false });
  let nearest, marked, boarded;
  let missNextResume = false, resumedSeat;
  const neighbor = { readyState: 1, bufferedAmount: 0, send(raw) {
    const message = JSON.parse(raw);
    if (message.t === 'welcome') nearest = message.own.owned;
  }};
  city.receive(neighbor, Buffer.from(JSON.stringify({ t: 'hello', name: 'Neighbor', model: 'yugo' })));
  placingNeighbor = false;

  await context.routeWebSocket(/\/(?:city-ws|api\/ws)$/, ws => {
    const socket = { readyState: 1, bufferedAmount: 0, send(raw) {
      const message = JSON.parse(raw);
      if (message.t === 'welcome') marked = message.own.owned;
      if (message.own?.car) boarded = message.own.car;
      ws.send(raw);
    }};
    ws.onMessage(raw => {
      const message = JSON.parse(raw);
      if (message.resume && missNextResume) {
        missNextResume = false;
        ws.send(JSON.stringify({ t: 'error', code: 'session', message: 'This session expired.' }));
        return;
      }
      city.receive(socket, Buffer.from(raw));
      if (message.resume) resumedSeat = socket.player?.car;
    });
    ws.onClose(() => { socket.readyState = 3; city.close(socket); });
  });
  const ticks = setInterval(() => city.tick(), 1000 / 30);
  try {
    const page = await context.newPage();
    await page.addInitScript(guide => {
      const profile = { name: 'FirstCar', character: 'caci', carModel: 'fica' };
      if (guide) profile.firstRide = 'drive';
      localStorage.setItem('belgrade-drive.player-profile', JSON.stringify(profile));
    }, guide);
    await page.goto(url);
    await page.waitForFunction(() => document.getElementById('loading').hidden && !document.querySelector('.city-pending'));
    if (guide) await page.waitForFunction(() => document.getElementById('instruction').textContent.includes('to get in.'));
    if (touch) await page.locator('.touch-actions [data-key="KeyE"]').tap();
    else {
      const toggle = page.locator('#more-keys');
      const punch = page.locator('.controls [data-key="KeyJ"]');
      assert(await toggle.isVisible() && await punch.isHidden());
      await page.setViewportSize({ width: 640, height: 690 });
      assert(await toggle.isVisible() && await punch.isHidden());
      await toggle.focus();
      await page.keyboard.press('Enter');
      assert(await punch.isVisible());
      await page.keyboard.press('Escape');
      assert(await punch.isHidden());
      await page.keyboard.press('e');
    }
    await page.waitForFunction(() => ['Take your first drive', 'Driver', 'Passenger'].includes(
      document.getElementById('destination').textContent));
    assert.ok(marked && nearest && marked !== nearest);
    assert.equal(boarded, guide ? marked : nearest);
    if (!touch) {
      await page.locator('#more-keys').click();
      assert(await page.locator('#handbrake-help').isVisible());
      assert(await page.locator('.key-list [data-key="KeyJ"]').isHidden());
    }
    if (!touch) {
      await page.keyboard.press('Escape');
      await page.locator('#dashboard-garage').click();
    } else {
      await page.locator('#open-phone').tap();
      await page.locator('#phone-garage').tap();
    }
    await page.locator('#mp-garage').selectOption('florida');
    if (guide) {
      await page.locator('#mp-car-call').click();
      await page.waitForFunction(() => !document.querySelector('#garage').open &&
        document.querySelector('#dashboard').dataset.vehicle === 'florida');
      assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('belgrade-drive.player-profile'))).carModel,'florida');
      assert.equal(boarded,marked);
    } else {
      assert(await page.locator('#mp-car-call').isDisabled());
      assert.match(await page.locator('#garage-status').textContent(),/Step out/);
      missNextResume = true;
      await page.reload();
      await page.waitForFunction(() => !document.querySelector('.city-pending') &&
        document.getElementById('destination').textContent === 'Passenger');
      assert.equal(resumedSeat, boarded);
    }
    console.log(JSON.stringify({ guide, touch, nearest, marked, boarded }));
  } finally {
    clearInterval(ticks);
    await context.close();
  }
}

try {
  await checkSeat(true, true);
  await checkSeat(true, false);
  await checkSeat(false, true);
} finally {
  await browser.close();
}
