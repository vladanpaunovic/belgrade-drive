import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { chromiumTestArgs } from './browser-playback.mjs';
import { spawn, initialHeading } from '../src/route.js';

const count = Number(process.env.RUNS ?? 5);
assert(Number.isSafeInteger(count) && count > 0);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  headless: process.env.HEADFUL !== '1',
  args: chromiumTestArgs,
});
const constrained = process.env.CONSTRAINED === '1';
const firstRun = process.env.FIRST_RUN === '1';
const assetChecks = process.env.ASSET_CHECKS === '1';
const surfaceChecks = process.env.SURFACE_CHECKS === '1';
const resetModel = process.env.RESET_MODEL === '1';
const resetHome = process.env.RESET_HOME === '1';
const waterfall = process.env.WATERFALL === '1';
const profile = { name:'Replay', character:assetChecks || resetModel ? 'caci' : 'miki',
  carModel:assetChecks ? 'fica' : 'yugo' };
const epoch = +new Date('2026-11-27T21:00:00Z');
const runs = [];

try {
  for (let run = 0; run < count; run++) {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    let timer;
    try {
      const errors = [];
      const diagnostics = [];
      page.on('requestfailed', request => diagnostics.push([request.url(), request.failure()?.errorText]));
      page.on('response', response => {
        if (response.status() >= 400) diagnostics.push([response.url(), response.status()]);
      });
      page.on('console', message => {
        if (message.type() === 'error' || message.type() === 'warning') diagnostics.push(message.text());
      });
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {
        if (/Could not prepare city tile|Shader Error|CONTEXT_LOST_WEBGL/i.test(message.text())) errors.push(message.text());
      });
      await page.addInitScript(({epoch, firstRun, profile, assetChecks, surfaceChecks}) => {
        Date.now = () => epoch;
        if (!firstRun) {
          const storedProfile = assetChecks ? {...profile, carModel:'yugo'} : profile;
          localStorage.setItem('belgrade-drive.player-profile', JSON.stringify(storedProfile));
          if (assetChecks) sessionStorage.setItem('belgrade-city-car', profile.carModel);
        }
        performance.setResourceTimingBufferSize(3000);
        if (assetChecks || surfaceChecks) {
          const draws = window.assetDraws = {};
          const surfaces = window.surfaceDraws = {};
          const atlas = /\/(heritage-facades|stari-grad-frontages)(\.preview)?\.webp$/;
          window.__THREE_DEVTOOLS__ = new EventTarget();
          window.__THREE_DEVTOOLS__.addEventListener('observe', ({detail}) => {
            if (!detail.isScene) return;
            detail.addEventListener('childadded', ({child}) => {
              if (child.name === 'Čukur Fountain') draws.fountainPlaced ??= performance.now();
              child.traverse(mesh => {
                if (!mesh.isMesh) return;
                mesh.onAfterRender = (renderer, _scene, _camera, geometry, material) => {
                  if (!renderer.domElement.closest('#world')) return;
                  if (surfaceChecks && (mesh.isInstancedMesh || mesh.isSkinnedMesh)) {
                    for (const texture of [material.map, material.normalMap, material.roughnessMap]) {
                      if (!texture?.userData.detailImage) continue;
                      const group = mesh.isInstancedMesh ? 'props' : 'actors';
                      const id = [group, mesh.uuid, geometry.uuid, texture.uuid].join('/');
                      const phase = texture.name.includes('/surface-detail/') ? 'full' : 'preview';
                      (surfaces[id] ??= {})[phase] ??= performance.now();
                    }
                  }
                  const match = atlas.exec(material.map?.name);
                  if (match) draws[match[1] + (match[2] ?? '')] ??= performance.now();
                  const normal = /\/paving-normal(\.preview)?\.(?:webp|jpg)$/.exec(material.normalMap?.name);
                  if (normal) draws['paving-normal' + (normal[1] ?? '')] ??= performance.now();
                  if (child.name.includes('Fića') && !child.children[0].isMesh) draws.selectedCar ??= performance.now();
                  if (child.name === 'Opel Astra J GTC') {
                    draws[child.children[0].isMesh ? 'trafficPlaceholder' : 'trafficFull'] ??= performance.now();
                  }
                  if (child === mesh.parent || mesh.isSkinnedMesh) {
                    if (child.userData.character === 'student') draws.remoteStudent ??= performance.now();
                    if (child.userData.character === 'caci') draws.selectedCharacter ??= performance.now();
                  }
                };
              });
            });
          });
        }
        // Record only the game's first draw to the visible backbuffer with input available.
        const gl = WebGL2RenderingContext.prototype;
        if (surfaceChecks) {
          const upload = gl.texSubImage2D;
          window.wholeAtlasUploads = 0;
          gl.texSubImage2D = function(...args) {
            const image = args.at(-1);
            if (image?.width >= 2304 && image.height >= 2304 &&
                this.canvas.closest('#world') && performance.getEntriesByName('benchmark-controllable').length) {
              window.wholeAtlasUploads++;
            }
            return upload.apply(this, args);
          };
        }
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
      }, {epoch, firstRun, profile, assetChecks, surfaceChecks});

      await page.route('**/api.open-meteo.com/**', route => route.fulfill({json: {current: {
        time: epoch / 1000, temperature_2m: 8, weather_code: 65, cloud_cover: 100, rain: 3,
        showers: 0, snowfall: 0, wind_speed_10m: 10, wind_direction_10m: 130,
      }}}));
      await page.route('**/api/{transit,flights,city-events,politics,weather-bulletin}*',
        route => route.fulfill({status: 503, body: ''}));
      let modelRequests = 0, trafficRequests = 0, photoRequests = 0, surfaceRequests = 0, surveyRequest;
      const surfaceStarts = [];
      if (surfaceChecks) {
        await page.route('**/models/surface-detail/*.webp', route => {
          surfaceStarts.push(Date.now());
          return /\/street_lamp_01_.*\.webp$/.test(route.request().url()) && ++surfaceRequests === 1
            ? route.abort('connectionreset') : route.continue();
        });
      }
      if (resetModel) {
        await page.route('**/models/people/caci.glb.gz', route =>
          ++modelRequests === 1 ? route.abort('connectionreset') : route.continue());
      }
      let homeRequests = 0;
      if (resetHome) {
        await page.route('**/data/city/0_0.json', route =>
          ++homeRequests === 1 ? route.fulfill({status:503, body:''}) : route.continue());
      }
      if (assetChecks) {
        await page.route('**/models/traffic/astra-gtc.glb.gz', route =>
          ++trafficRequests === 1 ? route.fulfill({status: 503, body:''}) : route.continue());
        await page.route('**/textures/heritage-facades.webp', route =>
          ++photoRequests === 1 ? route.abort('connectionreset') : route.continue());
        await page.route('**/textures/landmarks/stari-grad-frontages.webp', route => {
          surveyRequest = route.request();
          return route.continue();
        });
      }
      const [x, z] = spawn;
      const own = {x, z, h: initialHeading, car: 0, owned: assetChecks ? 3 : 0, role: 'foot', model: profile.carModel, garageModel: profile.carModel,
        ack: 0, speed: 0, vx: 0, vz: 0};
      const acceptedInput = Promise.withResolvers();
      let hello;
      await page.routeWebSocket(/\/(?:city-ws|api\/ws)$/, socket => {
        socket.onMessage(raw => {
          const msg = JSON.parse(raw);
          if (msg.t === 'hello') {
            hello = msg;
            const names = [[1, 'Replay', 0, true, profile.character]];
            if (assetChecks) names.push([2, 'Student', 0, true, 'student']);
            socket.send(JSON.stringify({t: 'welcome', id: 1, resume: 'bench', own, names}));
            if (assetChecks) {
              let tick = 0;
              timer = setInterval(() => {
                const ahead = distance => [x + Math.sin(initialHeading) * distance, z + Math.cos(initialHeading) * distance];
                socket.send(JSON.stringify({t:'state', own, tick:tick+=2,
                  cars: [[3, ...ahead(4), initialHeading, 0, profile.carModel],
                    [-1, ...ahead(6), initialHeading, 0, 'astra'], [-2, ...ahead(11), initialHeading, 0, 'astra']],
                  players: [[2, ...ahead(8), initialHeading, 0, 0, 0]],
                }));
              }, 1000/15);
            }
          }
          if (msg.t === 'input') {
            own.ack = msg.input[0];
            if (msg.input[1] > 0) acceptedInput.resolve(Date.now());
          }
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
      if (resetHome) {
        const retry = page.locator('#loading-retry');
        await retry.waitFor({timeout:120000});
        assert.equal(await page.evaluate(() => performance.getEntriesByName('benchmark-controllable').length), 0);
        await Promise.all([page.waitForEvent('framenavigated', frame => frame === page.mainFrame()), retry.click()]);
      }
      if (firstRun) {
        await page.locator('#player-name').fill('Replay', {timeout: 120000});
        if (profile.character !== 'miki') {
          await page.locator(`input[name="character"][value="${profile.character}"]`).check();
        }
        if (assetChecks) {
          await page.locator('#starter-car').selectOption(profile.carModel);
          const preview = page.locator('#starter-car-preview canvas');
          await preview.waitFor({state:'visible'});
          assert.match(await preview.getAttribute('aria-label'), /Front.*Fića/);
          await page.locator('#starter-car-preview .garage-angle').click();
          await page.waitForFunction(() => document.querySelector('#starter-car-preview canvas').ariaLabel.startsWith('Rear'));
          await page.locator('#player-preview').waitFor({state:'visible'});
        }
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
      let timeout, acceptedAt;
      await page.evaluate(() => {
        window.addEventListener('keydown', () => performance.mark('benchmark-first-input'), {once:true, capture:true});
      });
      await page.keyboard.down('KeyW');
      try {
        acceptedAt = await Promise.race([acceptedInput.promise, new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Game did not send a forward command')), 5000);
        })]);
      } finally {
        clearTimeout(timeout);
        await page.keyboard.up('KeyW');
      }
      assert.equal(hello?.character, profile.character);
      assert.equal(hello?.model, profile.carModel);
      if (surfaceChecks) {
        const surfaces = await page.waitForFunction(() => {
          const first = performance.getEntriesByName('benchmark-controllable')[0].startTime;
          return ['props', 'actors'].every(group => Object.entries(window.surfaceDraws).some(([id, draw]) =>
            id.startsWith(group + '/') && draw.preview <= first + 20 && draw.full > first));
        }, null, {timeout: 90_000});
        await surfaces.dispose();
        assert.equal(surfaceRequests, 2, 'The lamp texture recovered after its first request failed');
        const { first, timeOrigin } = await page.evaluate(() => ({
          first: performance.getEntriesByName('benchmark-controllable')[0].startTime,
          timeOrigin: performance.timeOrigin,
        }));
        assert(surfaceStarts.length > 0 && surfaceStarts.every(start => start > timeOrigin + first),
          'Model surface details started after control');
        assert.equal(await page.evaluate(() => window.wholeAtlasUploads), 0,
          'Refinement reused the GPU storage filled in strips');
        assert.equal(await page.evaluate(() => document.querySelector('#world canvas').getContext('webgl2').getError()), 0);
        console.log(JSON.stringify({ surfaceRegression: true, firstControlMs: first, surfaceRequests }));
      }
      if (assetChecks) {
        await page.waitForFunction(() => {
          const d = window.assetDraws;
          return d.trafficFull && d.remoteStudent && d.selectedCar && d.selectedCharacter &&
            d['heritage-facades'] && d['stari-grad-frontages'] && d['paving-normal'];
        }, null, {timeout:60_000}).catch(async error => {
          const draws = await page.evaluate(() => window.assetDraws);
          throw new Error(JSON.stringify({ draws, diagnostics }), { cause:error });
        });
        const { draws, first, timeOrigin, requests } = await page.evaluate(() => ({
          draws:window.assetDraws, timeOrigin:performance.timeOrigin, first:performance.getEntriesByName('benchmark-controllable')[0].startTime,
          requests:performance.getEntriesByType('resource').map(({name, startTime, responseEnd}) =>
            ({path:new URL(name).pathname, startTime, responseEnd})),
        }));
        assert(draws.fountainPlaced <= first, 'The original fountain was placed before control');
        assert(draws['heritage-facades.preview'] <= first, 'First controllable frame used a textured facade preview');
        assert(draws['paving-normal.preview'] <= first && draws['paving-normal'] > first,
          'The first frame used the reduced paving normal, then the original drew after control');
        assert(draws.trafficPlaceholder < draws.trafficFull, 'Traffic was visible before its original model arrived');
        assert(draws['stari-grad-frontages.preview'] < draws['stari-grad-frontages'], 'Survey facades switched to full detail');
        assert.equal(trafficRequests, 2, 'Both cars shared one model request and its single retry');
        assert.equal(photoRequests, 2, 'A failed photo kept the preview and then recovered');
        assert.equal(await page.evaluate(() => document.querySelector('#world canvas').getContext('webgl2').getError()),
          0, 'The progressive uploads produced no WebGL errors');
        assert(surveyRequest?.timing().startTime > timeOrigin + first, 'The photo worker fetched the full survey after control');
        for (const path of ['/models/traffic/astra-gtc.glb.gz', '/models/people/student.glb.gz']) {
          assert(requests.some(request => request.path.endsWith(path) && request.startTime > first), path + ' streamed after control');
          assert(!requests.some(request => request.path.endsWith(path) && request.startTime <= first), path + ' started too early');
        }
        for (const path of ['/models/people/caci.glb.gz', '/models/zastava-750-fica.glb.gz']) {
          assert(requests.some(request => request.path.endsWith(path) && request.responseEnd < first), path + ' blocked first control');
        }
        assert(!requests.some(request => /stojadin|punto-gt|\/models\/traffic\/(?!astra)/.test(request.path)),
          'Unseen variants stayed unloaded');
        if (!firstRun) assert(!requests.some(request => /miki\.glb|yugo-koral/.test(request.path)),
          'Saved non-default player skipped default previews');
        console.log(JSON.stringify({ assetRegression: true, firstRun, draws, firstControlMs:first, trafficRequests, photoRequests }));
      }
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
      if (resetModel) assert.equal(modelRequests, 2, 'Interrupted model was retried once');
      if (resetHome) assert.equal(homeRequests, 2, 'The failed spawn tile loaded on retry');
      assert.deepEqual(errors, []);

      const result = await page.evaluate(({diagnostics, waterfall, acceptedAt}) => {
        const mark = name => Math.round(performance.getEntriesByName('benchmark-' + name)[0].startTime);
        const controllableMs = performance.getEntriesByName('benchmark-controllable')[0].startTime;
        const resources = performance.getEntriesByType('resource').filter(resource => resource.responseEnd <= controllableMs);
        const gl = document.querySelector('#world canvas').getContext('webgl2');
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        return { controllableMs: Math.round(controllableMs), firstDrawMs: mark('first-draw'),
          firstInputMs: mark('first-input'), firstForwardMs: Math.round(acceptedAt - performance.timeOrigin),
          completedBytes: resources.reduce((bytes, resource) => bytes + resource.encodedBodySize, 0),
          ...(diagnostics && {largest: resources.toSorted((a, b) => b.encodedBodySize - a.encodedBodySize)
            .slice(0, 18).map(resource => [new URL(resource.name).pathname, resource.encodedBodySize, Math.round(resource.responseEnd)])}),
          ...(waterfall && {waterfall: resources.map(resource => [new URL(resource.name).pathname,
            resource.encodedBodySize, Math.round(resource.startTime), Math.round(resource.responseEnd)])}),
          completedTiles: resources.filter(resource => /\/data\/city\/-?\d+_-?\d+\.json$/.test(resource.name)).length,
          gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unreported',
          pixels: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        };
      }, {diagnostics:Boolean(process.env.STARTUP_PROFILE), waterfall, acceptedAt});
      runs.push(result.controllableMs);
      console.log(JSON.stringify({run: run + 1, browser: browser.version(), constrained, firstRun, ...result}));
    } finally {
      clearInterval(timer);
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
