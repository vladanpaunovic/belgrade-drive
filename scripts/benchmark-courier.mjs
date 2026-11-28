import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { chromiumTestArgs } from './browser-playback.mjs';
import { courierPickup, courierHandoff } from '../src/shared-places.js';
import { createRouteFinder } from '../src/navigation-route.js';
import { makeDriveState, motionStep, packDrive, simulateDrive } from '../src/multiplayer-motion.js';
import { angleDelta } from '../src/driving.js';
import { vehicleSpecs } from '../src/vehicles.js';
import { createCityCollision } from '../server/multiplayer/map.js';
import { sampleResidentialRoute } from './scenery-samples.mjs';
import { rasterSample } from '../src/city-tile-data.js';

// Drive the production client with passenger snapshots or active keyboard input.
const roadFile = new URL('../public/data/city/navigation-roads.json.gz', import.meta.url);
const roadGraph = JSON.parse(gunzipSync(await readFile(roadFile)));
const findRoute = createRouteFinder(roadGraph);
const approaches = [[[-1210,316],[-1530,91]], [[-1540,94],[-1210,330]]];
const fullRoute = process.env.FULL_ROUTE === '1';
const activeDriver = process.env.ACTIVE_DRIVER === '1';
const borcaDrive = activeDriver && process.env.CITY_ROUTE === 'borca';
const denseRoute = process.env.CITY_ROUTE === 'dense';
const denseDrive = activeDriver && denseRoute;
const coldDrive = process.env.COLD_DRIVE === '1';
const constrained = process.env.CONSTRAINED === '1';
const entryDrive = process.env.ENTRY_DRIVE === '1';
if (coldDrive) assert(activeDriver && constrained, 'COLD_DRIVE requires ACTIVE_DRIVER=1 and CONSTRAINED=1');
if (entryDrive) assert(activeDriver, 'ENTRY_DRIVE requires ACTIVE_DRIVER=1');
const activeDuration = entryDrive ? 6500 : denseDrive ? 131_000 : borcaDrive ? 110_000 : 38_000;
const cpuProfile = process.env.CPU_PROFILE;
const chromeTrace = process.env.CHROME_TRACE;
const engineRetry = process.env.ENTRY_ENGINE_RETRY === '1';
if (chromeTrace) assert(entryDrive && cpuProfile, 'CHROME_TRACE requires a short entry CPU profile');
if (engineRetry) assert(entryDrive && cpuProfile, 'ENTRY_ENGINE_RETRY requires a short entry CPU profile');
const activeStart = 25;
const screenshot = process.env.ROUTE_SCREENSHOT ?? process.env.PILOT_SCREENSHOT;
const eyeLevel = process.env.CAPTURE_EYE_LEVEL === '1';
if (eyeLevel) assert(screenshot && process.env.CAPTURE_ONLY,'Use CAPTURE_EYE_LEVEL for stills');
const districtRoutes = {
  borca:{name:'Zrenjaninski put through Borča',points:[[44.5,-8144.2],[-572.2,-9445]],streets:['Zrenjaninski put']},
  dense:{name:'Tašmajdan to Đeram',points:[[590,755],[1951,1718]],streets:['Bulevar kralja Aleksandra']},
  vracar:{name:'Slavija to Vračar',points:[[460,1720],[1660,2070]],streets:['Trg Slavija','Makenzijeva']},
  novi:{name:'Novi Beograd blocks',points:[[-3800,400],[-2950,-530]],streets:['Bulevar umetnosti','Trešnjinog cveta']},
  zemun:{name:'Zemun old town',points:[[-4090,-2650],[-3610,-3500]],streets:['Gundulićeva','Zmaj Jovina']},
  'zemun-shops':{name:'Zemun retail frontage',points:[[-3648,-3237.5],[-3578,-3249.8]],streets:['Karamatina']},
  'zemun-glavna':{name:'Glavna in Zemun',points:[[-3538,-2760.5],[-3691.5,-3006]],streets:['Glavna']},
  mladenovac:{name:'Mladenovac town centre',points:[[18390,41430],[18950,42500]],streets:['Kralja Petra prvog','Nikole Pašića']},
  'mladenovac-main':{name:'Kralja Petra prvog in Mladenovac',points:[[18440,41710],[18728,42262]],
    streets:['Kralja Petra prvog','Nikole Pašića','Kosmajska']},
  'mladenovac-parking':{name:'Braće Badžak in Mladenovac',points:[[18201.6,41498.2],[18141.6,41430.2]],
    streets:['Braće Badžak'],captureMeters:6},
  'obrenovac-main':{name:'Miloša Obrenovića in Obrenovac',points:[[-19695,18002],[-20285,18289]],
    streets:['Miloša Obrenovića']},
  'obrenovac-petra':{name:'Kralja Petra prvog in Obrenovac',points:[[-19839,17815],[-19780,17991]],
    streets:['Kralja Petra prvog']},
  'surcin-main':{name:'Vojvođanska in Surčin',points:[[-14260,2800],[-13246,2587]],streets:['Vojvođanska']},
  tasmajdan:{name:'Tašmajdan',points:[[766,884],[1022,993]],streets:['Bulevar kralja Aleksandra']},
  palace:{name:'Beograđanka approach',points:[[583,1274],[420,1110]],streets:['Kralja Milana']},
  rudo:{name:'Rudo from Konjarnik',points:[[4095,3850],[4500,3800]],streets:['Blagajska']},
  'lane-jevrejska':{name:'Jevrejska in Dorćol',points:[[-69,-953],[-54,-1179]],streets:['Jevrejska']},
  'lane-spanskih':{name:'Španskih boraca in Novi Beograd',points:[[-3341,444],[-3235,514]],streets:['Španskih boraca']},
  'lane-antifasisticke':{name:'Antifašističke borbe in Novi Beograd',points:[[-2479.5,241.5],[-2422,149.5]],
    streets:['Antifašističke borbe']},
  'curb-konjarnik':{name:'Ustanička curb lane',points:[[3351,3694.5],[3099.5,3701.5]],streets:['Ustanička']},
  'curb-novi':{name:'Evropska curb lane',points:[[-6061.5,1371],[-5517,1056]],streets:['Evropska']},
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
if (activeDriver) assert((!district || borcaDrive || denseDrive) && !fullRoute && !screenshot,
  'The active driver supports Ušće, Borča and Tašmajdan to Đeram');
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
const observeTileDraws = stream || borcaDrive || denseRoute || process.env.VERIFY_TILE_DRAWS === '1';
if (stream) assert(fullRoute,'STREAM_ROUTE uses the first 3 km of FULL_ROUTE');
const mobile = process.env.PROFILE === 'mobile';
const trafficMap = activeDriver && createCityCollision();
const start = routes[0].at(activeStart);
const driver = { x:start.x, z:start.z, heading:start.h };
const driverState = makeDriveState();
const inputs = { throttle:0, steering:0 };
const held = new Set();
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH,
  args:chromiumTestArgs});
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
  if (eyeLevel) await page.addInitScript(() => {
    (window.__THREE_DEVTOOLS__ ??= new EventTarget()).addEventListener('observe', ({detail: renderer}) => {
      if (!renderer.isWebGLRenderer) return;
      const render = renderer.render;
      renderer.render = function(scene,camera) {
        const eye = window.replayEye;
        if (!eye || !camera.isPerspectiveCamera) return render.apply(this,arguments);
        const position = camera.position.clone(), rotation = camera.quaternion.clone();
        camera.position.set(eye.x,eye.y,eye.z);
        camera.lookAt(eye.x+10*Math.sin(eye.h),eye.y-.24,eye.z+10*Math.cos(eye.h));
        camera.updateMatrixWorld();
        try { return render.apply(this,arguments); }
        finally {
          camera.position.copy(position);
          camera.quaternion.copy(rotation);
          camera.updateMatrixWorld();
        }
      };
    });
  });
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
        renderCpu.push([now, performance.now() - start, start]);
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
  if (cpuProfile) await page.addInitScript(() => {
    const operations = window.replayRenderStalls = [];
    const calls = window.replayGLStalls = [];
    let stage, object, material;
    const objectLabel = () => object && {
      id: object.id, path: [object.name, object.parent?.name, object.parent?.parent?.name].filter(Boolean),
      geometry: object.geometry?.type, material: material?.name, type: material?.type, materialId: material?.id,
    };
    (window.__THREE_DEVTOOLS__ ??= new EventTarget()).addEventListener('observe', ({detail: renderer}) => {
      if (!renderer.isWebGLRenderer) return;
      const draw = renderer.renderBufferDirect;
      renderer.renderBufferDirect = function(camera, scene, geometry, mat, mesh, group) {
        object = mesh;
        material = mat;
        try { return draw.apply(this, arguments); }
        finally { object = material = undefined; }
      };
      for (const method of ['render', 'compile', 'initTexture', 'copyTextureToTexture', 'setRenderTarget']) {
        const native = renderer[method];
        renderer[method] = function(...args) {
          const previous = stage;
          const target = method === 'setRenderTarget' ? args[0] : this.getRenderTarget();
          stage = target ? target.depthTexture ? 'city' : 'offscreen' : 'screen';
          stage += `.${method}`;
          const start = performance.now();
          try { return native.apply(this, args); }
          finally {
            const ms = performance.now() - start;
            if (ms > 20) operations.push({stage, start, ms, label: args[0]?.name || args[0]?.type});
            stage = previous;
          }
        };
      }
    });
    const gl = WebGL2RenderingContext.prototype;
    const shaders = new WeakMap(), attached = new WeakMap(), programs = new WeakMap();
    for (const name of ['shaderSource', 'attachShader', 'linkProgram']) {
      const native = gl[name];
      gl[name] = function(program, value) {
        if (name === 'shaderSource') shaders.set(program, value);
        if (name === 'attachShader') {
          if (!attached.has(program)) attached.set(program, []);
          attached.get(program).push(shaders.get(value));
        }
        if (name === 'linkProgram') programs.set(program, {start:performance.now(), stage, shaders:attached.get(program)});
        return native.apply(this, arguments);
      };
    }
    for (const name of ['getProgramParameter','getProgramInfoLog','getShaderInfoLog','getUniformLocation',
      'getActiveUniform','getAttribLocation','useProgram','texSubImage2D','texImage2D',
      'texStorage2D','generateMipmap','bufferData','bufferSubData','blitFramebuffer','bindFramebuffer',
      'drawElements','drawElementsInstanced','drawArrays','drawArraysInstanced','flush','finish']) {
      const native = gl[name];
      gl[name] = function(...args) {
        const start = performance.now();
        const value = native.apply(this,args);
        const ms = performance.now()-start;
        if (ms>6) {
          const source = name.startsWith('tex') && args.at(-1);
          const program = programs.get(args[0]);
          calls.push({name,start,ms,stage,object:objectLabel(),query:name==='getProgramParameter' ? args[1] : undefined,
            texture:source?.src || undefined,width:source?.width,height:source?.height,stack:new Error().stack,
            linked:program && {start:program.start,stage:program.stage,
              defines:program.shaders?.[0]?.match(/^#define (?:SHADER_\w+|(?:USE|IS)_\w+).*$/gm)}});
        }
        return value;
      };
    }
  });
  if (entryDrive && cpuProfile) await page.addInitScript(() => {
    const audio = window.replayAudio = {contexts:[], resumes:[], synth:[], loops:[]};
    const Audio = window.AudioContext;
    window.AudioContext = new Proxy(Audio, {construct(target, args) {
      const start = performance.now();
      const context = new target(...args);
      audio.contexts.push({start, ms:performance.now() - start, state:context.state});
      return context;
    }});
    const resume = Audio.prototype.resume;
    Audio.prototype.resume = function() {
      const start = performance.now();
      const result = resume.call(this);
      audio.resumes.push({start, ms:performance.now() - start});
      return result;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      if (this.loop && this.buffer?.duration === 2 && this.buffer.sampleRate === 16000) audio.synth.push(performance.now());
      else if (this.loop) audio.loops.push({start:performance.now(), duration:this.buffer.duration});
      return start.apply(this, args);
    };
    window.addEventListener('keydown', event => {
      if (event.code === 'KeyW' && audio.firstThrottle === undefined) {
        audio.firstThrottle = performance.mark('courier-first-throttle').startTime;
      }
    }, {capture:true});
  });
  if (observeTileDraws) await page.addInitScript(watchDenseTile => {
    const draws = window.replayTileDraws = new Map();
    const details = window.replayDenseTile = {};
    const buffers = new WeakSet();
    if (watchDenseTile) {
      const gl = WebGL2RenderingContext.prototype;
      const upload = gl.bufferData;
      const uploads = details.uploads = {calls:0,bytes:0,totalCpuMs:0,maxCpuMs:0};
      gl.bufferData = function(target, data, usage) {
        if (!buffers.has(data)) return upload.apply(this, arguments);
        const start = performance.now();
        const result = upload.apply(this, arguments);
        const elapsed = performance.now()-start;
        uploads.calls++;
        uploads.bytes += data.byteLength;
        uploads.totalCpuMs += elapsed;
        uploads.maxCpuMs = Math.max(uploads.maxCpuMs,elapsed);
        return result;
      };
    }
    (window.__THREE_DEVTOOLS__ ??= new EventTarget()).addEventListener('observe', ({detail: scene}) => {
      if (!scene.isScene) return;
      scene.addEventListener('childadded', ({child}) => {
        const match = /^Belgrade tile (-?\d+_-?\d+)$/.exec(child.name);
        if (!match) return;
        const meshes = child.children.filter(object => object.isMesh);
        const original = meshes.map(mesh => mesh.onAfterRender);
        const dense = watchDenseTile && match[1] === '1_1';
        if (dense) for (const mesh of meshes) {
          if (mesh.isInstancedMesh) buffers.add(mesh.instanceMatrix.array);
          else {
            for (const attribute of Object.values(mesh.geometry.attributes)) buffers.add(attribute.array);
            if (mesh.geometry.index) buffers.add(mesh.geometry.index.array);
          }
        }
        const kindOf = mesh => !dense ? null : mesh.userData.streetCenter ? 'nearStreet' :
          mesh.geometry.hasAttribute('facadeStyle') ? 'facades' : null;
        meshes.forEach((mesh, index) => {
          mesh.onAfterRender = function(...args) {
            if (!draws.has(match[1])) {
              draws.set(match[1], performance.now());
              meshes.forEach((entry, i) => { if (!kindOf(entry)) entry.onAfterRender = original[i]; });
            }
            const kind = kindOf(mesh);
            if (kind) {
              const [renderer,,camera,geometry] = args;
              const center = mesh.userData.streetCenter;
              if (!details[kind] && (!center || Math.hypot(center[0]-camera.position.x,center[1]-camera.position.z)<250)) {
                const sample = details[kind] = {at:performance.now(),
                  meshTriangles:(geometry.index?.count ?? geometry.attributes.position.count)/3};
                queueMicrotask(() => {
                  sample.frameDrawCalls = renderer.info.render.calls;
                  sample.frameTriangles = renderer.info.render.triangles;
                });
                meshes.forEach((entry, i) => { if (kindOf(entry) === kind) entry.onAfterRender = original[i]; });
              }
            }
            original[index].apply(this, args);
          };
        });
      });
    });
  }, denseRoute);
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
  let engineWorkerRequests = 0;
  if (engineRetry) await page.route('**/assets/vehicle-engine-worker-*.js', route => ++engineWorkerRequests === 1
    ? route.fulfill({status:503, body:''}) : route.continue());
  let leg = 0, started, timer, parkedMeters = 0, captureTarget, capturePosition;
  let firstThrottleKey, firstForwardMs;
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
          if (entryDrive && msg.input[1] > 0) firstForwardMs ??= Math.round(performance.now() - firstThrottleKey);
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
    async function startProfiler() {
      const session = await page.context().newCDPSession(page);
      await session.send('Performance.enable');
      await session.send('Profiler.enable');
      await session.send('Profiler.start');
      return session;
    }
    if (coldDrive) await throttleDevice();
    const entryProfiler = entryDrive && cpuProfile && await startProfiler();
    const tracer = chromeTrace && await browser.newBrowserCDPSession();
    if (tracer) await tracer.send('Tracing.start', {transferMode:'ReturnAsStream',
      categories:'devtools.timeline,disabled-by-default-devtools.timeline,toplevel,blink.user_timing,cc,viz,gpu'});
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
        if (entryDrive && key === 'KeyW') firstThrottleKey ??= performance.now();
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
        const speedLimit = Math.abs(headingError) > .21 ? 5 : borcaDrive || denseDrive ? 16 : 9;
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
      if (cpuProfile) {
        profiler = entryProfiler || await startProfiler();
        navigationStart = (await profiler.send('Performance.getMetrics')).metrics.find(m=>m.name==='NavigationStart').value;
      }
      const routeMeters = stream ? 3000 : route.length;
      if (!entryDrive) started = performance.now();
      let steering = activeDriver && !entryDrive && steer(route);
      const replay = page.evaluate(duration => new Promise(resolve => {
        let first, last;
        const frames = [], stalls = [];
        const streets = new Set();
        const street = document.getElementById('street');
        function sample(now) {
          if (first === undefined) {
            first = now;
            window.replaySamplingStarted = true;
          }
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
            ...(window.replayDenseTile?.nearStreet && {denseTile:window.replayDenseTile}),
            blocking,worstStalls:stalls.sort((a,b)=>b.ms-a.ms),streets:[...streets],
            heapMB:Math.round(performance.memory.usedJSHeapSize/1048576),
            transferredBytes:resources.filter(r=>r.startTime>=first).reduce((sum,r)=>sum+r.transferSize,0),
            pilotBytes:resources.filter(r=>r.name.includes('/usce/')).reduce((sum,r)=>sum+r.encodedBodySize,0),
            pilotChunks:resources.filter(r=>r.name.includes('/usce/')).length});
        }
        requestAnimationFrame(sample);
      }), activeDriver ? activeDuration : routeMeters/speed*1000);
      if (entryDrive) {
        await page.waitForFunction(() => window.replaySamplingStarted);
        started = performance.now();
        steering = steer(route);
      }
      const result = await replay;
      if (steering) {
        await steering;
      }
      if (tracer) {
        const complete = new Promise(resolve => tracer.once('Tracing.tracingComplete', resolve));
        await tracer.send('Tracing.end');
        const {stream: handle} = await complete;
        const chunks = [];
        for (;;) {
          const {data, eof, base64Encoded} = await tracer.send('IO.read', {handle});
          chunks.push(Buffer.from(data, base64Encoded ? 'base64' : 'utf8'));
          if (eof) break;
        }
        await tracer.send('IO.close', {handle});
        await writeFile(chromeTrace, Buffer.concat(chunks));
      }
      if (profiler) {
        const {profile} = await profiler.send('Profiler.stop');
        const timings = await page.evaluate(() => ({glStalls:window.replayGLStalls, renderStalls:window.replayRenderStalls,
          audio:window.replayAudio,
          callbacks:window.replayRenderCpu.filter(([,ms]) => ms > 20)}));
        await writeFile(cpuProfile+'.'+index+'.json',JSON.stringify({profile,navigationStart,readyMs,firstForwardMs,result,...timings}));
        if (entryDrive) {
          assert.equal(timings.audio.synth.length, 6, 'All six engine loops started');
          assert(Number.isFinite(firstForwardMs), 'The first real throttle reached the room');
          if (engineRetry) assert.equal(engineWorkerRequests, 2, 'The engine recovered from the failed worker request');
        }
        await profiler.detach();
      }
      assert(result.frames>60);
      console.log(JSON.stringify({browser:browser.version(),profile:mobile?'phone viewport':'desktop',
        ...display,readyMs,constrained,coldDrive,approach:district?.name ?? (fullRoute?'Dorćol to Zemun':index?'from Zemun':'from bridge'),meters:Math.round(activeDriver ? route.nearest(driver.x, driver.z) - activeStart : routeMeters),
        ...(activeDriver && { driver:inputs, finish:[driver.x, driver.z] }), ...(entryDrive && { firstForwardMs }), ...result}));
      if (activeDriver) {
        assert(inputs.throttle > (entryDrive ? 10 : 100) && (entryDrive || inputs.steering > 20),
          'The production client sent the expected driving inputs');
        assert(route.nearest(driver.x, driver.z) - activeStart >= (entryDrive ? 10 : 160),
          'The keyboard-driven car advanced along the route');
      }
      if (borcaDrive && !entryDrive) {
        assert(driver.z < -9216, 'Keyboard driving crossed the northern tile boundary in Borča');
        assert(result.drawnStreamedTiles.includes('-1_-7'), 'The newly entered destination tile reached the renderer');
      }
      if (denseDrive && !entryDrive) {
        assert(driver.x > 1536 && driver.z > 1536, 'Keyboard driving entered tile 1_1');
        assert(result.drawnStreamedTiles.includes('1_1'), 'Tile 1_1 streamed and reached the renderer during driving');
        assert(result.denseTile?.nearStreet?.meshTriangles > 0, 'Nearby street geometry from tile 1_1 reached the renderer');
        assert(result.denseTile?.facades?.meshTriangles > 0, 'Façades from tile 1_1 reached the renderer');
        assert(result.denseTile.uploads.bytes > 0, 'Geometry from tile 1_1 was uploaded');
      }
      assert(checkpoints.every(name=>result.streets.includes(name)), 'Rendered drive missed a mapped checkpoint');
      if (observeTileDraws && !entryDrive) assert(result.drawnStreamedTiles.length > 0, 'No newly fetched city tile was drawn on the route');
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
    if (process.env.EXPECT_CORRIDOR_ATLAS) {
      const textures = await page.evaluate(() => performance.getEntriesByType('resource')
        .filter(r=>/\/(surcin|obrenovac)-panorama\.webp$/.test(r.name))
        .map(r=>({file:r.name.split('/').at(-1),status:r.responseStatus,bytes:r.encodedBodySize})));
      const expected = process.env.EXPECT_CORRIDOR_ATLAS;
      assert.deepEqual(textures.map(t=>t.file),expected==='none' ? [] : [expected+'-panorama.webp']);
      assert(textures.every(t=>t.status===200 && t.bytes>0));
      console.log(JSON.stringify({corridorTextures:textures}));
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
      const setEye = async () => {
        if (!eyeLevel) return;
        const {x:cx,z:cz,h:heading} = routes[leg].at(parkedMeters);
        const [px,pz] = capturePosition ?? [cx,cz];
        const h = captureTarget ? Math.atan2(captureTarget[0]-px,captureTarget[1]-pz) : heading;
        // Put the optical center just ahead of the replay car at a seated eye height.
        const x = px + 2.1*Math.sin(h)-.34*Math.cos(h);
        const z = pz + 2.1*Math.cos(h)+.34*Math.sin(h);
        const data = new URL('../public/data/city/',import.meta.url);
        const {tileSize,step} = JSON.parse(await readFile(new URL('manifest.json',data)));
        const i = Math.floor(x/tileSize), j = Math.floor(z/tileSize);
        const {height} = JSON.parse(await readFile(new URL(i+'_'+j+'.json',data)));
        const y = rasterSample(height,step,tileSize,i*tileSize,j*tileSize)(x,z)+.168+1.36;
        await page.evaluate(pose => { window.replayEye = pose; },{x,y,z,h});
      };
      started = undefined;
      await page.locator('#city-mode').dispatchEvent('click');
      await setEye();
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
          await setEye();
          await page.waitForTimeout(1500);
          await page.screenshot({path:screenshot.replace(/(\.[^.]+)$/, `-${meters}$1`)});
        }
      } else await page.screenshot({path:screenshot});
      if (denseRoute) console.log(JSON.stringify({denseTile:await page.evaluate(()=>window.replayDenseTile)}));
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
