import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { courierPickup, courierHandoff } from '../src/shared-places.js';
import { createRouteFinder } from '../src/navigation-route.js';
import { makeDriveState, motionStep, packDrive, simulateDrive } from '../src/multiplayer-motion.js';
import { angleDelta } from '../src/driving.js';
import { vehicleSpecs } from '../src/vehicles.js';
import { createCityCollision } from '../server/multiplayer/map.js';
import { sampleResidentialRoute } from './scenery-samples.mjs';

// Drive the production client with passenger snapshots or active keyboard input.
const roadFile = new URL('../public/data/city/navigation-roads.json.gz', import.meta.url);
const roadGraph = JSON.parse(gunzipSync(await readFile(roadFile)));
const findRoute = createRouteFinder(roadGraph);
const approaches = [[[-1210,316],[-1530,91]], [[-1540,94],[-1210,330]]];
const fullRoute = process.env.FULL_ROUTE === '1';
const activeDriver = process.env.ACTIVE_DRIVER === '1';
const borcaDrive = activeDriver && process.env.CITY_ROUTE === 'borca';
const coldDrive = process.env.COLD_DRIVE === '1';
const constrained = process.env.CONSTRAINED === '1';
if (coldDrive) assert(activeDriver && constrained, 'COLD_DRIVE requires ACTIVE_DRIVER=1 and CONSTRAINED=1');
const activeDuration = borcaDrive ? 110_000 : 38_000;
const activeStart = 25;
const screenshot = process.env.ROUTE_SCREENSHOT ?? process.env.PILOT_SCREENSHOT;
const districtRoutes = {
  borca:{name:'Zrenjaninski put through Borča',points:[[44.5,-8144.2],[-572.2,-9445]],streets:['Zrenjaninski put']},
  vracar:{name:'Slavija to Vračar',points:[[460,1720],[1660,2070]],streets:['Trg Slavija','Makenzijeva']},
  novi:{name:'Novi Beograd blocks',points:[[-3800,400],[-2950,-530]],streets:['Bulevar umetnosti','Trešnjinog cveta']},
  zemun:{name:'Zemun old town',points:[[-4090,-2650],[-3610,-3500]],streets:['Gundulićeva','Zmaj Jovina']},
  'zemun-shops':{name:'Zemun retail frontage',points:[[-3648,-3237.5],[-3578,-3249.8]],streets:['Karamatina']},
  'zemun-glavna':{name:'Glavna in Zemun',points:[[-3538,-2760.5],[-3691.5,-3006]],streets:['Glavna']},
  mladenovac:{name:'Mladenovac town centre',points:[[18390,41430],[18950,42500]],streets:['Kralja Petra prvog','Nikole Pašića']},
  'mladenovac-main':{name:'Kralja Petra prvog in Mladenovac',points:[[18440,41710],[18728,42262]],
    streets:['Kralja Petra prvog','Nikole Pašića','Kosmajska']},
  'obrenovac-main':{name:'Miloša Obrenovića in Obrenovac',points:[[-19695,18002],[-20285,18289]],
    streets:['Miloša Obrenovića']},
  'surcin-main':{name:'Vojvođanska in Surčin',points:[[-14260,2800],[-13246,2587]],streets:['Vojvođanska']},
  tasmajdan:{name:'Tašmajdan',points:[[766,884],[1022,993]],streets:['Bulevar kralja Aleksandra']},
  palace:{name:'Beograđanka approach',points:[[583,1274],[420,1110]],streets:['Kralja Milana']},
  rudo:{name:'Rudo from Konjarnik',points:[[4095,3850],[4500,3800]],streets:['Blagajska']},
  woodland:{name:'Put za Koloniju woodland',points:[[2338.1,16839.9],[1761.9,17435.4]],
    streets:['Put za Koloniju'],captureMeters:100},
  mostanica:{name:'Mala Moštanica woodland',points:[[-12880,18291.5],[-13210.4,17531.8]],
    streets:['Palih boraca Male Moštanice'],captureMeters:160},
  fields:{name:'Fields at Manastir Fenek',points:[[-17675.6,8491.7],[-16845.8,8308.1]],
    streets:['Manastir Fenek'],captureMeters:310},
};
const sample = process.env.SCENERY_SAMPLE;
assert(!(sample && (process.env.CITY_ROUTE || fullRoute)),'Choose one district, scenery sample or FULL_ROUTE');
const district = sample ? sampleResidentialRoute(sample,roadGraph) : districtRoutes[process.env.CITY_ROUTE];
if (sample) console.log(JSON.stringify({sample,...district}));
if (process.env.CITY_ROUTE) assert(district && !fullRoute,'Choose one district replay or FULL_ROUTE');
if (activeDriver) assert((!district || borcaDrive) && !fullRoute && !screenshot, 'The active driver supports Ušće or CITY_ROUTE=borca');
const checkpoints = district?.streets ?? (activeDriver ? ['Bulevar Nikole Tesle'] : ['Bulevar Nikole Tesle','Bulevar Mihajla Pupina']);
const speed = fullRoute || district ? 25 : 15;
const trips = fullRoute ? [[courierPickup,courierHandoff]] : (district ? [district.points] : activeDriver ? [[[-1479,305],[-1560,35]]] : approaches).map(pair => pair.map(([x,z]) => ({x,z})));
const routes = trips.map(([a,b]) => {
  const { path, streets } = findRoute(a,b);
  assert(checkpoints.every(name=>streets.includes(name)));
  const legs = [];
  let length = 0;
  path.slice(1).forEach(([x,z],i) => {
    const [left, top] = path[i];
    const dx = x-left, dz = z-top, span = Math.hypot(dx,dz);
    legs.push({ left, top, dx, dz, span, start:length, h:Math.atan2(dx,dz) });
    length += span;
  });
  return { length, nearest(x, z) {
    let nearest = Infinity, meters = 0;
    for (const leg of legs) {
      const t = Math.min(1, Math.max(0, ((x - leg.left) * leg.dx + (z - leg.top) * leg.dz) / leg.span ** 2));
      const gap = Math.hypot(x - leg.left - t * leg.dx, z - leg.top - t * leg.dz);
      if (gap < nearest) {
        nearest = gap;
        meters = leg.start + t * leg.span;
      }
    }
    return meters;
  }, at(distance) {
    const s = Math.min(length, Math.max(0,distance));
    const leg = legs.find(leg => leg.start+leg.span >= s) ?? legs.at(-1);
    const t = (s-leg.start)/leg.span;
    return { x:leg.left+t*leg.dx, z:leg.top+t*leg.dz, h:leg.h };
  }};
});
const stream = process.env.STREAM_ROUTE === '1';
const observeTileDraws = stream || borcaDrive || process.env.VERIFY_TILE_DRAWS === '1';
if (stream) assert(fullRoute,'STREAM_ROUTE uses the first 3 km of FULL_ROUTE');
const mobile = process.env.PROFILE === 'mobile';
const trafficMap = activeDriver && createCityCollision();
const start = routes[0].at(activeStart);
const driver = { x:start.x, z:start.z, heading:start.h };
const driverState = makeDriveState();
const inputs = { throttle:0, steering:0 };
const held = new Set();
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH,
  args:process.platform === 'darwin' ? ['--use-angle=metal'] : []});
try {
  const page = await browser.newPage({ viewport:mobile ? {width:390,height:844} : {width:1440,height:900},
    deviceScaleFactor:mobile ? 3 : 1, hasTouch:mobile, isMobile:mobile });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (/Could not prepare city tile|Ušće street detail unavailable|Shader Error|CONTEXT_LOST_WEBGL/.test(message.text())) {
      errors.push(message.text());
    }
  });
  const daylight = process.env.SCENERY_DAYLIGHT === '1';
  const epoch = new Date(daylight ? '2026-07-01T10:00:00Z' : '2026-11-27T21:00:00Z');
  await page.addInitScript(time => { Date.now = () => time; }, +epoch);
  await page.addInitScript(() => {
    localStorage.setItem('belgrade-drive.player-profile', JSON.stringify({name:'Replay',character:'miki',carModel:'yugo'}));
    performance.setResourceTimingBufferSize(3000);
    const nativeFrame = requestAnimationFrame;
    const nativeDraw = WebGL2RenderingContext.prototype.drawElements;
    let drawing = false;
    let drawCallback;
    const renderCpu = window.replayRenderCpu = [];
    WebGL2RenderingContext.prototype.drawElements = function(...args) {
      drawing = true;
      return nativeDraw.apply(this, args);
    };
    window.requestAnimationFrame = callback => nativeFrame.call(window, now => {
      drawing = false;
      const start = performance.now();
      if (callback === drawCallback && window.replayTimedDraw) window.replayTimedDraw(callback, now);
      else callback(now);
      if (drawing) {
        drawCallback = callback;
        renderCpu.push([now, performance.now() - start]);
      }
    });
    const observer = new MutationObserver(()=>{
      const loading = document.getElementById('loading'), game = document.getElementById('game');
      if (!loading?.hidden || !game || game.classList.contains('city-pending')) return;
      performance.mark('courier-ready');
      observer.disconnect();
    });
    observer.observe(document,{subtree:true,attributes:true,attributeFilter:['class','hidden']});
  });
  if (process.env.CPU_PROFILE) await page.addInitScript(() => {
    const calls = window.replayGLStalls = [];
    const gl = WebGL2RenderingContext.prototype;
    for (const name of ['getProgramParameter','getProgramInfoLog','getShaderInfoLog','getUniformLocation',
      'getActiveUniform','getAttribLocation','texSubImage2D','texImage2D','generateMipmap','bufferData']) {
      const native = gl[name];
      gl[name] = function(...args) {
        const start = performance.now();
        const value = native.apply(this,args);
        const ms = performance.now()-start;
        if (ms>6) {
          const source = name==='texSubImage2D' && args.at(-1);
          calls.push({name,start,ms,texture:source?.src || undefined,width:source?.width,height:source?.height});
        }
        return value;
      };
    }
  });
  if (observeTileDraws) await page.addInitScript(() => {
    const draws = window.replayTileDraws = new Map();
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe', ({detail: scene}) => {
      if (!scene.isScene) return;
      scene.addEventListener('childadded', ({child}) => {
        const match = /^Belgrade tile (-?\d+_-?\d+)$/.exec(child.name);
        if (!match) return;
        const meshes = child.children.filter(object => object.isMesh);
        // Restore the original render hooks as soon as any mesh in this tile is drawn.
        const original = meshes.map(mesh => mesh.onAfterRender);
        meshes.forEach((mesh, index) => {
          mesh.onAfterRender = function(...args) {
            if (!draws.has(match[1])) draws.set(match[1], performance.now());
            meshes.forEach((entry, i) => { entry.onAfterRender = original[i]; });
            original[index].apply(this, args);
          };
        });
      });
    });
  });
  if (fullRoute) await page.addInitScript(() => {
    const counts = {Buffer:0,Texture:0};
    window.replayResources = counts;
    for (const type of Object.keys(counts)) {
      for (const action of ['create','delete']) {
        const proto = WebGL2RenderingContext.prototype;
        const name = action+type, native = proto[name];
        proto[name] = function(...args) {
          const result = native.apply(this,args);
          if (action==='create' ? result : args[0]) counts[type] += action==='create' ? 1 : -1;
          return result;
        };
      }
    }
  });
  await page.route('**/api.open-meteo.com/**', route => route.fulfill({json:{current:{
    time:+epoch/1000, temperature_2m:8, weather_code:daylight ? 0 : 65, cloud_cover:daylight ? 16 : 100, rain:daylight ? 0 : 3,
    showers:0, snowfall:0, wind_speed_10m:10, wind_direction_10m:130,
  }}}));
  await page.route('**/api/{transit,flights,city-events,politics,weather-bulletin}*', route => route.fulfill({status:503,body:''}));
  let leg = 0, started, timer, parkedMeters = 0, captureTarget, capturePosition;
  const drive = packDrive({...makeDriveState(),speed});
  await page.routeWebSocket(/\/(?:city-ws|api\/ws)$/, socket => {
    let ack = 0;
    const connectedAt = performance.now();
    function send(welcome) {
      const now = performance.now();
      const tick = Math.floor((now - connectedAt) / (motionStep * 1000));
      const meters = started ? (now-started)*speed/1000 : parkedMeters;
      const pos = activeDriver ? { x:driver.x, z:driver.z, h:driver.heading } : routes[leg].at(meters);
      if (capturePosition) [pos.x,pos.z] = capturePosition;
      if (captureTarget) pos.h = Math.atan2(captureTarget[0]-pos.x,captureTarget[1]-pos.z);
      const currentSpeed = activeDriver ? driverState.speed : started ? speed : 0;
      const own = {...pos,car:2,owned:2,role:activeDriver ? 'driver' : 'passenger',model:'yugo',garageModel:'yugo',ack,speed:currentSpeed,vx:0,vz:0,drive:activeDriver ? packDrive(driverState) : drive};
      const lead = routes[leg].at((activeDriver ? routes[leg].nearest(pos.x, pos.z) : meters)+32);
      if (activeDriver) {
        lead.x += 3.6 * Math.cos(lead.h);
        lead.z -= 3.6 * Math.sin(lead.h);
      }
      socket.send(JSON.stringify(welcome ? {t:'welcome',id:1,resume:'bench',own,names:[[1,'Replay',0,true,'miki']]} :
        {t:'state',own,players:[],cars:[[2,pos.x,pos.z,pos.h,currentSpeed,'yugo',0,1,1,null],
          [-2,lead.x,lead.z,lead.h,currentSpeed,'golf6',0,0,0,null]],tick}));
    }
    socket.onMessage(raw => {
      const msg = JSON.parse(raw);
      if (msg.t === 'hello') {
        send(true);
        timer = setInterval(() => send(false), 1000/15);
      }
      if (msg.t === 'input') {
        ack = msg.input[0];
        if (activeDriver) {
          inputs.throttle += Number(msg.input[1] > 0);
          inputs.steering += Number(msg.input[2] !== 0);
          simulateDrive(driver, driverState, msg.input, trafficMap.collide, vehicleSpecs('yugo').drive);
        }
      }
    });
    socket.onClose(() => clearInterval(timer));
  });
  try {
    async function throttleDevice() {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:50,
        downloadThroughput:1250000,uploadThroughput:250000});
    }
    if (coldDrive) await throttleDevice();
    await page.goto(process.env.GAME_URL ?? 'http://127.0.0.1:4173');
    await page.waitForSelector('#game:not(.city-pending)',{timeout:90000});
    await page.locator('#loading').waitFor({state:'hidden',timeout:90000});
    const readyMs = Math.round(await page.evaluate(()=>performance.getEntriesByName('courier-ready')[0].startTime));
    if (!coldDrive) {
      await page.waitForFunction(() => document.getElementById('weather').textContent.includes('8°'),null,{timeout:45000});
      if (constrained) await throttleDevice();
    }
    async function hold(key, down) {
      if (down && !held.has(key)) {
        await page.keyboard.down(key);
        held.add(key);
      } else if (!down && held.has(key)) {
        await page.keyboard.up(key);
        held.delete(key);
      }
    }
    async function steer(route) {
      while (started && performance.now() - started < activeDuration + 200) {
        const distance = route.nearest(driver.x, driver.z);
        const target = route.at(distance + 7 + driverState.speed * .6);
        const headingError = angleDelta(Math.atan2(target.x - driver.x, target.z - driver.z), driver.heading);
        const speedLimit = Math.abs(headingError) > .21 ? 5 : borcaDrive ? 16 : 9;
        await hold('KeyA', headingError > .05);
        await hold('KeyD', headingError < -.05);
        await hold('KeyW', distance < route.length - 7 && driverState.speed < speedLimit);
        await new Promise(resolve => setTimeout(resolve, 70));
      }
      for (const key of [...held]) await hold(key, false);
    }
    const display = await page.evaluate(() => {
      const gl = document.querySelector('#world canvas').getContext('webgl2');
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      return {gpu:debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'unreported',
        pixels:[gl.drawingBufferWidth,gl.drawingBufferHeight]};
    });
    if (process.env.GPU_TIMING === '1') await page.evaluate(() => {
      const gl = document.querySelector('#world canvas').getContext('webgl2');
      const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      if (!timer) return;
      const samples = window.replayGpu = [];
      const pending = [];
      let nextSample = 0;
      window.replayTimedDraw = (callback, now) => {
        if (now < nextSample) return callback(now);
        nextSample = now + 200;
        // Read completed GPU work only. A clock discontinuity invalidates the outstanding samples.
        const disjoint = gl.getParameter(timer.GPU_DISJOINT_EXT);
        while (pending.length && (disjoint || gl.getQueryParameter(pending[0].query, gl.QUERY_RESULT_AVAILABLE))) {
          const { at, query } = pending.shift();
          if (!disjoint) samples.push([at, gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6]);
          gl.deleteQuery(query);
        }
        const query = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
        try { callback(now); }
        finally {
          gl.endQuery(timer.TIME_ELAPSED_EXT);
          pending.push({ at: now, query });
        }
      };
    });
    const captureOnly = Boolean(screenshot && process.env.CAPTURE_ONLY);
    for (const [index,route] of (captureOnly ? [] : routes).entries()) {
      leg = index;
      started = undefined;
      if (!activeDriver) await page.waitForTimeout(2200);
      let profiler, navigationStart;
      if (process.env.CPU_PROFILE) {
        profiler = await page.context().newCDPSession(page);
        await profiler.send('Performance.enable');
        navigationStart = (await profiler.send('Performance.getMetrics')).metrics.find(m=>m.name==='NavigationStart').value;
        await profiler.send('Profiler.enable');
        await profiler.send('Profiler.start');
      }
      started = performance.now();
      const routeMeters = stream ? 3000 : route.length;
      const steering = activeDriver && steer(route);
      const result = await page.evaluate(duration => new Promise(resolve => {
        let first, last;
        const frames = [], stalls = [];
        const streets = new Set();
        const street = document.getElementById('street');
        function sample(now) {
          first ??= now;
          if (!(frames.length % 30)) streets.add(street.textContent);
          if (last !== undefined) {
            frames.push(now-last);
            if (now-last>50) {
              const recentTiles = performance.getEntriesByType('resource').filter(r =>
                r.name.includes('/data/city/') && r.responseEnd >= last-25 && r.responseEnd <= now);
              stalls.push({start:last,ms:+(now-last).toFixed(1),street:street.textContent,
                recentTiles:recentTiles.map(r=>new URL(r.name).pathname.split('/').at(-1))});
            }
          }
          last = now;
          if (now-first < duration) return requestAnimationFrame(sample);
          const sorted = frames.toSorted((a,b) => a-b);
          const percentile = (samples, p) => +samples[Math.ceil(p*samples.length)-1]?.toFixed(1);
          const pct = p => percentile(sorted, p);
          const renderCpu = window.replayRenderCpu.filter(([at]) => at >= first && at <= now)
            .map(([, ms]) => ms).sort((a,b) => a-b);
          const gpu = window.replayGpu?.filter(([at]) => at >= first && at <= now)
            .map(([, ms]) => ms).sort((a,b) => a-b);
          const resources = performance.getEntriesByType('resource');
          const fetchedTiles = resources.filter(r => r.startTime >= first)
            .map(r => /\/data\/city\/(-?\d+_-?\d+)\.json$/.exec(r.name)?.[1]).filter(Boolean);
          const drawnTiles = window.replayTileDraws && fetchedTiles.filter(key => window.replayTileDraws.get(key) >= first);
          const longFrames = performance.getEntriesByType('long-animation-frame')
            .filter(f=>f.startTime>=first).sort((a,b)=>b.duration-a.duration).slice(0,3);
          const blocking = longFrames.map(f=>({start:f.startTime,ms:Math.round(f.duration),scripts:f.scripts
            .filter(s=>s.duration>15).map(s=>({fn:s.sourceFunctionName,invoker:s.invoker,ms:Math.round(s.duration)}))}));
          resolve({frames:frames.length,fps:+(1000*frames.length/(now-first)).toFixed(1),
            p95Ms:pct(.95),p99Ms:pct(.99),maxMs:pct(1),over50ms:frames.filter(t=>t>50).length,
            renderCpuP50Ms:percentile(renderCpu,.5),renderCpuP95Ms:percentile(renderCpu,.95),renderCpuSamples:renderCpu.length,
            ...(gpu && {gpuP50Ms:percentile(gpu,.5),gpuP95Ms:percentile(gpu,.95),gpuSamples:gpu.length}),
            streamedTiles:fetchedTiles.length, ...(drawnTiles && {drawnStreamedTiles:drawnTiles}),
            blocking,worstStalls:stalls.sort((a,b)=>b.ms-a.ms),streets:[...streets],
            heapMB:Math.round(performance.memory.usedJSHeapSize/1048576),
            transferredBytes:resources.filter(r=>r.startTime>=first).reduce((sum,r)=>sum+r.transferSize,0),
            pilotBytes:resources.filter(r=>r.name.includes('/usce/')).reduce((sum,r)=>sum+r.encodedBodySize,0),
            pilotChunks:resources.filter(r=>r.name.includes('/usce/')).length});
        }
        requestAnimationFrame(sample);
      }), activeDriver ? activeDuration : routeMeters/speed*1000);
      if (steering) {
        await steering;
      }
      if (profiler) {
        const {profile} = await profiler.send('Profiler.stop');
        const glStalls = await page.evaluate(()=>window.replayGLStalls);
        await writeFile(process.env.CPU_PROFILE+'.'+index+'.json',JSON.stringify({profile,navigationStart,result,glStalls}));
        await profiler.detach();
      }
      assert(result.frames>60);
      console.log(JSON.stringify({browser:browser.version(),profile:mobile?'phone viewport':'desktop',
        ...display,readyMs,constrained,coldDrive,approach:district?.name ?? (fullRoute?'Dorćol to Zemun':index?'from Zemun':'from bridge'),meters:Math.round(activeDriver ? route.nearest(driver.x, driver.z) - activeStart : routeMeters),
        ...(activeDriver && { driver:inputs, finish:[driver.x, driver.z] }), ...result}));
      if (activeDriver) {
        assert(inputs.throttle > 100 && inputs.steering > 20, 'The production client sent throttle and steering');
        assert(route.nearest(driver.x, driver.z) - activeStart >= 160, 'The keyboard-driven car covered at least 160 m');
      }
      if (borcaDrive) {
        assert(driver.z < -9216, 'Keyboard driving crossed the northern tile boundary in Borča');
        assert(result.drawnStreamedTiles.includes('-1_-7'), 'The newly entered destination tile reached the renderer');
      }
      assert(checkpoints.every(name=>result.streets.includes(name)), 'Rendered drive missed a mapped checkpoint');
      if (observeTileDraws) assert(result.drawnStreamedTiles.length > 0, 'No newly fetched city tile was drawn on the route');
      if (process.env.MAX_FRAME_MS) assert(result.maxMs<=Number(process.env.MAX_FRAME_MS),
        `Slowest frame was ${result.maxMs} ms (budget ${process.env.MAX_FRAME_MS} ms)`);
    }
    if (fullRoute && !stream) {
      const cdp = await page.context().newCDPSession(page);
      const samples = [];
      started = undefined;
      // Same position after each eviction. GPU counts detect leaked WebGL objects independently of JS GC.
      for (let cycle=0; cycle<3; cycle++) {
        for (const meters of [2670,2190]) {
          parkedMeters = meters;
          await page.waitForTimeout(2500);
        }
        await cdp.send('HeapProfiler.collectGarbage');
        const {usedSize} = await cdp.send('Runtime.getHeapUsage');
        const counts = await page.evaluate(() => window.replayResources);
        assert(counts.Buffer>0 && counts.Texture>0);
        samples.push({...counts,jsHeapMB:+(usedSize/1048576).toFixed(1)});
      }
      console.log(JSON.stringify({residencyCycles:samples}));
    }
    if (process.env.EXPECT_PILOT) {
      const loaded = await page.evaluate(() => performance.getEntriesByType('resource')
        .filter(r=>r.name.includes('/usce/') && r.responseStatus===200 && r.encodedBodySize>0).map(r=>r.name));
      assert.equal(new Set(loaded).size,3);
    }
    if (screenshot) {
      leg = 0;
      parkedMeters = Number(process.env.CAPTURE_METERS ?? district?.captureMeters ?? 140);
      if (process.env.CAPTURE_POSITION) {
        assert(captureOnly && process.env.CAPTURE_TARGET,'A fixed capture position requires CAPTURE_ONLY and CAPTURE_TARGET');
        capturePosition = process.env.CAPTURE_POSITION.split(',').map(Number);
        assert(capturePosition.length===2 && capturePosition.every(Number.isFinite),'CAPTURE_POSITION is x,z');
      }
      if (process.env.CAPTURE_TARGET) {
        captureTarget = process.env.CAPTURE_TARGET.split(',').map(Number);
        assert(captureTarget.length===2 && captureTarget.every(Number.isFinite),'CAPTURE_TARGET is x,z');
      }
      started = undefined;
      await page.locator('#city-mode').dispatchEvent('click');
      await page.waitForTimeout(2500);
      if (process.env.CLEAN_VIEW === '1') {
        await page.addStyleTag({content:'#game > :not(#world):not(.vignette) { visibility: hidden !important; }'});
      }
      if (process.env.CAPTURE_TILT) {
        const {width,height} = page.viewportSize();
        const x = width*.43, y = height*.33;
        await page.mouse.move(x,y);
        await page.mouse.down();
        await page.mouse.move(x,y+Number(process.env.CAPTURE_TILT));
        await page.mouse.up();
        await page.waitForTimeout(250);
      }
      const stops = process.env.CAPTURE_STOPS?.split(',').map(Number);
      if (stops) {
        assert(captureOnly && district && !captureTarget && !capturePosition, 'CAPTURE_STOPS needs a district replay');
        for (const meters of stops) {
          assert(meters >= 0 && meters < routes[0].length, 'Capture each stop within the replay');
          parkedMeters = meters;
          await page.waitForTimeout(1500);
          await page.screenshot({path:screenshot.replace(/(\.[^.]+)$/, `-${meters}$1`)});
        }
      } else await page.screenshot({path:screenshot});
      if (!fullRoute && !district) {
        leg = 1;
        parkedMeters = 158;
        await page.waitForTimeout(2500);
        const stopsView = screenshot.replace(/(\.[^.]+)$/, '-stops$1');
        await page.screenshot({path:stopsView});
      }
    }
    assert.deepEqual(errors,[]);
  } finally { clearInterval(timer); }
} finally { await browser.close(); }
