import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildGarageCar } from './garage-car.js';
import { makeDriveState, motionStep, simulateDrive } from './multiplayer-motion.js';
import { createVehicleEngine } from './vehicle-engine.js';
import { garage, vehicleSpecs } from './vehicles.js';

function createStage(canvas, assets) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setSize(canvas.width, canvas.height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, .035, .1, 60).texture;
  scene.environmentIntensity = .85;
  room.dispose();
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(23, canvas.width / canvas.height, .1, 30);
  scene.add(new THREE.HemisphereLight('#ecefe7', '#8b7261', .95));
  const key = new THREE.DirectionalLight('#fff0dc', 2.28);
  key.position.set(3.6, 6, 4.5);
  key.castShadow = true;
  key.shadow.bias = -.001;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -3.3, right: 3.3, top: 3.3, bottom: -3.3, far: 16 });
  key.shadow.camera.updateProjectionMatrix();
  const rim = new THREE.DirectionalLight('#c4e3fa', 1.15);
  rim.position.set(-4, 3, -2);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: .34 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -.009;
  ground.receiveShadow = true;
  scene.add(key, rim, ground);
  const cars = new Map();

  return (model, rear, paint) => {
    const variant = `${model}:${paint ?? ''}`;
    if (!cars.has(variant)) {
      const { car } = buildGarageCar(assets, model, paint);
      car.position.y -= new THREE.Box3().setFromObject(car).min.y;
      cars.set(variant, car);
      scene.add(car);
    }
    for (const [id, car] of cars) car.visible = id === variant;
    camera.position.set(rear ? -4.75 : 4.75, 2.14, rear ? -4.26 : 4.26);
    camera.lookAt(0, .68, 0);
    renderer.render(scene, camera);
  };
}

export function createCarPreview({ dialog, select, mount, assets, getPaint = () => undefined }) {
  const panel = document.getElementById('garage-preview-template').content.firstElementChild.cloneNode(true);
  mount.append(panel);
  const canvas = panel.querySelector('canvas');
  const angle = panel.querySelector('.garage-angle');
  const listen = panel.querySelector('.garage-listen');
  const status = panel.querySelector('.garage-status');
  for (const id of garage) select.add(new Option(vehicleSpecs(id).name, id));
  const visualStatus = panel.querySelector('.garage-visual-status');
  let stage, model, lastRender, pendingView, rear = false, generation = 0;
  let context, preview, audition = 0, frame;

  function stop() {
    if (listen.getAttribute('aria-pressed') !== 'true') return;
    audition++;
    cancelAnimationFrame(frame);
    preview?.stop();
    listen.textContent = 'Hear engine';
    listen.setAttribute('aria-pressed', 'false');
  }

  async function refresh() {
    if (!dialog.open || !select.getClientRects().length) {
      stop();
      return;
    }
    if (model !== select.value) {
      stop();
      status.textContent = '';
      model = select.value;
      const spec = vehicleSpecs(model);
      panel.querySelector('.garage-layout').textContent = spec.layout;
      panel.querySelector('.garage-character').textContent = spec.character;
    }
    const paint = getPaint();
    const view = `${model}:${rear}:${paint ?? ''}`;
    if (pendingView === view || (lastRender === view && !pendingView && !canvas.hidden)) return;
    const selected = model;
    const request = ++generation;
    pendingView = view;
    canvas.hidden = angle.hidden = true;
    visualStatus.textContent = 'Loading car preview…';
    visualStatus.hidden = false;
    try {
      await Promise.all([assets.load(selected), assets.load('carWearTexture')]);
      if (request !== generation || !dialog.open || !select.getClientRects().length) return;
      stage ??= createStage(canvas, assets);
      stage(selected, rear, paint);
      lastRender = view;
      canvas.setAttribute('aria-label', `${rear ? 'Rear' : 'Front'} three-quarter view of ${vehicleSpecs(selected).name}`);
      canvas.hidden = angle.hidden = false;
      visualStatus.hidden = true;
    } catch {
      if (request === generation) visualStatus.textContent = '3D preview unavailable.';
    } finally {
      if (request === generation) pendingView = undefined;
    }
  }

  select.addEventListener('change', async () => {
    await refresh();
    const frame = dialog.getBoundingClientRect();
    if (!canvas.hidden && canvas.getBoundingClientRect().bottom > frame.bottom - 10) {
      canvas.scrollIntoView({ block: 'nearest' });
    }
  });
  angle.addEventListener('click', () => {
    rear = !rear;
    angle.textContent = rear ? 'Show front' : 'Show rear';
    refresh();
  });
  listen.addEventListener('click', async () => {
    if (listen.getAttribute('aria-pressed') === 'true') return stop();
    const id = ++audition;
    listen.setAttribute('aria-pressed', 'true');
    listen.textContent = 'Stop engine';
    status.textContent = '';
    try {
      const Audio = window.AudioContext ?? window.webkitAudioContext;
      context ??= new Audio();
      preview ??= createVehicleEngine(context, context.destination);
      const [clips] = await Promise.all([preview.prepare(model), context.resume()]);
      if (id !== audition) return;
      if (!clips) throw Error('No engine audio');
      const start = context.currentTime;
      const profile = vehicleSpecs(model).drive;
      const body = { x: 0, z: 0, heading: 0 };
      const drive = makeDriveState();
      const openRoad = () => undefined;
      const overrunSteps = Math.ceil(1.25 / motionStep);
      const afterShiftSteps = Math.ceil(.65 / motionStep);
      let liftStep = Math.ceil(6 / motionStep);
      let step = 0;
      function rev() {
        const elapsed = context.currentTime - start;
        while (step * motionStep < elapsed && step < liftStep + overrunSteps) {
          const throttle = step > 8 && step < liftStep ? 1 : 0;
          simulateDrive(body, drive, [step++, throttle, 0, 0], openRoad, profile);
          if (throttle && drive.gear > 0) liftStep = Math.min(liftStep, step + afterShiftSteps);
        }
        const remaining = (liftStep + overrunSteps) * motionStep - elapsed;
        if (remaining <= 0) return stop();
        preview.mix(model, { rpm: drive.revs, load: drive.engineLoad, shift: drive.shift / profile.shiftTime,
          gain: .64 * Math.min(1, elapsed * 10, remaining * 4) });
        frame = requestAnimationFrame(rev);
      }
      rev();
    } catch {
      if (id !== audition) return;
      stop();
      status.textContent = 'Engine preview unavailable.';
    }
  });
  dialog.addEventListener('close', () => {
    generation++;
    pendingView = undefined;
    stop();
    void context?.close().catch(() => {});
    context = preview = undefined;
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  return refresh;
}
