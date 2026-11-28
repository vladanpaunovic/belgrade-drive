import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { spawn, initialHeading } from '../src/route.js';

const count = Number(process.env.RUNS ?? 5);
assert(Number.isSafeInteger(count) && count > 0);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: process.platform === 'darwin' ? ['--use-angle=metal'] : [],
});
const constrained = process.env.CONSTRAINED === '1';
const firstRun = process.env.FIRST_RUN === '1';
const epoch = +new Date('2026-11-27T21:00:00Z');
const runs = [];

try {
  for (let run = 0; run < count; run++) {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    try {
      const errors = [];
      const diagnostics = [];
      page.on('requestfailed', request => diagnostics.push([request.url(), request.failure()?.errorText]));
      page.on('response', response => {
        if (response.status() >= 400) diagnostics.push([response.url(), response.status()]);
      });
      page.on('console', message => {
        if (message.type() === 'error') diagnostics.push(message.text());
      });
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {
        if (/Could not prepare city tile|Shader Error|CONTEXT_LOST_WEBGL/i.test(message.text())) errors.push(message.text());
      });
      await page.addInitScript(({epoch, firstRun}) => {
        Date.now = () => epoch;
        if (!firstRun) {
          localStorage.setItem('belgrade-drive.player-profile',
            JSON.stringify({name: 'Replay', character: 'miki', carModel: 'yugo'}));
        }
        performance.setResourceTimingBufferSize(3000);
        // Record only the game's first draw to the visible backbuffer with input available.
        const gl = WebGL2RenderingContext.prototype;
        const bind = gl.bindFramebuffer;
        const draw = gl.drawElements;
        const offscreen = new WeakMap();
        let drew = false;
        gl.bindFramebuffer = function(target, framebuffer) {
          if (target !== this.READ_FRAMEBUFFER) offscreen.set(this, framebuffer);
          return bind.call(this, target, framebuffer);
        };
        gl.drawElements = function(...args) {
          const result = draw.apply(this, args);
          if (!offscreen.get(this) && this.canvas.closest('#world')) {
            if (!drew) {
              performance.mark('benchmark-first-draw');
              drew = true;
            }
            const game = document.getElementById('game');
            if (!game.inert && !game.classList.contains('city-pending') && !document.querySelector('dialog[open]')) {
              performance.mark('benchmark-controllable');
              gl.bindFramebuffer = bind;
              gl.drawElements = draw;
            }
          }
          return result;
        };
      }, {epoch, firstRun});

      await page.route('**/api.open-meteo.com/**', route => route.fulfill({json: {current: {
        time: epoch / 1000, temperature_2m: 8, weather_code: 65, cloud_cover: 100, rain: 3,
        showers: 0, snowfall: 0, wind_speed_10m: 10, wind_direction_10m: 130,
      }}}));
      await page.route('**/api/{transit,flights,city-events,politics,weather-bulletin}*',
        route => route.fulfill({status: 503, body: ''}));
      let modelRequests = 0;
      if (process.env.RESET_MODEL === '1') {
        await page.route('**/models/people/caci.glb.gz', route =>
          ++modelRequests === 1 ? route.abort('connectionreset') : route.continue());
      }
      const [x, z] = spawn;
      const own = {x, z, h: initialHeading, car: 0, owned: 0, role: 'foot', model: 'yugo', garageModel: 'yugo',
        ack: 0, speed: 0, vx: 0, vz: 0};
      const acceptedInput = Promise.withResolvers();
      let welcomeSent = false;
      await page.routeWebSocket(/\/(?:city-ws|api\/ws)$/, socket => {
        socket.onMessage(raw => {
          const msg = JSON.parse(raw);
          if (msg.t === 'hello') {
            welcomeSent = true;
            socket.send(JSON.stringify({t: 'welcome', id: 1, resume: 'bench', own, names: [[1, 'Replay', 0, true, 'miki']]}));
          }
          if (msg.t === 'input' && msg.input[1] > 0) acceptedInput.resolve();
        });
      });

      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', {cacheDisabled: true});
      if (constrained) {
        await cdp.send('Emulation.setCPUThrottlingRate', {rate: 4});
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false, latency: 50, downloadThroughput: 1250000, uploadThroughput: 250000,
        });
      }
      if (process.env.STARTUP_PROFILE) {
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.start');
      }
      await page.goto(process.env.GAME_URL ?? 'http://127.0.0.1:4173', {waitUntil: 'commit'});
      if (firstRun) {
        await page.locator('#player-name').fill('Replay', {timeout: 120000});
        await page.locator('#save-player-setup').click();
      }
      await page.waitForFunction(() => performance.getEntriesByName('benchmark-controllable').length ||
        document.getElementById('loading-retry')?.hidden === false, null, {timeout: 120000});
      const failure = page.locator('#loading-retry');
      if (await failure.isVisible()) {
        assert.fail([await page.locator('#loading-stage').textContent(), ...errors, JSON.stringify(diagnostics)].join(' '));
      }
      if (process.env.STARTUP_PROFILE) {
        const {profile} = await cdp.send('Profiler.stop');
        await writeFile(`${process.env.STARTUP_PROFILE}.${run}.cpuprofile`, JSON.stringify(profile));
      }
      let timeout;
      await page.keyboard.down('KeyW');
      try {
        await Promise.race([acceptedInput.promise, new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Game did not send a forward command')), 5000);
        })]);
      } finally {
        clearTimeout(timeout);
        await page.keyboard.up('KeyW');
      }
      assert(welcomeSent);
      if (firstRun) {
        const overview = '/data/city/overview.webp';
        const loaded = await page.evaluate(path => performance.getEntriesByType('resource')
          .some(resource => resource.name.endsWith(path) && resource.responseStatus === 200), overview);
        await Promise.all([
          loaded || page.waitForResponse(response => response.url().endsWith(overview) && response.ok()),
          page.locator('#open-city-map').click(),
        ]);
        assert(await page.locator('#city-map').evaluate(dialog => dialog.open));
      }
      if (process.env.RESET_MODEL === '1') assert.equal(modelRequests, 2, 'Interrupted model was retried once');
      assert.deepEqual(errors, []);

      const result = await page.evaluate(diagnostics => {
        const mark = name => Math.round(performance.getEntriesByName('benchmark-' + name)[0].startTime);
        const controllableMs = performance.getEntriesByName('benchmark-controllable')[0].startTime;
        const resources = performance.getEntriesByType('resource').filter(resource => resource.responseEnd <= controllableMs);
        const gl = document.querySelector('#world canvas').getContext('webgl2');
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        return { controllableMs: Math.round(controllableMs), firstDrawMs: mark('first-draw'),
          completedBytes: resources.reduce((bytes, resource) => bytes + resource.encodedBodySize, 0),
          ...(diagnostics && {largest: resources.toSorted((a, b) => b.encodedBodySize - a.encodedBodySize)
            .slice(0, 18).map(resource => [new URL(resource.name).pathname, resource.encodedBodySize, Math.round(resource.responseEnd)])}),
          completedTiles: resources.filter(resource => /\/data\/city\/-?\d+_-?\d+\.json$/.test(resource.name)).length,
          gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unreported',
          pixels: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        };
      }, Boolean(process.env.STARTUP_PROFILE));
      runs.push(result.controllableMs);
      console.log(JSON.stringify({run: run + 1, browser: browser.version(), constrained, firstRun, ...result}));
    } finally {
      await page.close();
    }
  }
  runs.sort((a, b) => a - b);
  const middle = Math.floor(runs.length / 2);
  console.log(JSON.stringify({runs: count, medianControllableMs: (runs[middle] + runs[Math.floor((runs.length - 1) / 2)]) / 2,
    minControllableMs: runs[0], maxControllableMs: runs.at(-1)}));
} finally {
  await browser.close();
}
