import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { addSidewalkTraffic, makeCheckpoint, makePedestrian } from './actors.js';
import { loadSourceModels, placeFountain, sourcedCar } from './asset-models.js';
import { createCarDriver } from './car-driver.js';
import { buildClassicCar } from './classic-cars.js';
import { buildCity } from './city.js';
import { landmarkVisits, loadGardos } from './city-landmarks.js';
import { setupCityMap } from './city-map.js';
import { createNavigation } from './navigation.js';
import { createCafePatrons } from './cafe-patrons.js';
import { createMultiplayer } from './multiplayer.js';
import { deliveryMission } from './shared-missions.js';
import { createCityRenderer } from './city-renderer.js';
import { setupCityEvents } from './city-events.js';
import { cityManifest, createCityWorld } from './city-world.js';
import { placeCityScans } from './city-scans.js';
import { vehicleCollider } from './collision-shapes.js';
import { createBoilerStory } from './boiler-story.js';
import { createCourierStory } from './courier-story.js';
import { angleDelta, damp, driveYugo, resetDriving } from './driving.js';
import { dinars, jobPay, localWallet } from './economy.js';
import { setupEconomyPanel } from './economy-panel.js';
import { makeEventCones } from './event-cones.js';
import { photoSheets } from './frontages.js';
import { createFlights } from './flights.js';
import { buildFortress } from './fortress.js';
import { setupFullscreen } from './fullscreen.js';
import { buildMinimap, streetNear, ui } from './hud.js';
import sites from './landmark-sites.json';
import { addSerbianPlates } from './license-plates.js';
import { countCompletedLoads, createLoadingScreen } from './loading-screen.js';
import { createNeighborhood } from './neighborhood.js';
import { neighborhoodFootTraffic } from './neighborhood-sites.js';
import { crossingThreat } from './pedestrian-route.js';
import { createPhone } from './phone.js';
import { makePlayerAvatar } from './player-avatars.js';
import { createPlayerSetup } from './player-setup.js';
import { createRadio } from './radio.js';
import { addVehicleContact } from './road-surface.js';
import { parkWalk, spawn, initialHeading, stops } from './route.js';
import { createSatireMissions } from './satire-missions.js';
import { createStreetCharacter } from './street-character.js';
import { createStreetDisputes } from './street-disputes.js';
import { dressStreets } from './street-dressing.js';
import { createTerrain } from './terrain.js';
import { buildFleet } from './traffic.js';
import { createTransit } from './transit.js';
import { addYugoRoofRack, dullYugoWheels, finishVehicle } from './vehicle-wear.js';
import { vehicleSpecs } from './vehicles.js';
import { createWeather } from './weather.js';
import { createWorldAudio } from './world-audio.js';
import { createYugoInstruments } from './yugo-instruments.js';
import { createYugoWarningLights } from './yugo-warning-lights.js';

const settings = {
  walk: 2.35, run: 5.6,
  firstCamera: 0.59,
};
const keyMap = {
  ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD',
};
const actions = new Set(['KeyE', 'KeyF', 'KeyG', 'KeyH', 'KeyC', 'KeyR', 'KeyV']);
const heldKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight']);
const clamp = THREE.MathUtils.clamp;
const roadSurfaceHeight = 0.17;

function makeScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#b2c0c7');
  scene.fog = new THREE.FogExp2('#bcc9d2', 0.0021);
  const ambient = new THREE.HemisphereLight('#bbcfff', '#a58b73', 0.76);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight('#ffdcaa', 3.6);
  sun.castShadow = true;
  const shadowSize = window.innerWidth < 650 ? 1536 : 3072;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, { left: -67, right: 67, top: 67, bottom: -67, near: 12, far: 320 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.028;
  sun.shadow.bias = -0.00019;
  sun.shadow.radius = 1.8;
  scene.add(sun, sun.target);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.17;
  ui.world.append(renderer.domElement);
  return { scene, renderer, sun, ambient };
}

async function loadMaterials(renderer, scene, onProgress) {
  const loader = new THREE.TextureLoader();
  const names = {
    asphalt: 'asphalt.jpg', asphaltNormal: 'asphalt-normal.jpg',
    paving: 'paving.jpg', pavingNormal: 'paving-normal.jpg',
    setts: 'sett-paving.jpg', settsNormal: 'sett-paving-normal.jpg',
    stucco: 'stucco.jpg', stuccoNormal: 'stucco-normal.jpg', tiles: 'tiles.jpg', grass: 'grass.jpg',
    heritage: 'heritage-facades.jpg', modern: 'modern-facades.jpg',
    museum: 'landmarks/museum.jpg', theatre: 'landmarks/theatre.jpg', rectorate: 'landmarks/rectorate.jpg',
    museumVasina: 'landmarks/museum-vasina.jpg', mural: 'landmarks/zmaj-jovina-mural.jpg',
    photographed: 'landmarks/stari-grad-frontages.webp',
    ...Object.fromEntries(photoSheets.map(sheet => [sheet.key, sheet.file])),
    treeSide: 'tree-0.webp', treeFront: 'tree-1.webp',
    linden: 'linden-branch.webp',
    parkShrub: 'park-shrub.webp', parkBloom: 'park-bloom.webp',
    fortressStone: 'fortress-stone.jpg', fortressStoneNormal: 'fortress-stone-normal.jpg',
  };
  const track = countCompletedLoads(Object.keys(names).length + 2, onProgress);
  const texturePath = `${import.meta.env.BASE_URL}textures/`;
  const environment = new HDRLoader().loadAsync(texturePath + 'urban.hdr').then(hdr => {
    const generator = new THREE.PMREMGenerator(renderer);
    scene.environment = generator.fromEquirectangular(hdr).texture;
    scene.environmentIntensity = 0.72;
    generator.dispose();
    hdr.dispose();
  }).then(track);
  const sky = loader.loadAsync(texturePath + 'sky.jpg').then(background => {
    background.colorSpace = THREE.SRGBColorSpace;
    background.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = background;
  }).then(track);
  const textures = Promise.all(Object.entries(names).map(async ([key, file]) => {
    const texture = await loader.loadAsync(texturePath + file);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (!key.endsWith('Normal')) texture.colorSpace = THREE.SRGBColorSpace;
    return track([key, texture]);
  }));
  const [entries] = await Promise.all([textures, environment, sky]);
  return Object.fromEntries(entries);
}

function setupInput(onAction, onMovement, paused) {
  const keys = new Set();
  const touchKeys = new Map();
  window.addEventListener('keydown', event => {
    if (paused()) {
      keys.clear();
      touchKeys.clear();
      return;
    }
    if (event.target instanceof HTMLSelectElement && event.code.startsWith('Arrow')) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const code = keyMap[event.code] ?? event.code;
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    if (!heldKeys.has(code) && !actions.has(code)) return;
    event.preventDefault();
    if (actions.has(code) && !event.repeat) onAction(code);
    if (heldKeys.has(code)) {
      keys.add(code);
      if (code !== 'ShiftLeft' && code !== 'ShiftRight') onMovement();
    }
  });
  window.addEventListener('keyup', event => keys.delete(keyMap[event.code] ?? event.code));

  const clear = () => {
    keys.clear();
    touchKeys.clear();
  };
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clear();
  });

  for (const button of document.querySelectorAll('[data-key]')) {
    const { key } = button.dataset;
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      if (actions.has(key)) onAction(key);
      else {
        touchKeys.set(event.pointerId, key);
        onMovement();
      }
    });
    for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(eventName, event => touchKeys.delete(event.pointerId));
    }
    button.addEventListener('click', event => {
      if (event.detail === 0 && actions.has(key)) onAction(key);
    });
  }
  ui.camera.addEventListener('click', () => onAction('KeyC'));
  ui['street-action'].addEventListener('click', () => onAction('KeyG'));
  ui.restart.addEventListener('click', () => onAction('KeyR'));
  return { pressed: code => !paused() && (keys.has(code) || [...touchKeys.values()].includes(code)), clear };
}

function launch({ map, manifest, cityWorld, terrain, groundLevel, worldBlocked, fleet, scenery, people, profile, playerSetup, scene, renderer, weather, transit, flights, radio, wetness, car, wheels, wheelRadius = .275, setBraking }) {
  const renderCity = createCityRenderer(renderer, wetness);
  const wallet = localWallet();
  const colliderAt = (x, z, radius) => cityWorld.colliderAt(x, z, radius) ?? scenery.colliderAt(x, z, radius) ??
    fleet.colliderAt(x, z, radius) ?? transit.colliderAt(x, z, radius);
  const blocked = (x, z, radius) => Boolean(colliderAt(x, z, radius));
  const starterCar = vehicleSpecs(profile.carModel);
  const { width, length, wheelbase } = starterCar;
  const starterCarName = profile.carModel === 'yugo' ? 'YUGO KORAL 55' : starterCar.name;
  const playerCollider = vehicleCollider('vehicle', car, width, length);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const { pedestrian, animate, pose, face } = makePlayerAvatar(scene, people, profile.character, true);
  pedestrian.name = profile.name;
  const walkGround = (x, z) => terrain.height(x, z) + groundLevel(x, z);
  const vehicleAtCrossing = (crossing, body, speed, halfLength, halfWidth) =>
    crossingThreat(crossing, body.position.x, body.position.z, body.rotation.y, speed, halfLength, halfWidth);
  function crossingHasTraffic(crossing) {
    if (vehicleAtCrossing(crossing, car, state.driving ? state.speed : 0, length / 2, width / 2)) return true;
    if (fleet.moving.some(entry => {
      if (!entry.car.visible) return false;
      const spec = vehicleSpecs(entry.car.userData.vehicle);
      return vehicleAtCrossing(crossing, entry.car, entry.speed, spec.length / 2, spec.width / 2);
    })) return true;
    return transit.markers.some(marker => crossingThreat(crossing, marker.x, marker.z, marker.yaw,
      marker.speed, marker.type === 0 ? 11.8 : 6.2, 1.45, crossing.length / 1.52 + .6));
  }
  const sidewalk = addSidewalkTraffic(scene, [...scenery.sidewalks, ...neighborhoodFootTraffic], [
    [people.walker, 'Komšinica'], [people.neighbor, 'Komšija'],
    [people.commuter, 'Komšinica'], [people.local, 'Komšija'],
  ], terrain, walkGround, (x, z, radius) => blocked(x, z, radius) || nearCar(x, z), crossingHasTraffic);
  const cafePatrons = createCafePatrons(scene, scenery.cafes, [people.local, people.walker, people.neighbor, people.commuter, people.rade]);
  const sound = createWorldAudio({
    button: ui['city-sound'], car, fleet, transit, sidewalk, cafePatrons, cityWorld, groundLevel,
    onSpeech: radio.setDialogue,
  });
  const character = createStreetCharacter({ pedestrian, pose, car, fleet, sidewalk, cafes: scenery.cafes, worldBlocked, groundHeight: walkGround,
    subtitle: ui['street-subtitle'], speaker: ui['street-speaker'], caption: ui['street-line'], sound,
    profile, storyPhase: () => satire.chapter });
  const avatar = { pedestrian, animate, pose };
  let driverCar = car;
  let driver = createCarDriver(car, avatar);
  const disputes = createStreetDisputes({ scene, people, player: { pedestrian, animate, pose },
    ground: walkGround, blocked: (x, z, radius) => blocked(x, z, radius) || nearCar(x, z),
    sound, ui, profile, clearStreet: character.cancel, storyPhase: () => satire.chapter });
  const neighborhood = createNeighborhood({
    scene, ui, people, player: { pedestrian, pose }, profile, ground: walkGround, sound, clearStreet: character.cancel,
    sceneryBlocked: (x, z, radius) => worldBlocked(x, z, radius) || scenery.blocked(x, z, radius),
  });
  const checkpoint = makeCheckpoint(scene, walkGround);
  const eventCones = makeEventCones(scene, walkGround, worldBlocked);
  const delivery = makePedestrian(scene, people.local);
  const story = createCourierStory({ scene, people, pedestrian, pose, profile, walkGround, sound, silenceStreet: character.cancel, ui });
  const programmes = new THREE.Mesh(new THREE.BoxGeometry(.34, .18, .25),
    new THREE.MeshStandardMaterial({ color: '#9f7c50', roughness: .88 }));
  programmes.name = 'Box of programmes';
  programmes.position.set(0, 1.15, .41);
  programmes.visible = false;
  pedestrian.add(programmes);
  const drawMinimap = buildMinimap(map, cityWorld.drawMini);
  const visits = landmarkVisits();
  const namedRoads = map.roads.filter(road => road.name);
  const landmarkNames = { museum: 'National Museum', theatre: 'National Theatre', rectorate: 'Captain Miša’s Mansion' };
  const landmarks = map.buildings.filter(building => building.landmark).map(building => {
    const [x, z] = building.points.reduce(
      ([sx, sz], [px, pz]) => [sx + px / building.points.length, sz + pz / building.points.length],
      [0, 0],
    );
    const element = document.createElement('span');
    element.className = 'landmark';
    element.textContent = landmarkNames[building.landmark];
    element.hidden = true;
    ui.world.append(element);
    return { element, x, z, y: terrain.height(x, z) + building.height + 7 };
  });
  if (map.fountain) {
    const [x, z] = map.fountain;
    const label = document.createElement('span');
    label.className = 'landmark';
    label.textContent = 'Čukur Fountain';
    label.hidden = true;
    ui.world.append(label);
    landmarks.push({ element: label, x, z, y: terrain.height(x, z) + 2.6 });
  }
  const overhead = new THREE.PerspectiveCamera(46, 1, 0.4, 1300);
  const chase = new THREE.PerspectiveCamera(56, 1, 0.12, 1000);
  const portraitCamera = new THREE.PerspectiveCamera(36, 1, 0.06, 1000);
  let camera = chase;
  const target = new THREE.Vector3();
  const projection = new THREE.Vector3();
  const follow = new THREE.Vector3();
  const view = {
    yaw: initialHeading + Math.PI, followYaw: initialHeading + Math.PI, footYaw: initialHeading + Math.PI,
    mode: 0, orbit: 0, pitch: 0, orbitUntil: 0,
    arm: 6.3, distance: 6.3, height: 3, shoulder: 0, gaze: 5.8, focusHeight: 1.2, baseFov: 53,
  };
  const state = { driving: true, speed: 0, step: 0, parkStep: -1, exploring: false };
  let multiplayer;
  const walking = new THREE.Vector2();
  let footSpeed = 0;
  let footBank = 0;
  const frontWheels = wheels.filter(wheel => wheel.name.startsWith('wheel-front'));
  for (const wheel of frontWheels) wheel.rotation.order = 'YXZ';
  const updateInstruments = createYugoInstruments(ui['instrument-cluster'], ui.speed, ui['yugo-warnings']);
  const warningLights = createYugoWarningLights();
  const carName = document.querySelector('.car-name');
  carName.textContent = starterCarName;
  let tripDistance = 0;
  let handbrake = false;
  let engineLoad = 0;
  let lastMap = -1;
  let lastStreet = -1;
  let time = 0;
  let lastTime;
  let stop;
  let destination;
  let selectedLandmark;
  let landmarkArrived = false;
  let lastNotice = -1;
  let dragging;
  let satireMarker;
  let skyTrack;
  let liveEvent;
  const spottedEvents = new Set();

  function placeRecipient([x, z], toward) {
    delivery.pedestrian.position.set(x, walkGround(x, z), z);
    delivery.pedestrian.rotation.y = Math.atan2(toward[0] - x, toward[1] - z);
    delivery.pedestrian.visible = true;
  }

  function setSkyTrack(track) {
    skyTrack = track;
    ui['flight-look'].setAttribute('aria-pressed', String(Boolean(track)));
    ui['sky-caption'].hidden = !track;
    if (track) ui['sky-caption'].textContent = track.callsign;
  }

  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    if (skyTrack) setSkyTrack();
    if (view.mode >= 2) return;
    dragging = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (dragging?.id !== event.pointerId) return;
    view.orbit = angleDelta(view.orbit - (event.clientX - dragging.x) * .008, 0);
    view.pitch = clamp(view.pitch + (event.clientY - dragging.y) * .0055, -.49, 1.19);
    dragging.x = event.clientX;
    dragging.y = event.clientY;
    view.orbitUntil = time + 1.3;
  });
  canvas.addEventListener('lostpointercapture', () => { dragging = undefined; });

  const parkActive = () => state.parkStep >= 0 && state.parkStep < parkWalk.length;
  const neighborhoodFocus = () => neighborhood.tracked && !liveEvent && !satire.active;
  const courierActive = () => !boiler.active && !state.exploring && !liveEvent && !satire.active && !neighborhood.tracked;
  const onFootDelivery = () => stop?.onFoot === true;
  const eventStage = () => liveEvent?.stages[liveEvent.index];
  const eventCarrying = () => Boolean(liveEvent && liveEvent.event.kind !== 'traffic' && liveEvent.index > 0 && eventStage());
  const readyToDeliver = () => courierActive() && onFootDelivery() && !state.driving && story.canDeliver(pedestrian.position);
  function parkNear(x, z) {
    const gate = parkWalk[0].path[0];
    return Math.hypot(x - gate[0], z - gate[1]) <= 79;
  }
  function notice(message) {
    ui.notice.textContent = message;
    ui.notice.hidden = false;
    lastNotice = time;
  }
  function award(label, amount, key) {
    void wallet.earn(label, amount, key).then(result => {
      if (!result.error) notice(`You earned ${dinars(amount)} for ${label}.`);
    }, () => notice('Your payout couldn’t be saved.'));
  }
  const firstPayout = (amount, key) => wallet.paid(key) ? 'You’ve already earned this payout.'
    : `Earn ${dinars(amount)} the first time you finish.`;
  ui['park-walk'].addEventListener('click', () => {
    if (parkActive()) state.parkStep = -1;
    else {
      const { x, z } = (state.driving ? car : pedestrian).position;
      if (!parkNear(x, z)) return;
      state.parkStep = 0;
    }
    updateStop();
  });
  ui['deliver-parcel'].addEventListener('click', () => handleAction('KeyE'));
  ui['courier-action'].addEventListener('click', () => handleAction('KeyE'));
  ui['event-action'].addEventListener('click', () => handleAction('KeyE'));
  ui['neighborhood-action'].addEventListener('click', () => doNeighborhoodAction());
  ui['neighborhood-alternative'].addEventListener('click', () => doNeighborhoodAction(true));
  ui['unpin-neighborhood'].addEventListener('click', () => {
    neighborhood.track(false);
    ui.world.focus({ preventScroll: true });
  });
  ui['phone-neighborhood'].addEventListener('click', () => {
    if (multiplayer?.active) {
      ui.phone.close();
      if (!multiplayer.startMission('komsiluk')) notice('Wait until you reconnect to start this story.');
      return;
    }
    boiler.suspend();
    neighborhood.track(!neighborhood.tracked);
    ui.phone.close();
    ui.world.focus({ preventScroll: true });
  });
  ui['leave-event'].addEventListener('click', () => {
    clearEvent();
    updateStop();
    ui.world.focus({ preventScroll: true });
  });

  let renderWidth, renderHeight;
  function resize() {
    const { clientWidth: width, clientHeight: height } = ui.world;
    if (!width || !height) return;
    const pixels = window.matchMedia('(pointer: coarse)').matches ? 1_250_000 : 2_800_000;
    const pixelRatio = Math.min(window.devicePixelRatio, 1.65, Math.sqrt(pixels / Math.max(1, width * height)));
    if (width === renderWidth && height === renderHeight && pixelRatio === renderer.getPixelRatio()) return;
    renderWidth = width;
    renderHeight = height;
    if (pixelRatio !== renderer.getPixelRatio()) renderer.setPixelRatio(pixelRatio);
    view.baseFov = height > width * 1.25 ? 66 : 53;
    chase.fov = view.baseFov;
    chase.aspect = width / Math.max(1, height);
    overhead.aspect = portraitCamera.aspect = chase.aspect;
    overhead.updateProjectionMatrix();
    portraitCamera.updateProjectionMatrix();
    chase.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  function selectDriverCar(vehicle) {
    if (driverCar === vehicle) return;
    driver.mount(false);
    driverCar = vehicle;
    driver = createCarDriver(vehicle, avatar);
    if (state.driving) driver.mount(true);
  }

  function setMode(driving, useDoor = false) {
    if (skyTrack) setSkyTrack();
    if (driving && view.mode === 3) {
      view.mode = 0;
      view.orbit = 0;
    }
    disputes.cancel(time);
    character.cancel();
    state.driving = driving;
    radio.setInCar(driving);
    if (useDoor) sound.door();
    engineLoad = 0;
    sound.footstep(0);
    driver.mount(driving);
    ui['travel-mode'].lastChild.textContent = driving ? ' DRIVING' : ' ON FOOT';
    ui['travel-mode'].hidden = driving;
    ui['motion-label'].textContent = driving ? 'Drive' : 'Walk';
    ui['interact-label'].textContent = driving ? 'Exit car' : 'Enter car';
    ui['brake-help'].hidden = !driving;
    ui['run-help'].hidden = driving;
    ui['brake-touch'].textContent = driving ? 'Brake' : 'Run';
    ui['brake-touch'].setAttribute('aria-label', driving ? 'Handbrake' : 'Run');
    ui.dashboard.hidden = !driving;
    handbrake = false;
    setBraking(false);
    walking.set(0, 0);
    footSpeed = 0;
    footBank = 0;
    if (liveEvent) updateEventObjective();
    else if (neighborhoodFocus()) updateStop();
    else if (parkActive() || onFootDelivery()) ui.instruction.textContent = driving ? 'Park the car and continue on foot.' : stop.instruction;
    else if (selectedLandmark && !landmarkArrived) {
      ui.instruction.textContent = landmarkApproach(selectedLandmark);
    }
  }

  function landmarkApproach(site) {
    return state.driving ? 'Park the car and follow the marker on foot.' : site.approach;
  }

  function updateStop() {
    if (liveEvent) {
      updateEventObjective();
      return;
    }
    if (neighborhoodFocus()) {
      const chapter = neighborhood.chapter;
      stop = destination = undefined;
      checkpoint.group.visible = false;
      ui.waypoint.hidden = true;
      ui.progress.textContent = '';
      ui['mission-type'].textContent = neighborhood.title;
      ui.destination.textContent = chapter.place.name;
      ui.instruction.textContent = state.driving ? 'Park the car and continue on foot.' : chapter.objective;
      return;
    }
    const inPark = parkActive();
    stop = inPark ? parkWalk[state.parkStep] : state.exploring ? undefined : stops[state.step];
    const site = !stop && selectedLandmark;
    const approach = site && !landmarkArrived;
    destination = stop?.path.at(-1) ?? (approach ? site.visit : undefined);
    ui.progress.textContent = inPark ? `${state.parkStep} / ${parkWalk.length}` : state.exploring ? '' : `${state.step} / ${stops.length}`;
    ui['park-walk'].textContent = inPark ? 'Leave park walk' : state.parkStep === parkWalk.length ? 'Walk again' : 'Park walk';
    checkpoint.group.visible = Boolean(destination);
    ui.waypoint.hidden = !destination;
    if (destination) checkpoint.place(...destination, inPark || onFootDelivery() || approach);
    if (stop) {
      ui['mission-type'].textContent = inPark ? 'Akademski park walk' : 'A photo for Žika';
      ui.destination.textContent = stop.name;
      ui.instruction.textContent = (inPark || onFootDelivery()) && state.driving ? 'Park the car and continue on foot.' : stop.instruction;
    } else if (site) {
      ui['mission-type'].textContent = approach ? site.area : 'Landmark visited';
      ui.destination.textContent = site.name;
      ui.instruction.textContent = approach ? landmarkApproach(site) : site.detail;
    } else {
      ui['mission-type'].textContent = state.exploring ? 'Belgrade' : 'Photo delivered';
      ui.destination.textContent = 'Free roam';
      ui.instruction.textContent = !state.exploring && !story.hasStayed
        ? 'Stay with Žika, or open Žika’s story on your phone for his next ride.'
        : 'Explore Belgrade, or restart the courier run with R.';
    }
    delivery.pedestrian.visible = false;
    lastMap = -1;
  }

  function placePlayer(x, z, heading) {
    cityWorld.enter(x, z);
    resetDriving(state);
    lastStreet = -1;
    terrain.place(car, x, z, heading, wheelbase / 2);
    view.followYaw = heading + Math.PI;
    view.orbit = 0;
    view.pitch = 0;
    view.arm = view.mode === 1 ? 9.3 : 6.3;
    view.distance = view.arm;
    view.height = view.mode === 1 ? 4.65 : 3;
    view.shoulder = 0;
    view.gaze = 5.8;
    view.focusHeight = 1.2;
    for (const wheel of wheels) wheel.rotation.x = 0;
    for (const wheel of frontWheels) wheel.rotation.y = 0;
    pedestrian.position.copy(car.position);
    selectDriverCar(car);
    setMode(true);
    updateStop();
    follow.copy(car.position);
  }

  function frameArrival([x, z], height) {
    if (view.mode === 2) return;
    const dx = car.position.x - x;
    const dz = car.position.z - z;
    view.orbit = Math.atan2(dx, dz) - view.followYaw;
    view.pitch = clamp(Math.atan2(walkGround(x, z) + height - car.position.y, Math.hypot(dx, dz)), -.22, .57);
    view.orbitUntil = time + 1.7;
  }

  function reset() {
    boiler.suspend();
    navigation.clear();
    clearEvent();
    satire.clear();
    story.reset();
    neighborhood.hush();
    neighborhood.track(false);
    fleet.reset();
    tripDistance = 0;
    warningLights.reset();
    state.step = 0;
    state.parkStep = -1;
    state.exploring = false;
    selectedLandmark = undefined;
    placePlayer(...spawn, initialHeading);
  }

  const navigation = createNavigation(ui, () => {
    const origin=multiplayer.ready && !state.driving ? pedestrian : car;
    return {x:origin.position.x,z:origin.position.z,heading:origin.rotation.y};
  }, manifest.locations);
  const cityMap = setupCityMap(manifest, () => (state.driving ? car : pedestrian).position, async place => {
    if (multiplayer.active) throw new Error('Drive there with the map route in the shared city.');
    const { name, site } = place;
    const [x, z] = site?.start ?? [place.x, place.z];
    await cityWorld.prepare(x, z);
    const start = name === 'Stari Grad'
      ? { x: spawn[0], z: spawn[1], heading: initialHeading } : cityWorld.roadSpawn(x, z);
    if (!start) {
      const current = (state.driving ? car : pedestrian).position;
      cityWorld.enter(current.x, current.z);
      throw new Error('No drivable street near this pin. Select a district or a nearby street.');
    }
    clearEvent();
    satire.clear();
    state.parkStep = -1;
    state.exploring = true;
    selectedLandmark = site;
    landmarkArrived = false;
    placePlayer(start.x, start.z, start.heading);
    if (site) frameArrival(site.point, site.viewHeight);
    ui.notice.hidden = true;
    if (!site) notice(name === 'Map pin' ? cityWorld.street(start.x, start.z) : name);
  }, visits.visited, navigation, () => multiplayer.ready ? multiplayer.density : []);

  const satire = createSatireMissions({
    scene, pedestrian, pose, profile, student: people.commuter, car, state, ground: walkGround, sound,
    silenceStreet: character.cancel,
    shared: () => multiplayer?.active,
    startShared: key => multiplayer.startMission(key),
    blocked: (x,z,radius) => worldBlocked(x,z,radius) || scenery.blocked(x,z,radius),
    async enter(episode) {
      boiler.suspend();
      const [x,z] = episode.start;
      await cityWorld.prepare(x,z);
      const nearby = cityWorld.roadSpawn(x,z);
      if (!nearby) {
        const current = (state.driving ? car : pedestrian).position;
        cityWorld.enter(current.x,current.z);
        throw new Error('There’s nowhere to park near this mission. Pick another mission.');
      }
      clearEvent();
      state.parkStep = -1;
      state.exploring = true;
      selectedLandmark = undefined;
      placePlayer(nearby.x,nearby.z,nearby.heading);
      frameArrival(episode.actor, .8);
      ui.notice.hidden = true;
    },
    faceConversation(position) { faceConversation(position, -.48); },
    onLeave() { satireMarker = undefined; updateStop(); },
    onComplete(episode) { award(episode.title, jobPay.satire, `satire:${episode.id}`); },
    payoff(episode) { return firstPayout(jobPay.satire, `satire:${episode.id}`); },
    elements: {
      board: ui['satire-board'], roster: ui['satire-roster'], progress: ui['satire-progress'],
      open: ui['open-satire'], close: ui['close-satire'], boardStatus: ui['satire-board-status'],
      cover:ui['satire-cover'], area:ui['satire-area'], selectedTitle:ui['satire-selected-title'], reference:ui['satire-reference'],
      summary:ui['satire-summary'], launch:ui['satire-start'],
      hud: ui['satire-objective'], title: ui['satire-title'], speaker: ui['satire-speaker'],
      objective: ui['satire-hint'], detail: ui['satire-detail'], dialogue: ui['satire-dialogue'],
      action: ui['satire-act'], leave: ui['satire-leave'], regular: ui['main-objective'], world: ui.world,
    },
  });
  ui['shared-missions-open'].addEventListener('click',satire.openBoard);

  function clearEvent() {
    if (!liveEvent) return;
    liveEvent = undefined;
    programmes.visible = false;
    eventCones();
    ui['event-action'].hidden = true;
    ui['leave-event'].hidden = true;
  }

  function updateEventObjective() {
    stop = undefined;
    const stage = eventStage();
    destination = stage?.point;
    const { event, place, index, stages } = liveEvent;
    const traffic = event.kind === 'traffic';
    const deliveryJob = event.kind === 'delivery';
    ui['mission-type'].textContent = stage ? traffic ? 'Street dispatch' : deliveryJob ? event.title : 'Programme delivery' : 'Job complete';
    ui.progress.textContent = `${index} / ${stages.length}`;
    ui.destination.textContent = stage?.name ?? place.name;
    ui.instruction.textContent = stage ? (
      stage.onFoot && state.driving ? 'Park the car and continue on foot.' : stage.instruction
    ) : traffic ? 'Dispatch knows the diversion is clear.' : deliveryJob ? `${place.name} has its delivery.` : 'The volunteer has programmes to hand out at the venue.';
    ui['leave-event'].textContent = stage ? 'Leave job' : 'Free roam';
    ui['leave-event'].hidden = false;
    programmes.visible = !state.driving && eventCarrying();
    delivery.pedestrian.visible = Boolean(stage && !traffic);
    checkpoint.group.visible = Boolean(destination);
    ui.waypoint.hidden = !destination;
    if (stage) checkpoint.place(...destination, stage.onFoot);
    eventCones(traffic ? stage : undefined);
    lastMap = -1;
  }

  function eventAction() {
    const stage = eventStage();
    if (!stage?.action || stage.onFoot === state.driving || (state.driving && Math.abs(state.speed) >= .65)) return;
    const position = state.driving ? car.position : pedestrian.position;
    const point = stage.pickup ? [car.position.x, car.position.z] : stage.point;
    if (Math.hypot(position.x - point[0], position.z - point[1]) < stage.reach) return stage.action;
  }

  function advanceEvent() {
    const { event, stages } = liveEvent;
    liveEvent.index++;
    if (liveEvent.index === stages.length) {
      if (event.kind === 'delivery') award(event.title, event.amount);
      else {
        events.record(event.id);
        award(event.kind === 'traffic' ? 'Street dispatch' : 'Programme delivery',
          jobPay[event.kind], `event:${event.id}`);
      }
    }
    updateEventObjective();
  }

  function beginDispatch(event, place, stages, start) {
    boiler.suspend();
    satire.clear();
    neighborhood.hush();
    state.parkStep = -1;
    state.exploring = true;
    selectedLandmark = undefined;
    liveEvent = { event, place, stages, index: 0 };
    if (event.kind !== 'traffic') placeRecipient(place.point, start ? [start.x, start.z] : spawn);
    if (start) placePlayer(start.x, start.z, start.heading);
    else updateEventObjective();
    ui.notice.hidden = true;
  }

  const events = setupCityEvents(async (event, place) => {
    if (multiplayer.active) {
      if (!multiplayer.startMission(`event:${event.id}`)) throw new Error('Wait until you reconnect to take this job.');
      return;
    }
    const { point } = place;
    await cityWorld.prepare(...point);
    let start;
    let stages;
    if (event.kind === 'traffic') {
      const diversion = cityWorld.dispatchRoute(point, place.road);
      if (diversion) {
        start = diversion.start;
        stages = [
          { name: 'Check the approach', instruction: 'Follow the marked route and pass the checkpoint at 30 km/h or less.',
            point: diversion.approach, path: diversion.paths[0], onFoot: false },
          { name: 'Radio in', instruction: 'Follow the gold route, stop at the checkpoint and report to dispatch.',
            point: diversion.finish, path: diversion.paths[1], onFoot: false, action: 'Report diversion', reach: 9 },
        ];
      }
    } else if (!blocked(...point, .37)) {
      start = { x: spawn[0], z: spawn[1], heading: initialHeading };
      stages = [
        { name: 'Collect the programmes', instruction: 'Take the box from your car.',
          point: spawn, onFoot: true, pickup: true, action: 'Collect programmes', reach: 2.6 },
        { name: 'Meet the volunteer', instruction: `Take the box to ${place.name} and hand it to the volunteer outside.`,
          point, onFoot: true, action: 'Hand over programmes', reach: 4.2 },
      ];
    }
    if (!start) {
      const current = (state.driving ? car : pedestrian).position;
      cityWorld.enter(current.x, current.z);
      throw new Error('No clear route near this event. Choose another job.');
    }
    beginDispatch(event, place, stages, start);
  }, event => firstPayout(jobPay[event.kind], `event:${event.id}`));

  const economy = setupEconomyPanel({
    ui, wallet,
    working: () => Boolean(eventStage() || (multiplayer?.own?.mission && !multiplayer.own.mission.done)),
    shopAvailable: () => !multiplayer?.active && Math.abs(state.speed) < .65 && Math.hypot(state.kickX, state.kickZ) < .65 &&
      (state.driving || Math.hypot(pedestrian.position.x - car.position.x, pedestrian.position.z - car.position.z) < 3.6),
    async startJob(job) {
      if (multiplayer?.active) {
        if (!multiplayer.startMission(deliveryMission(job))) throw new Error('Wait until you reconnect to take this delivery.');
        return;
      }
      const { place, parcel, road } = job;
      await cityWorld.prepare(...spawn);
      beginDispatch({ ...job, kind: 'delivery' }, place, [
        { name: 'Collect the parcel', instruction: `Get out and collect the ${parcel} from your car.`,
          point: spawn, onFoot: true, pickup: true, action: 'Collect parcel', reach: 2.6 },
        { name: `Drive to ${place.name}`, instruction: 'Follow the gold route and slow down by the delivery stop.',
          point: road.at(-1), path: road, onFoot: false },
        { name: place.name, instruction: `Take the ${parcel} to the person waiting on the pavement.`,
          point: place.point, onFoot: true, action: 'Hand over parcel', reach: 3.5 },
      ], { x: spawn[0], z: spawn[1], heading: initialHeading });
    },
  });

  function faceConversation(position, cameraOffset = 0) {
    const facing = Math.atan2(position.x - pedestrian.position.x, position.z - pedestrian.position.z);
    pedestrian.rotation.y = facing;
    if (view.mode === 2 || dragging) return;
    if (skyTrack) setSkyTrack();
    view.footYaw = facing + Math.PI;
    view.orbit = view.pitch = 0;
    if (cameraOffset) {
      const { x, z } = pedestrian.position;
      view.orbit = [cameraOffset, -cameraOffset, 0].find(offset => {
        const angle = view.footYaw + offset;
        return !worldBlocked(x + Math.sin(angle) * 3, z + Math.cos(angle) * 3, .3);
      }) ?? 0;
    }
  }

  function doNeighborhoodAction(pass = false) {
    if (state.driving || liveEvent || satire.active || story.speaking) return false;
    const action = neighborhood.interact(time, pass);
    if (!action) return false;
    faceConversation(action.position, -.36);
    if (action.result) notice(action.result);
    return true;
  }

  function facePlayer(target) {
    const player = state.driving ? car : pedestrian;
    if (skyTrack) setSkyTrack();
    const yaw = Math.atan2(player.position.x-target.x,player.position.z-target.z);
    view.mode = 0;
    view.pitch = 0;
    view.yaw = yaw;
    view.footYaw = yaw;
    view.followYaw = state.driving ? car.rotation.y + Math.PI : yaw;
    view.orbit = angleDelta(yaw,view.followYaw);
    view.orbitUntil = time + 2;
  }

  function handleAction(code) {
    if (code === 'KeyE' && boiler.act()) return;
    if (multiplayer.active && ['KeyE','KeyR','KeyG','KeyH'].includes(code)) {
      if (code==='KeyE') multiplayer.seat();
      if (code==='KeyG' && multiplayer.ready && !worldPaused()) {
        const target = multiplayer.nearbyPlayer((state.driving ? car : pedestrian).position);
        if (target) facePlayer(target);
        else notice('Share your location to meet up with a player.');
      }
      return;
    }
    if (code === 'KeyV') {
      void toggleFullscreen();
      return;
    }
    if (code === 'KeyG' || code === 'KeyH') {
      if (worldPaused() || disputes.act(code, time) || code === 'KeyH') return;
    }
    if (code === 'KeyF') {
      if (skyTrack) {
        setSkyTrack();
        return;
      }
      const player = state.driving ? car : pedestrian;
      const track = flights.findInSky(player.position);
      if (!track) {
        notice('No aircraft to look up at right now');
        return;
      }
      setSkyTrack(track);
      return;
    }
    if (code === 'KeyG' && !boiler.speaking && !satire.carrying && !eventCarrying()) {
      const lookout = character.trigger(state.driving, time, !story.speaking && !neighborhood.speaking && !satire.speaking);
      if (lookout) {
        faceConversation(lookout);
        view.pitch = clamp(Math.atan2(lookout.y - pedestrian.position.y - 1.35,
          Math.hypot(lookout.x - pedestrian.position.x, lookout.z - pedestrian.position.z)), -.25, .65);
      }
    }
    if (code === 'KeyR') reset();
    if (code === 'KeyC') {
      if (skyTrack) {
        setSkyTrack();
        return;
      }
      view.mode = (view.mode + 1) % (state.driving ? 3 : 4);
    }
    if (code !== 'KeyE') return;
    if (satire.act()) return;
    if (eventAction()) {
      advanceEvent();
      return;
    }
    if (readyToDeliver()) {
      state.step++;
      faceConversation(story.handoff(time), -.52);
      updateStop();
      award('A photo for Žika', jobPay.photo, 'story:photo');
      return;
    }
    if (courierActive() && !state.driving && story.action) {
      const { position, cameraOffset } = story.interact(time);
      faceConversation(position, cameraOffset);
      if (state.step === stops.length) updateStop();
      return;
    }
    if (doNeighborhoodAction()) return;
    if (!state.driving) {
      if (Math.hypot(pedestrian.position.x - car.position.x, pedestrian.position.z - car.position.z) <= 2.6) {
        view.orbit = view.yaw - car.rotation.y - Math.PI;
        view.followYaw = car.rotation.y + Math.PI;
        setMode(true, true);
      } else notice('Move closer to your car');
      return;
    }
    if (Math.abs(state.speed) > .65 || Math.hypot(state.kickX, state.kickZ) > .65) {
      notice('Stop the car to get out');
      return;
    }

    const heading = car.rotation.y;
    const x = car.position.x;
    const z = car.position.z;
    const options = [
      [heading + Math.PI / 2, width / 2 + .65], [heading - Math.PI / 2, width / 2 + .65],
      [heading + Math.PI / 2, width / 2 + 1.15], [heading - Math.PI / 2, width / 2 + 1.15],
      [heading + Math.PI, length / 2 + .415], [heading, length / 2 + .415],
    ];
    let exit;
    for (const [angle, distance] of options) {
      const dx = Math.sin(angle) * distance;
      const dz = Math.cos(angle) * distance;
      const px = x + dx;
      const pz = z + dz;
      if (blocked(px, pz, 0.37) || blocked(x + dx * 0.67, z + dz * 0.67, 0.32)) continue;
      exit ??= [px, pz];
      const offRoad = Math.abs(groundLevel(px, pz) - roadSurfaceHeight) > .025;
      const besideDoor = distance < 2;
      if (offRoad && besideDoor) {
        exit = [px, pz];
        break;
      }
    }
    if (!exit) {
      notice('Leave more room around the car');
      return;
    }
    const [px, pz] = exit;
    const goal = satire.active ? satire.target : destination;
    const towardGoal = goal ? Math.atan2(goal[0] - px, goal[1] - pz) : heading;
    const clearAhead = angle => [1.5, 3].every(distance => {
      const a = px + Math.sin(angle) * distance;
      const b = pz + Math.cos(angle) * distance;
      return !blocked(a, b, .38) && !nearCar(a, b);
    });
    const facing = [towardGoal, heading, heading + Math.PI].find(clearAhead) ?? heading;
    pedestrian.position.set(px, walkGround(px, pz), pz);
    pedestrian.rotation.y = facing;
    resetDriving(state);
    view.followYaw = view.yaw;
    view.footYaw = facing + Math.PI;
    view.orbit = 0;
    view.pitch = 0;
    setMode(false, true);
  }

  ui['flight-look'].addEventListener('click', () => handleAction('KeyF'));
  const boiler = createBoilerStory({scene,people,ground:walkGround,profile,world:document.getElementById('game'),
    car,sound,network:()=>multiplayer,navigation,notice,sit:()=>setMode(true,true),
    unlocked:()=>state.step>=stops.length || wallet.paid('story:photo'),
    markPaid:()=>award('Žika’s petrol money',400,'bojler:petrol'),
    startSolo() {
      clearEvent();satire.clear();neighborhood.track(false);character.cancel();disputes.cancel(time);
      state.exploring=true;state.parkStep=-1;selectedLandmark=undefined;updateStop();
    },
  });
  const worldPaused = () => boiler.ticketsOpen || playerSetup.open || multiplayer.open || cityMap.open || satire.open || events.open || economy.open || story.photoOpen || phone.open;
  const { pressed, clear } = setupInput(handleAction, () => {
    if (skyTrack) setSkyTrack();
  }, worldPaused);
  const toggleFullscreen = setupFullscreen({
    game: document.getElementById('game'), button: ui.fullscreen, label: ui['fullscreen-label'],
    feedback: ui['fullscreen-feedback'], openTab: ui['fullscreen-tab'],
    onChange() {
      clear();
      if (document.activeElement === ui.fullscreen) ui.world.focus({ preventScroll: true });
      requestAnimationFrame(resize);
    },
  });
  const phone = createPhone({ ui, pedestrian, pose, animate, onOpen() {
    clear();
    character.cancel();
    disputes.cancel(time);
    if (skyTrack) setSkyTrack();
    walking.set(0, 0);
    footSpeed = 0;
  } });
  ui['open-player-setup'].addEventListener('click', () => playerSetup.edit(multiplayer.active));
  multiplayer = createMultiplayer({ scene, assets:people, profile, terrain, ground:walkGround,
    staticCollision:cityWorld.colliderAt, pauseInput:clear, notice,facePlayer,routeTo:navigation.start,sound,
    onMissionComplete(mission,run) {
      if (mission.id==='photo') story.savePrint();
      if (mission.episode) satire.record(mission.episode.id);
      if (mission.event) events.record(mission.event);
      if (mission.pay) award(mission.title,mission.pay,mission.repeatable?`shared:${run}`:mission.payout);
    },
    async arrive(own, stillJoining) {
      await cityWorld.prepare(own.x,own.z);
      if (!stillJoining()) return;
      cityWorld.enter(own.x,own.z);
      clearEvent();
      satire.clear();
      neighborhood.track(false);
      navigation.clear();
      state.parkStep=-1;
      state.exploring=true;
      selectedLandmark=undefined;
      boiler.suspend();
      car.visible=false;
      fleet.setVisible(false);
      setMode(own.role!=='foot');
      pedestrian.position.set(own.x,walkGround(own.x,own.z),own.z);
      pedestrian.rotation.y=own.h;
      view.orbit=view.pitch=0;
      view.yaw=view.followYaw=view.footYaw=own.h+Math.PI;
      follow.copy(pedestrian.position);
      updateStop();
    },
    solo() {
      car.visible=true;
      fleet.setVisible(true);
      carName.textContent=starterCarName;
      reset();
    },
  });
  const axis = (positive, negative) => Number(pressed(positive)) - Number(pressed(negative));
  function drive(dt) {
    const throttle = axis('KeyW', 'KeyS');
    const steering = axis('KeyA', 'KeyD');
    handbrake = pressed('Space');
    const grip = 1 - (wallet.owns('tires') ? .12 : .26) * wetness.value;
    const brakeStrength = wallet.owns('brakes') ? 1.24 : 1;
    const pose = driveYugo(state, { x: car.position.x, z: car.position.z, heading: car.rotation.y },
      { throttle, steering, handbrake, grip, brakeStrength, profile: starterCar.drive }, colliderAt, dt);
    engineLoad = pose.brakeLights ? 0 : Math.abs(throttle);
    setBraking(pose.brakeLights);
    tripDistance += Math.abs(state.travel);
    state.lift = damp(state.lift, groundLevel(pose.x, pose.z) - roadSurfaceHeight, 13, dt);
    terrain.place(car, pose.x, pose.z, pose.heading, pose.axle, state.pitch, state.roll, state.lift);
    for (const wheel of wheels) wheel.rotation.x += state.travel / wheelRadius;
    for (const wheel of frontWheels) wheel.rotation.y = state.steer;
    return pose.impacts;
  }

  function nearCar(x, z) {
    return playerCollider.distance(x, z) < .38;
  }

  function walk(dt) {
    if (disputes.animatePlayer(time, dt)) {
      walking.set(0, 0);
      footSpeed = footBank = 0;
      sound.footstep(0);
      return;
    }
    const up = axis('KeyW', 'KeyS');
    const right = axis('KeyD', 'KeyA');
    const movement = Math.hypot(up, right);
    if (movement && view.mode === 3) {
      view.mode = 0;
      view.yaw = view.footYaw;
      view.orbit = view.pitch = 0;
    }
    if (character.move(time, dt, movement > 0)) {
      walking.set(0, 0);
      footSpeed = 0;
      footBank = 0;
      sound.footstep(0);
      animate('idle', dt);
      character.applyPose(time);
      return;
    }
    const yaw = view.yaw;
    const dx = right * Math.cos(yaw) - up * Math.sin(yaw);
    const dz = -right * Math.sin(yaw) - up * Math.cos(yaw);
    const running = pressed('ShiftLeft') || pressed('ShiftRight') || pressed('Space');
    const pace = satire.carrying || eventCarrying() ? settings.walk * .73 : running ? settings.run : settings.walk;
    const speed = movement ? pace / movement : 0;
    const pullingAgainstMotion = walking.x * dx + walking.y * dz < 0;
    const response = !movement || pullingAgainstMotion ? 23 : running ? 10 : 17;
    walking.x = damp(walking.x, dx * speed, response, dt);
    walking.y = damp(walking.y, dz * speed, response, dt);
    if (walking.lengthSq() < .0001) walking.set(0, 0);
    const previousX = pedestrian.position.x;
    const previousZ = pedestrian.position.z;
    const clear = (x, z) => !blocked(x, z, .37) && !nearCar(x, z);
    const distance = walking.length() * dt;
    const steps = Math.max(1, Math.ceil(distance / .15));
    const stepX = walking.x * dt / steps;
    const stepZ = walking.y * dt / steps;
    let x = previousX;
    let z = previousZ;
    for (let i = 0; distance > 0 && i < steps; i++) {
      if (clear(x + stepX, z + stepZ)) {
        x += stepX;
        z += stepZ;
      } else {
        const clearX = stepX !== 0 && clear(x + stepX, z);
        const clearZ = stepZ !== 0 && clear(x, z + stepZ);
        if (clearX && (!clearZ || Math.abs(stepX) >= Math.abs(stepZ))) x += stepX;
        else if (clearZ) z += stepZ;
      }
    }
    pedestrian.position.set(x, damp(pedestrian.position.y, walkGround(x, z), 27, dt), z);
    const movedX = pedestrian.position.x - previousX;
    const movedZ = pedestrian.position.z - previousZ;
    const travel = Math.hypot(movedX, movedZ);
    footSpeed = dt > 0 ? travel / dt : 0;
    const sprinting = footSpeed > 3.5;
    sound.footstep(travel, pedestrian.position, sprinting);
    const facing = footSpeed > .18 ? Math.atan2(movedX, movedZ) : Math.atan2(dx, dz);
    const turn = movement || footSpeed > .18 ? angleDelta(facing, pedestrian.rotation.y) : 0;
    pedestrian.rotation.y += damp(0, turn, sprinting ? 11 : 19, dt);
    footBank = damp(footBank, clamp(-turn * footSpeed * .038, -.12, .12), 10, dt);
    animate(footSpeed < .16 ? 'idle' : sprinting ? 'run' : 'walk', dt, footSpeed);
    if (Math.abs(footBank) > .003) pose.bank(footBank);
    satire.poseCarry();
    if (eventCarrying()) {
      pose.reach('left', .18, 1.16, .43, 1);
      pose.reach('right', -.18, 1.16, .43, 1);
    }
  }

  function project(element, x, y, z) {
    projection.set(x, y, z).project(camera);
    if (projection.z < -1 || projection.z > 1 || Math.abs(projection.x) > 0.91 || Math.abs(projection.y) > 0.75) {
      element.hidden = true;
      return;
    }
    element.hidden = false;
    element.style.left = `${(projection.x + 1) * 50}%`;
    element.style.top = `${(1 - projection.y) * 50}%`;
  }

  function updateHUD(player, lightsAhead, warning) {
    const { x, z } = player.position;
    character.update(time, player.position);
    navigation.update(time, state.driving, player.position);
    const disputeAction = disputes.action;
    const [streetLabel, touchLabel] = multiplayer.active ? ['Look at player', 'Player']
      : disputeAction ? [disputeAction, disputeAction === 'Move closer' ? 'Closer' : disputeAction]
      : character.label(state.driving);
    if (ui['street-action-label'].textContent !== streetLabel) {
      ui['street-action-label'].textContent = streetLabel;
      ui['street-action-touch'].textContent = touchLabel;
      ui['street-action-touch'].setAttribute('aria-label', streetLabel);
    }
    if (state.driving) updateInstruments(state.speed, tripDistance, handbrake, lightsAhead, warning);
    const trackingNeighborhood = neighborhoodFocus();
    ui['park-walk'].hidden = Boolean(liveEvent) || trackingNeighborhood || (!parkActive() && !parkNear(x, z));
    const deliverable = readyToDeliver();
    ui['deliver-parcel'].hidden = !deliverable;
    const stage = eventStage();
    const action = eventAction();
    ui['event-action'].hidden = !action;
    if (action && ui['event-action'].textContent !== action) ui['event-action'].textContent = action;
    for (const [id, label] of [['neighborhood-action', neighborhood.action], ['neighborhood-alternative', neighborhood.alternative]]) {
      ui[id].hidden = !label;
      if (label && ui[id].textContent !== label) ui[id].textContent = label;
    }
    ui['unpin-neighborhood'].hidden = !trackingNeighborhood || Boolean(neighborhood.action);
    const sharedJob=multiplayer.jobGuide();
    ui['shared-missions-open'].hidden=!multiplayer.ready || boiler.active;
    ui['shared-mission-route'].hidden=!sharedJob?.shared || !sharedJob.point || boiler.active;
    ui['shared-mission-leave'].hidden=!sharedJob?.shared || boiler.active;
    for (const [id,label] of [['shared-mission-action',sharedJob?.shared && sharedJob.action],
      ['shared-mission-alternative',sharedJob?.alternative]]) {
      ui[id].hidden=!label || boiler.active;
      if (label && ui[id].textContent!==label) ui[id].textContent=label;
    }
    const interaction = boiler.action ?? (multiplayer.active ? sharedJob?.action ?? (state.driving ? 'Exit car' : 'Take a seat') : action ?? (state.driving ? 'Exit car' : satire.interaction ??
      (deliverable ? 'Hand over photo' : story.action ?? neighborhood.action ?? 'Enter car')));
    if (multiplayer.active) {
      const progress=sharedJob?.progress??'';
      if(ui.progress.textContent!==progress) ui.progress.textContent=progress;
      if(ui['mission-type'].textContent!=='Belgrade online') ui['mission-type'].textContent='Belgrade online';
      const title=sharedJob?.title??(multiplayer.role==='passenger'?'Passenger':multiplayer.role==='driver'?'Driver':'On foot');
      if (ui.destination.textContent!==title) ui.destination.textContent=title;
      const details=sharedJob?.detail??(multiplayer.role==='foot'?'Approach a parked car and press E.':'Stop the car before stepping out.');
      if (ui.instruction.textContent!==details) ui.instruction.textContent=details;
      ui['park-walk'].hidden=true;
    }
    if (ui['interact-label'].textContent !== interaction) ui['interact-label'].textContent = interaction;
    if (!ui.notice.hidden && time - lastNotice > 2.8) ui.notice.hidden = true;
    if (!state.driving) {
      const site = sites.find(site => (
        !visits.visited.has(site.id) || (site === selectedLandmark && !landmarkArrived)
      ) && Math.hypot(x - site.visit[0], z - site.visit[1]) < 6);
      if (site) {
        if (!visits.visited.has(site.id)) {
          visits.record(site.id);
          notice(`${site.name} visited`);
        }
        if (site === selectedLandmark) {
          landmarkArrived = true;
          updateStop();
        }
      }
    }

    const sharedPoint=sharedJob?.point;
    const goal = boiler.active ? boiler.goal : sharedPoint?[sharedPoint.x,sharedPoint.z]:
      satire.active ? satire.target : trackingNeighborhood ? neighborhood.goal : destination;
    if (time - lastMap >= 0.065) {
      const target = goal && Math.hypot(x-goal[0],z-goal[1]) < 650 ? goal : undefined;
      const route = multiplayer.active ? sharedJob?.path : satire.active ? satire.path : trackingNeighborhood ? neighborhood.chapter.path : stage?.path ?? stop?.path;
      if (!flights.draw()) drawMinimap(x, z, player.rotation.y, route,
        target, transit.markers, events.markers, navigation.minimap, multiplayer.miniPlayers());
      lastMap = time;
    }
    if (time - lastStreet >= 0.35) {
      const core = cityWorld.inCore(x,z);
      const street = core ? streetNear(namedRoads, x, z) : cityWorld.street(x,z);
      ui.street.textContent = core && street === 'Stari Grad' && x < -360 && z < -425 ? 'Belgrade Fortress' : street;
      const district = core ? 'Stari Grad' : cityWorld.district(x,z);
      if (ui['district-name'].textContent !== district) ui['district-name'].textContent = district;
      if (!liveEvent && !satire.active && ui.notice.hidden) {
        const nearby = events.markers.find(marker => !spottedEvents.has(marker.id) &&
          Math.hypot(x - marker.point[0], z - marker.point[1]) < 95);
        if (nearby) {
          spottedEvents.add(nearby.id);
          notice(`City event nearby · ${nearby.name}`);
        }
      }
      lastStreet = time;
    }

    if (view.mode === 2) project(ui['player-pin'], x, player.position.y + (state.driving ? 3.6 : 3.2), z);
    else ui['player-pin'].hidden = true;
    story.project(project, player.position);
    neighborhood.project(project, player.position, state.driving, trackingNeighborhood);
    for (const landmark of landmarks) {
      if (Math.hypot(x - landmark.x, z - landmark.z) < 98) {
        project(landmark.element, landmark.x, landmark.y, landmark.z);
      } else landmark.element.hidden = true;
    }
    if (boiler.active) {
      checkpoint.group.visible=false;
      if (goal && Math.hypot(x-goal[0],z-goal[1])<150) {
        project(ui.waypoint,goal[0],walkGround(...goal)+2,goal[1]);
        ui.waypoint.lastElementChild.textContent=boiler.action ?? Math.round(Math.hypot(x-goal[0],z-goal[1]))+' m';
      } else ui.waypoint.hidden=true;
      return;
    }
    if (satire.active) {
      satire.project(project,x,z);
      if (goal && (!satireMarker || goal[0] !== satireMarker[0] || goal[1] !== satireMarker[1])) {
        satireMarker = goal;
        checkpoint.place(...goal,!satire.drivingStage);
      }
      checkpoint.group.visible = Boolean(goal);
      const meters = goal ? Math.hypot(x-goal[0],z-goal[1]) : Infinity;
      if (meters > 125) ui.waypoint.hidden = true;
      else {
        project(ui.waypoint,goal[0],walkGround(...goal)+2.15,goal[1]);
        if (!ui.waypoint.hidden) ui.waypoint.lastElementChild.textContent = `${Math.round(meters)} m`;
      }
      return;
    }
    satireMarker = undefined;
    if (multiplayer.active) {
      if (!sharedPoint || Math.hypot(x-sharedPoint.x,z-sharedPoint.z)>125) ui.waypoint.hidden=true;
      else {
        project(ui.waypoint,sharedPoint.x,walkGround(sharedPoint.x,sharedPoint.z)+2,sharedPoint.z);
        if (!ui.waypoint.hidden) ui.waypoint.lastElementChild.textContent=sharedJob.action
          ? `E · ${sharedJob.action}` : sharedPoint.name;
      }
      return;
    }
    if (trackingNeighborhood) return;
    if (!destination) return;
    const meters = Math.hypot(x - destination[0], z - destination[1]);
    if (stage && !stage.action && state.driving && meters < 9 && Math.abs(state.speed) <= 30 / 3.6) {
      advanceEvent();
      return;
    }
    if (stop && (parkActive() ? !state.driving && meters < 4.8 : !onFootDelivery() && meters < 8)) {
      if (parkActive()) {
        state.parkStep++;
        if (!parkActive()) notice('Akademski park walk complete');
      } else state.step++;
      updateStop();
      return;
    }

    if (meters > 120 && view.mode !== 2) ui.waypoint.hidden = true;
    else project(ui.waypoint, destination[0], walkGround(...destination) + (view.mode === 2 ? 1.1 : 2.15), destination[1]);
    if (!ui.waypoint.hidden) ui.waypoint.lastElementChild.textContent = action ? `E · ${action}`
      : deliverable ? 'E · Hand over photo' : `${Math.round(meters)} m`;
  }

  function updateCamera(player, dt) {
    follow.lerp(player.position, 1 - Math.exp(-dt * (state.driving ? 15 : 19)));
    if (skyTrack && !flights.includes(skyTrack)) setSkyTrack();
    if (skyTrack) {
      camera = chase;
      chase.position.set(follow.x, follow.y + 2.65, follow.z);
      const skyFov = chase.aspect < .8 ? 38 : 29;
      if (chase.fov !== skyFov) {
        chase.fov = skyFov;
        chase.updateProjectionMatrix();
      }
      camera.lookAt(skyTrack.position);
      camera.updateMatrixWorld();
      return;
    }
    if (view.mode === 3 && !phone.open) {
      camera = portraitCamera;
      const heading = pedestrian.rotation.y;
      const clearAngle = [-.28, .32, -.68, .72, 0].find(offset => [.56, 1.14].every(distance =>
        !worldBlocked(follow.x + Math.sin(heading + offset) * distance,
          follow.z + Math.cos(heading + offset) * distance, .16)));
      view.yaw = heading + (clearAngle ?? 0);
      const reach = clearAngle === undefined ? .63 : 1.14;
      camera.position.set(follow.x + Math.sin(view.yaw) * reach, follow.y + 1.65, follow.z + Math.cos(view.yaw) * reach);
      target.set(follow.x, follow.y + 1.55, follow.z);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return;
    }
    camera = view.mode === 2 ? overhead : chase;
    const speed = Math.abs(state.speed);
    const desired = state.driving ? car.rotation.y + Math.PI + state.steer * Math.min(.4, speed * .027) : view.footYaw;
    view.followYaw += damp(0, angleDelta(desired, view.followYaw), state.driving ? 5.8 : 9, dt);
    if (state.driving && !dragging && time > view.orbitUntil && speed > 1.8) {
      view.orbit = damp(angleDelta(view.orbit, 0), 0, 4.3, dt);
      view.pitch = damp(view.pitch, 0, 4.3, dt);
    }
    if (view.mode === 2) {
      view.yaw = settings.firstCamera;
      target.set(follow.x - 10, follow.y + 5, follow.z - 14);
      overhead.position.set(follow.x + Math.sin(view.yaw) * 111, follow.y + 116, follow.z + Math.cos(view.yaw) * 111);
    } else {
      view.yaw = view.followYaw + view.orbit;
      const wide = view.mode === 1;
      const portrait = chase.aspect < .8;
      const phoneView = phone.open && !state.driving;
      const sin = Math.sin(view.yaw);
      const cos = Math.cos(view.yaw);
      const pace = state.driving ? clamp(speed / 26, 0, 1) : clamp((footSpeed - 2.4) / 3.2, 0, 1);
      const lookingUp = THREE.MathUtils.smoothstep(view.pitch, .16, .65);
      const fov = damp(chase.fov, view.baseFov + pace * (state.driving ? 8 : 4) + 15 * lookingUp, 7, dt);
      if (Math.abs(chase.fov - fov) > .002) {
        chase.fov = fov;
        chase.updateProjectionMatrix();
      }
      const reach = phoneView ? 2.65 : state.driving ? (wide ? 9.3 : 5.85) + pace * 1.65 : (wide ? 5.15 : 3.9) + pace * .36;
      const extraReach = (portrait ? state.driving ? 1.65 : .72 : 0) + lookingUp * 3.2;
      view.distance = damp(view.distance, reach + extraReach, 10, dt);
      let arm = view.distance;
      const shoulder = phoneView ? -.56 : state.driving ? (wide || portrait ? 0 : .43) : wide ? .3 : portrait ? .4 : .72;
      view.shoulder = damp(view.shoulder, shoulder, 9, dt);
      if (worldBlocked(follow.x + cos * view.shoulder, follow.z - sin * view.shoulder, .22)) view.shoulder = 0;
      const offset = view.shoulder;
      for (let check = .95; check < arm + .4; check += .4) {
        const distance = Math.min(check, arm);
        const x = follow.x + sin * distance + cos * offset;
        const z = follow.z + cos * distance - sin * offset;
        const traffic = fleet.blocked(x, z, .24) || transit.blocked(x, z, .32);
        if (traffic || worldBlocked(x, z, .27)) {
          arm = Math.max(.68, distance - .42);
          break;
        }
      }
      view.arm = Math.min(arm, damp(view.arm, arm, 5.5, dt));
      arm = view.arm;
      const tight = 1 - THREE.MathUtils.smoothstep(arm, .72, state.driving ? 4.0 : 2.45);
      const height = state.driving ? wide ? 4.65 : 2.37 + pace * .42 : wide ? 2.8 : 2.04 + pace * .18;
      view.height = damp(view.height, height, 8, dt);
      const lift = tight * (state.driving ? .9 : .27);
      const x = follow.x + sin * arm + cos * offset;
      const z = follow.z + cos * arm - sin * offset;
      chase.position.set(x, Math.max(follow.y + view.height, terrain.height(x, z) + view.height - .22) + lift, z);
      view.gaze = damp(view.gaze, phoneView ? .9 : state.driving ? 5.8 + pace * 3.7 : 1.95 + pace * .65, 8, dt);
      view.focusHeight = damp(view.focusHeight, state.driving ? portrait ? .98 : 1.18 : 1.28, 8, dt);
      const lookAhead = THREE.MathUtils.lerp(view.gaze, .22, tight);
      target.set(follow.x - sin * lookAhead + cos * offset * .64, follow.y + view.focusHeight * (1 - .36 * tight),
        follow.z - cos * lookAhead - sin * offset * .64);
      target.y += Math.tan(view.pitch) * Math.hypot(target.x - x, target.z - z);
      if (state.driving && !reducedMotion.matches) target.y -= state.cameraJolt;
    }
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  function updateOnlinePlayer(dt,now,paused) {
    const throttle=axis('KeyW','KeyS');
    const steering=axis('KeyA','KeyD');
    const speed=Math.max(1,Math.hypot(throttle,steering));
    const right=-steering;
    const yaw=view.yaw;
    multiplayer.update(dt,now,paused ? [0,0,0,0,0] : [
      throttle,steering,Number(pressed('Space') || pressed('ShiftLeft') || pressed('ShiftRight')),
      (right*Math.cos(yaw)-throttle*Math.sin(yaw))/speed,
      (-right*Math.sin(yaw)-throttle*Math.cos(yaw))/speed,
    ]);
    const net=multiplayer.view();
    if (!net) return;
    const inside=net.role!=='foot';
    if (state.driving!==inside) {
      setMode(inside,true);
      view.mode=0;
      view.orbit=view.pitch=0;
      if (!inside) view.footYaw=net.heading+Math.PI;
    }
    if (inside) {
      const name=vehicleSpecs(net.model).name;
      if (carName.textContent!==name) carName.textContent=name;
      Object.assign(state,net.drive);
      const axle=vehicleSpecs(net.model).wheelbase/2;
      terrain.place(car,net.x,net.z,net.heading,axle,state.pitch,state.roll);
      selectDriverCar(net.vehicle ?? car);
      driver.update(dt,state,net.role==='driver'&&!paused?Math.abs(throttle):0,net.role==='passenger');
      engineLoad=net.role==='driver'&&!paused?Math.abs(throttle):0;
    } else {
      const distance=Math.hypot(net.x-pedestrian.position.x,net.z-pedestrian.position.z);
      pedestrian.position.set(net.x,walkGround(net.x,net.z),net.z);
      pedestrian.rotation.y=net.heading;
      footSpeed=net.speed;
      animate(footSpeed>.18?footSpeed>3.5?'run':'walk':'idle',dt,footSpeed);
      sound.footstep(distance<.6?distance:0,pedestrian.position,footSpeed>3.5);
    }
  }

  function loop(now) {
    const dt = lastTime === undefined ? 0 : Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    time += dt;
    const paused = worldPaused();
    let impacts;
    if (multiplayer.active) updateOnlinePlayer(dt,now,paused);
    else if (!paused) {
      if (state.driving) impacts = drive(dt);
      else walk(dt);
    }
    if (state.driving && !multiplayer.active) driver.update(dt, state, paused ? 0 : engineLoad);

    const player = state.driving ? car : pedestrian;
    phone.update(dt, state.driving);
    boiler.update(dt,player.position,state.driving,state.speed,paused || document.hidden);
    story.update({ time, dt, active: courierActive(), step: state.step, driving: state.driving, player: player.position,
      speed: state.speed, footSpeed, paused, showPhoto: !liveEvent && !satire.active });
    neighborhood.update({ time, dt, position: player.position, driving: state.driving, paused,
      available: !boiler.active && !liveEvent && !satire.active && !story.speaking });
    disputes.update(time, dt, !state.driving && !paused && !liveEvent && !satire.active &&
      !boiler.active && !story.speaking && !neighborhood.speaking && !skyTrack, events.traffic);
    if (neighborhood.consumeChange()) updateStop();
    if (impacts?.length) {
      for (const { collider, speed, side } of impacts) {
        sound.bump(speed, collider.kind, side);
        character.impact(collider.kind, time, !satire.active && !liveEvent && !story.speaking ? collider.driver : undefined);
      }
    }
    const warning = warningLights.update(dt, { driving: state.driving, paused, revs: state.revs, handbrake,
      serviced: wallet.owns('service') }, lamp => {
      if (!boiler.speaking && !satire.active && !liveEvent && !story.speaking) character.dashboard(lamp, time);
    });
    cityWorld.update(player.position.x, player.position.z);
    weather.updateClock();
    transit.update(player.position);
    const trafficDialogue = !boiler.speaking && state.driving && !paused && !satire.active && !liveEvent && !story.speaking;
    const waitingDriver = multiplayer.active ? undefined : fleet.update(dt, player.position, transit.blocked, trafficDialogue ? state.speed : null,
      scenery.blocked, playerCollider, sidewalk.crossingOccupied);
    if (waitingDriver) waitingDriver.reported = character.traffic(waitingDriver, 'blocked', time);
    flights.update();
    updateCamera(player, dt);
    scenery.updateTrees(camera.position, time, weather.acoustics.windX, weather.acoustics.windZ);
    cafePatrons.update(time, dt, player.position, weather.acoustics);
    const closeCall = sidewalk.update(time, dt, player.position, car, state.driving && !paused ? state.speed : 0);
    if (closeCall && trafficDialogue) character.traffic(closeCall, 'close-pass', time);
    satire.update(dt,paused);
    const receiver = delivery.pedestrian.position;
    if (delivery.pedestrian.visible && Math.hypot(player.position.x - receiver.x, player.position.z - receiver.z) < 60) {
      delivery.animate('idle', dt);
    }
    const darkness = weather.render(dt, camera, follow);
    sound.update({
      position: player.position, yaw: view.yaw, driving: state.driving, speed: state.speed,
      throttle: paused ? 0 : engineLoad, revs: state.revs, shift: state.shift,
      slip: state.slip, weather: weather.acoustics, paused, quiet: story.quiet,
      engineProfile: (multiplayer.own ? vehicleSpecs(multiplayer.own.model) : starterCar).sound,
      engineOrigin: multiplayer.ready && !state.driving ? multiplayer.enginePosition ?? null : car.position,
    });
    face.update(dt, footSpeed);
    flights.render(camera, darkness, wetness.value);
    updateHUD(player, darkness > 0.12, warning);
    if (multiplayer.active) multiplayer.projectLabels(project,player.position);
    renderCity(scene, camera);
    requestAnimationFrame(loop);
  }

  window.addEventListener('resize', resize);
  resize();
  reset();
  loop(performance.now());
}

async function init() {
  const loading = createLoadingScreen();
  let renderScene;
  try {
    renderScene = makeScene();
  } catch (error) {
    console.error(error);
    loading.fail('WebGL 2 couldn’t start. Check that hardware acceleration is enabled, then reload.');
    return;
  }

  try {
    const { scene, renderer, sun, ambient } = renderScene;
    const loadData = file => fetch(`${import.meta.env.BASE_URL}data/${file}`).then(response => {
      if (!response.ok) throw new Error(`${file} failed to load: ${response.status}`);
      return response.json();
    });
    const mapFiles = [loadData('stari-grad.json'), loadData('elevation.json'), cityManifest(), loadGardos()];
    const trackMap = countCompletedLoads(mapFiles.length, fraction => loading.report('map', fraction));
    const [[map, elevations, manifest, gardos], textures, sourceModels] = await Promise.all([
      Promise.all(mapFiles.map(file => file.then(trackMap))),
      loadMaterials(renderer, scene, fraction => loading.report('materials', fraction)),
      loadSourceModels(fraction => loading.report('models', fraction)),
    ]);
    const centerTerrain = createTerrain(elevations);
    const wetness = { value: 0 };
    const vehicleWeather = { wetness, snow: { value: 0 } };
    const cityWorld = createCityWorld({ scene, manifest, center: map, terrain: centerTerrain, textures, wetness, gardos });
    await cityWorld.prepare(...spawn);
    loading.report('city', .5);
    const { terrain, blocked: worldBlocked } = cityWorld;
    const layout = buildCity(scene, map, textures, centerTerrain, wetness);
    const lightFortress = buildFortress(scene, map, centerTerrain, textures);
    void placeCityScans(scene, centerTerrain).catch(error => console.warn('Makedonska scan unavailable', error));
    const scenery = dressStreets(scene, map, centerTerrain, worldBlocked, layout, sourceModels,
      [textures.treeSide, textures.treeFront], textures.linden, [textures.parkShrub, textures.parkBloom]);
    placeFountain(scene, sourceModels.fountain, centerTerrain, map.fountain);
    const fleet = buildFleet(scene, map, worldBlocked, centerTerrain, sourceModels, vehicleWeather);
    const transit = createTransit(scene, terrain, ui['transit-status']);
    loading.report('city');
    const playerSetup = createPlayerSetup(sourceModels);
    const profile = await playerSetup.choose();
    const isYugo = profile.carModel === 'yugo';
    const vehicle = isYugo ? sourcedCar(sourceModels.yugo, 'yugo', '#954136') : buildClassicCar(profile.carModel);
    const { car } = vehicle;
    const spec = vehicleSpecs(profile.carModel);
    if (isYugo) {
      addYugoRoofRack(car);
      dullYugoWheels(vehicle.wheels);
      finishVehicle(car, spec, { age: 1, dirt: .91, seed: 2.3, hero: true }, vehicleWeather);
    }
    addSerbianPlates(car, { region: ['BG', 'БГ'], serial: '055', suffix: 'KR' }, { detailed: true });
    addVehicleContact(car, spec.width, spec.length);
    scene.add(car);
    const weather = createWeather({
      scene, renderer, sun, ambient, car, scenery, wetness, snowWear: vehicleWeather.snow, lightFortress,
      button: ui['city-mode'], status: ui.weather, clockLabel: ui['phone-clock'],
    });
    const flights = createFlights(scene, elevations.originMeters, ui['flight-mode'], ui['flight-status'], ui.map);
    const radio = createRadio();
    const groundLevel = (x,z) => cityWorld.inCore(x,z) ? layout.groundLevel(x,z) : cityWorld.groundLevel(x,z);
    launch({ map, manifest, cityWorld, terrain, groundLevel, worldBlocked, fleet, scenery, profile, playerSetup,
      people: sourceModels, scene, renderer, weather, transit, flights, radio, wetness, ...vehicle });
    loading.complete();
  } catch (error) {
    console.error(error);
    loading.fail('The city couldn’t finish loading. Reload the game to try again.');
  }
}

init();
