import { cameraRayFloor, sweepCameraArm } from './camera-arm.js';
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { addSidewalkTraffic } from './actors.js';
import { createSourceModels, placeFountain, prepareTrafficMaterial } from './asset-models.js';
import { bindCameraInput } from './camera-input.js';
import { createCameraLook } from './camera-look.js';
import { createCarDriver } from './car-driver.js';
import { buildCity } from './city.js';
import { landmarkVisits } from './city-landmarks.js';
import { setupCityMap } from './city-map.js';
import { createNavigation } from './navigation.js';
import { createCafePatrons } from './cafe-patrons.js';
import { createMultiplayer, selectedGarageModel } from './multiplayer.js';
import { createCityRenderer } from './city-renderer.js';
import { setupCityEvents } from './city-events.js';
import { cityManifest, createCityWorld } from './city-world.js';
import { freezeStaticTransforms } from './city-tile-builder.js';
import { placeCityScans } from './city-scans.js';
import { vehicleCollider } from './collision-shapes.js';
import { angleDelta, damp, resetDriving } from './driving.js';
import { createDrivingCameraArm } from './driving-camera-arm.js';
import { setupHornInput } from './horn-input.js';
import { localWallet } from './economy.js';
import { photoSheets } from './frontages.js';
import { createFlights } from './flights.js';
import { buildFortress } from './fortress.js';
import { setupFullscreen } from './fullscreen.js';
import { buildMinimap, streetNear, ui } from './hud.js';
import sites from './landmark-sites.json';
import { clearSight } from './sightline.js';
import { nearRoadwork } from './roadworks.js';
import { countCompletedLoads, createLoadingScreen } from './loading-screen.js';
import { blockedRecovery, counterWindow, guardBreakRecovery, hitStagger, knockdownTime, meleeActiveTime, meleeStyle, meleeTarget, punchDuration, punchForce, punchWindup, sampleMeleeTargets } from './melee.js';
import { createMeleeImpact } from './melee-impact.js';
import { holdMeleePose, poseMelee } from './melee-poses.js';
import { neighborhoodFootTraffic } from './neighborhood-sites.js';
import { createNpcMelee } from './npc-melee.js';
import { makePoliceOfficer, posePolice } from './police-officer.js';
import { advancePolice, dispatchPolice, policeWarning } from './police-response.js';
import { crossingThreat } from './pedestrian-route.js';
import { createPhone } from './phone.js';
import { makePlayerAvatar } from './player-avatars.js';
import { createRemarkReactions, getPlayerRemark, playerRemarks, trafficThreatensWalker, walkerCrossingAhead } from './player-remarks.js';
import { playerCharacters } from './player-identity.js';
import { createPlayerSetup } from './player-setup.js';
import { createRadio } from './radio.js';
import { spawn, initialHeading } from './route.js';
import { dressStreets } from './street-dressing.js';
import { treeCardSpans } from './urban-canopy.js';
import { createTerrain } from './terrain.js';
import { createTransit } from './transit.js';
import { createRail } from './rail.js';
import { boardingDistance, canStepOutOfCar, vehicleSpecs } from './vehicles.js';
import { createWalkFraming } from './walk-camera.js';
import { createWeather } from './weather.js';
import { createWorldAudio, prepareWorldAudio } from './world-audio.js';
import { createVehicleInstruments } from './vehicle-instruments.js';
import { createYugoWarningLights } from './yugo-warning-lights.js';

const settings = {
  firstCamera: 0.59,
};
const keyMap = {
  ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD',
};
const actions = new Set(['KeyE', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyL', 'KeyC', 'KeyV', 'KeyZ', 'KeyX']);
const heldKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyK', 'Space', 'ShiftLeft', 'ShiftRight']);
const clamp = THREE.MathUtils.clamp;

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

async function uploadTexture(renderer, texture, bitmap) {
  const { width, height } = bitmap;
  const strip = new THREE.Texture();
  const position = new THREE.Vector2();
  const rows = Math.max(1, Math.floor(512 * 1024 / (width * 4)));
  // Allocate mip storage without uploading pixels. Keep the preview bound while filling the new texture.
  texture.source = new THREE.TextureSource({ width, height });
  texture.source.dataReady = false;
  texture.flipY = false;
  texture.mipmapsAutoUpdate = false;
  texture.needsUpdate = true;
  try {
    await new Promise(requestAnimationFrame);
    renderer.initTexture(texture);
    for (let y = 0; y < height; y += rows) {
      const count = Math.min(rows, height - y);
      const pixels = await createImageBitmap(bitmap, 0, y, width, count, {
        colorSpaceConversion: 'none', premultiplyAlpha: 'none',
      });
      try {
        await new Promise(requestAnimationFrame);
        strip.image = pixels;
        texture.mipmapsAutoUpdate = y + count === height;
        renderer.copyTextureToTexture(strip, texture, null, position.set(0, y));
      } finally {
        pixels.close();
      }
    }
    // Keep decoded pixels available if WebGL has to restore its textures after a lost context.
    texture.image = bitmap;
    texture.source.dataReady = true;
  } catch (error) {
    bitmap.close();
    texture.dispose();
    throw error;
  }
}

async function replaceTexture(renderer, preview, bitmap, url) {
  const full = preview.clone();
  await uploadTexture(renderer, full, bitmap);
  await new Promise(requestAnimationFrame);
  // Keep the texture object shared by instanced props, skinned actors and shadow materials.
  preview.dispose();
  preview.source = full.source;
  preview.flipY = full.flipY;
  preview.name = url;
  // Reuse the storage allocated with automatic mipmaps disabled during the strip uploads.
  preview.mipmapsAutoUpdate = false;
  renderer.initTexture(preview);
  preview.mipmapsAutoUpdate = full.mipmapsAutoUpdate;
  full.dispose();
  const close = () => {
    bitmap.close();
    preview.removeEventListener('dispose', close);
  };
  preview.addEventListener('dispose', close);
}

function loadMaterials(renderer, scene, onProgress) {
  const loader = new THREE.TextureLoader();
  const names = {
    asphalt: 'asphalt.jpg', asphaltNormal: 'asphalt-normal.jpg', roadWear: 'road-wear.webp', crosswalkWear: 'crosswalk-wear.webp',
    paving: 'paving.jpg', pavingNormal: 'paving-normal.jpg',
    setts: 'sett-paving.jpg', settsNormal: 'sett-paving-normal.jpg',
    stucco: 'stucco.jpg', stuccoNormal: 'stucco-normal.jpg', tiles: 'tiles.webp', grass: 'grass.jpg',
    gravel: 'roadside-gravel.webp', roadsideLeaves: 'roadside-leaves.webp',
    heritage: 'heritage-facades.webp', modern: 'modern-facades.webp', cityFacade: 'city-facades.webp?v=2',
    museum: 'landmarks/museum.webp', theatre: 'landmarks/theatre.webp', rectorate: 'landmarks/rectorate.webp',
    museumVasina: 'landmarks/museum-vasina.jpg', mural: 'landmarks/zmaj-jovina-mural.jpg',
    photographed: 'landmarks/stari-grad-frontages.webp',
    ...Object.fromEntries(photoSheets.map(sheet => [sheet.key, sheet.file])),
    treeAtlas: 'street-tree-atlas.webp',
    linden: 'linden-branch.webp',
    parkShrub: 'park-shrub.webp', parkBloom: 'park-bloom.webp',
    fortressStone: 'fortress-stone.jpg', fortressStoneNormal: 'fortress-stone-normal.jpg',
  };
  // Keep the closest landmark photos at full detail. The previews use the original UV layout.
  const progressive = ['heritage', 'modern', 'asphaltNormal', 'pavingNormal', 'settsNormal', 'stuccoNormal',
    'rectorate', 'museumVasina', 'mural', 'photographed',
    ...photoSheets.map(sheet => sheet.key), 'fortressStone', 'fortressStoneNormal', 'linden'];
  const track = countCompletedLoads(Object.keys(names).length + 2, onProgress);
  const texturePath = `${import.meta.env.BASE_URL}textures/`;
  const hdrLoader = new HDRLoader();
  const environment = hdrLoader.loadAsync(texturePath + 'urban.hdr').catch(async error => {
    if (!(error instanceof TypeError)) throw error;
    await new Promise(resolve => setTimeout(resolve, 200));
    return hdrLoader.loadAsync(texturePath + 'urban.hdr');
  }).then(hdr => {
    const generator = new THREE.PMREMGenerator(renderer);
    scene.environment = generator.fromEquirectangular(hdr).texture;
    scene.environmentIntensity = 0.72;
    generator.dispose();
    hdr.dispose();
  }).then(track);
  const sky = loader.loadAsync(texturePath + 'sky.webp').then(background => {
    background.colorSpace = THREE.SRGBColorSpace;
    background.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = background;
  }).then(track);
  const textures = {};
  function configure(texture, key, file) {
    texture.name = texturePath + file;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    if (key === 'crosswalkWear') texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (!key.endsWith('Normal') && key !== 'roadWear' && key !== 'crosswalkWear') texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  const images = Object.entries(names).map(([key, original]) => new Promise((resolve, reject) => {
    const file = progressive.includes(key) ? original.replace(/\.[^.]+$/, '.preview.webp') : original;
    textures[key] = configure(loader.load(texturePath + file, resolve, undefined, cause =>
      reject(new Error(`Could not load texture ${file}`, { cause }))), key, file);
  }).then(texture => {
    renderer.initTexture(texture);
    track();
  }));
  ['treeSide','treeFront','matureTree'].forEach((key,i) => {
    const [left,width] = treeCardSpans[i];
    const card = textures.treeAtlas.clone();
    card.offset.x = left/768;
    card.repeat.x = width/768;
    textures[key] = card;
  });
  async function refine(models) {
    let worker;
    let workerFailures = 0;
    function decode(url, flipY) {
      return new Promise((resolve, reject) => {
        worker ??= new Worker(new URL('./photo-decode-worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => {
          workerFailures = 0;
          if (data.error) reject(new Error(data.error));
          else resolve(data.bitmap);
        };
        worker.onerror = event => {
          workerFailures++;
          worker.terminate();
          worker = undefined;
          reject(new Error(event.message || 'Could not start the facade decoder'));
        };
        worker.postMessage({ url, flipY });
      });
    }
    const details = new Map(progressive.map(key => [textures[key], texturePath + names[key]]));
    const modelPath = `${import.meta.env.BASE_URL}models/`;
    for (const model of models) {
      model.traverse(node => {
        if (!node.material) return;
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of materials) {
          for (const texture of Object.values(material)) {
            if (texture?.isTexture && texture.userData.detailImage) {
              details.set(texture, modelPath + texture.userData.detailImage);
            }
          }
        }
      });
    }
    try {
      for (const [texture, path] of details) {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const url = new URL(path, location.href).href;
            await replaceTexture(renderer, texture, await decode(url, texture.flipY), url);
            break;
          } catch (error) {
            if (workerFailures >= 2) throw error;
            if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 1000));
            else console.warn('Using preview for ' + path, error);
          }
        }
      }
    } finally {
      worker?.terminate();
    }
  }
  return { textures, ready: Promise.all([...images, environment, sky]), refine };
}

function setupInput(onAction, onMovement, paused, cancelHorn) {
  const keys = new Set();
  const touchKeys = new Map();
  const releasedDriveKeys = new Set();
  const rememberRelease = code => {
    if (code === 'KeyW' || code === 'KeyS') releasedDriveKeys.add(code);
  };
  window.addEventListener('keydown', event => {
    if (paused()) return clear();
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
  window.addEventListener('keyup', event => {
    const code = keyMap[event.code] ?? event.code;
    if (keys.delete(code)) rememberRelease(code);
  });

  const clear = () => {
    cancelHorn();
    keys.clear();
    touchKeys.clear();
    releasedDriveKeys.clear();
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
      button.addEventListener(eventName, event => {
        if (touchKeys.delete(event.pointerId)) rememberRelease(key);
      });
    }
    button.addEventListener('click', event => {
      if (event.detail === 0 && actions.has(key)) onAction(key);
    });
  }
  ui.camera.addEventListener('click', () => onAction('KeyC'));
  ui['street-action'].addEventListener('click', () => onAction('KeyG'));
  const pressed = code => !paused() && (keys.has(code) || [...touchKeys.values()].includes(code));
  function driveThrottle() {
    const throttle = Number(pressed('KeyW')) - Number(pressed('KeyS'));
    // Preserve a release and re-press that happened between two simulation ticks.
    const released = releasedDriveKeys.has(throttle > 0 ? 'KeyW' : 'KeyS');
    releasedDriveKeys.clear();
    return released ? 0 : throttle;
  }
  return { pressed, driveThrottle, clear };
}

async function launch({ map, manifest, cityWorld, terrain, groundLevel, worldBlocked, scenery, people, profile, playerSetup, firstVisit, scene, renderer, weather, transit, rail, flights, radio, wetness, vehicleWeather, car, audio, afterFirstControl }) {
  const cityRenderer = createCityRenderer(renderer, wetness);
  const screenReady = cityRenderer.prepareScreen();
  const wallet = localWallet();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const { pedestrian, animate, pose, face } = makePlayerAvatar(scene, people, profile.character, true);
  pedestrian.name = profile.name;
  let multiplayer;
  const firstCarMarker = document.getElementById('starter-car-marker');
  const touch = window.matchMedia('(pointer: coarse)');
  let firstDrive = firstVisit;
  const arrivalActions = document.getElementById('arrival-actions');
  const otherTouchActions = document.getElementById('other-touch-actions');
  arrivalActions.addEventListener('click', () => {
    arrivalActions.ariaExpanded = String(arrivalActions.ariaExpanded !== 'true');
    otherTouchActions.hidden = arrivalActions.ariaExpanded === 'false';
  });
  const dashboardToggle = document.getElementById('dashboard-toggle');
  dashboardToggle.addEventListener('click', () => {
    dashboardToggle.setAttribute('aria-expanded', String(dashboardToggle.getAttribute('aria-expanded') !== 'true'));
  });
  const walkGround = (x,z,heading,deck) => terrain.walkDeckHeight(x,z,heading,deck) ?? (terrain.height(x,z) + groundLevel(x,z));
  const meleeBlocked = (x,z,radius,deck) => cityWorld.colliderAt(x,z,radius,-Infinity,deck,true) ||
    (deck !== true && scenery.colliderAt(x,z,radius)) || multiplayer?.carColliderAt(x,z,radius,false,-Infinity,deck);
  let playerDeck;
  const playerMeleeBlocked = (x,z,radius) => meleeBlocked(x,z,radius,playerDeck);
  const playerPosition = () => (state.driving ? car : pedestrian).position;
  function crossingHasTraffic(crossing) {
    return multiplayer?.movingCars.some(({ car, speed, spec }) => crossingThreat(crossing,
      car.position.x, car.position.z, car.rotation.y, speed, spec.length / 2, spec.width / 2)) ||
      transit.markers.some(marker => crossingThreat(crossing, marker.x, marker.z, marker.yaw,
        marker.speed, marker.type === 0 ? 11.8 : 6.2, 1.45, crossing.length / 1.52 + .6));
  }
  const sidewalk = addSidewalkTraffic(scene, [...scenery.sidewalks, ...neighborhoodFootTraffic], [
    [people.walker, 'Komšinica'], [people.neighbor, 'Komšija'],
    [people.commuter, 'Komšinica'], [people.local, 'Komšija'],
  ], terrain, walkGround, meleeBlocked, crossingHasTraffic);
  const cafePatrons = createCafePatrons(scene, scenery.cafes, [
    [people.local, 'Komšija'], [people.walker, 'Komšinica'], [people.neighbor, 'Komšija'],
    [people.commuter, 'Komšinica'], [people.rade, 'Komšija'],
  ]);
  const streetCaption = document.getElementById('street-voice');
  let addressed;
  const sound = createWorldAudio({
    button: ui['city-sound'], car, traffic: () => multiplayer.movingCars, transit, sidewalk, cafePatrons, cityWorld, groundLevel,
    onSpeech: radio.setDialogue,
    onStreetLine(line, actor, topic, seconds) {
      streetCaption.hidden = !line;
      if (!line) return;
      if (topic) addressed = { actor, route: actor.route, topic, at: performance.now() + seconds * 1000 };
      streetCaption.firstElementChild.textContent = actor.speaker;
      streetCaption.lastElementChild.textContent = line.text;
    },
  }, audio);
  const avatar = { pedestrian, animate, pose };
  const fightButtons = document.querySelectorAll('[data-key="KeyJ"], [data-key="KeyK"], [data-key="KeyL"]');
  const guardButtons = document.querySelectorAll('[data-key="KeyK"]');
  const combatResult = document.getElementById('combat-result');
  const impactAccent = createMeleeImpact(scene, reducedMotion);
  let fightEffect, localStrike, heavyCommit;
  let opponentPosition, opponentUntil = 0;
  function frameOpponent(position, now) {
    if (!position) return;
    opponentPosition = position;
    opponentUntil = now + knockdownTime + 450;
  }
  let swingAction = 0;
  let nextPunch = 0;
  let queuedPunch = 0;
  let feedbackUntil = 0;
  let counterUntil = 0;
  let counterAgainst;
  let guarding = false;
  let left = true;
  const isDown = now => multiplayer.own?.down ||
    (fightEffect?.kind === 'down' && now - (fightEffect.hitAt ?? fightEffect.at) < knockdownTime);
  const isStaggered = now => multiplayer.own?.stagger ||
    (fightEffect?.kind === 'hit' && now - (fightEffect.hitAt ?? fightEffect.at) < hitStagger(fightEffect.heavy, fightEffect.guardBroken));
  function guardIntent() {
    if (!state.driving && !localPolice?.warned && multiplayer.own?.police !== 'warning' && pressed('KeyK')) {
      return angleDelta(view.yaw + Math.PI, 0);
    }
  }
  function guardHeading(now) {
    if (!isDown(now) && !isStaggered(now) && now >= nextPunch) return guardIntent();
  }

  function combatFeedback(kind, text, duration = 720) {
    combatResult.dataset.kind = kind;
    combatResult.textContent = text;
    combatResult.hidden = false;
    feedbackUntil = performance.now() + duration;
  }

  function missedPunch(heavy) {
    combatFeedback('miss', heavy ? 'Heavy missed' : 'Miss');
    sound.combatMiss();
  }

  function landedPunch(position, heading, now, force, { blocked, guardBroken, down, heavy, counter }, ownSwing) {
    frameOpponent(position, now);
    const kind = blocked ? 'block' : guardBroken ? 'break' : down ? 'down' : heavy ? 'heavy' : counter ? 'counter' : 'hit';
    if (blocked) sound.combatBlock();
    else sound.scuffle(down, .66 + force * .11);
    if (ownSwing && !reducedMotion.matches) holdMeleePose(fightEffect, now, kind);
    impactAccent.show(position, heading, kind, now, force, true);
    combatFeedback(kind, blocked ? 'Punch blocked' : guardBroken ? 'Guard broken' : down ? 'Knockdown' :
      heavy ? 'Heavy hit' : counter ? 'Counter' : 'Hit');
  }

  function takeHit(down, now, heading, blocked, attacker, hitAt, force, heavy, guardBroken) {
    frameOpponent(attacker?.pedestrian?.position ?? multiplayer.markers.people.get(attacker)?.actor.pedestrian.position, now);
    const kind = blocked ? 'block' : down ? 'down' : 'hit';
    if (!blocked) {
      lastHurt = now;
      lastHitWasHeavy = heavy || down;
    }
    const accent = guardBroken ? 'break' : heavy && !down ? 'heavy' : kind;
    if (blocked) {
      counterUntil = hitAt + counterWindow;
      counterAgainst = attacker;
      sound.combatBlock();
      const remaining = Math.max(0, counterUntil - now);
      combatFeedback('block', remaining ? 'Blocked · Counter ready' : 'Blocked', remaining || 480);
    } else {
      if (isDown(now) && fightEffect?.kind === 'down' && !down) return;
      localStrike = undefined;
      queuedPunch = 0;
      counterUntil = 0;
      sound.scuffle(down, .66 + force * .11);
      combatFeedback('hurt', down ? 'Knocked down' : guardBroken ? 'Your guard broke' : heavy ? 'Heavy hit taken' : 'Hit taken',
        down ? Math.max(0, hitAt + knockdownTime - now) : 720);
    }
    fightEffect = { kind, at: now, hitAt, heading, force, heavy, guardBroken };
    if (!reducedMotion.matches) holdMeleePose(fightEffect, now, accent);
    impactAccent.show(pedestrian.position, heading, accent, now, force, true);
  }
  const npcMelee = createNpcMelee({ sidewalk, cafes: cafePatrons, blocked: meleeBlocked, ground: walkGround,
    onHit(down, now, heading, blocked, attacker, hitAt, force, heavy, guardBroken) {
      if (!blocked) multiplayer.npcHit(heading, guardBroken ? 'break' : heavy ? 'heavy' : 'quick', down);
      takeHit(down, now, heading, blocked, attacker, hitAt, force, heavy, guardBroken);
    }, onSwing(heavy, point) {
      frameOpponent(point, performance.now());
      sound.swing(.55);
      if (heavy) combatFeedback('heavy', 'Heavy incoming · Move', meleeStyle('npc', true).windup);
    }, reducedMotion });
  function cancelLocalCombat() {
    localStrike = undefined;
    queuedPunch = 0;
    npcMelee.cancelStrikes();
  }
  let localPolice, localOfficer;

  function* localDefenders(now) {
    for (const { actor, position } of npcMelee.targets(now)) {
      const guard = npcMelee.guard(actor, now);
      yield { target: actor, position, guard: guard?.heading, guardUntil: guard?.until };
    }
  }

  function landLocalPunch(now) {
    const { heading, counter, at, heavy, roomPending } = localStrike;
    const origin = pedestrian.position;
    if (localStrike.contact === undefined) {
      const contact = sampleMeleeTargets(localStrike, now, origin, localDefenders(now), playerMeleeBlocked);
      if (contact || now >= at + meleeActiveTime) {
        localStrike.contact = contact ?? null;
        localStrike.tracks = undefined;
      }
    }
    if (roomPending || localStrike.contact === undefined) return;
    const resolved = localStrike.contact;
    localStrike = undefined;
    if (!resolved?.target.pedestrian.visible) return missedPunch(heavy);
    const { target: actor, impact: contact } = resolved;
    const force = punchForce(meleeStyle(profile.character, heavy), counter);
    const impact = npcMelee.hit(actor, now, contact.heading, force, contact.at, heavy, contact.guard);
    if (!impact) return missedPunch(heavy);
    const blocked = impact.kind === 'block';
    const ownSwing = fightEffect?.kind === 'swing';
    if (blocked) {
      if (ownSwing) fightEffect.blocked = true;
      nextPunch += blockedRecovery;
    } else if (impact.guardBroken) {
      if (ownSwing) fightEffect.guardBroken = true;
      nextPunch = contact.at + guardBreakRecovery;
    }
    landedPunch(actor.pedestrian.position, contact.heading, now, force, { blocked, guardBroken: impact.guardBroken,
      down: impact.kind === 'down', heavy, counter }, ownSwing);
    if (blocked) return;
    // shortcut: ambient NPCs live on this client, share this response if their fights become server-owned.
    if (!localPolice && !multiplayer.own.police) {
      localPolice = dispatchPolice({ x: origin.x, z: origin.z, heading }, now, meleeBlocked);
      if (localPolice) {
        localOfficer ??= makePoliceOfficer(scene, people.local);
        localOfficer.pedestrian.visible = true;
        notice('Police are responding.');
      }
    }
  }

  function updateLocalPolice(now, dt) {
    if (!localPolice) return;
    const wasWarned = localPolice.warned;
    const suspect = !state.driving && pedestrian.position;
    if (!multiplayer.ready || multiplayer.own.police || !advancePolice(localPolice, suspect, now, dt, meleeBlocked)) {
      localPolice = undefined;
      localOfficer.pedestrian.visible = false;
      return;
    }
    const { x, z, heading, speed, warned } = localPolice;
    posePolice(localOfficer, x, walkGround(x, z), z, heading, speed, warned, dt);
    if (warned && !wasWarned) notice(policeWarning);
  }
  const subtitle = document.getElementById('player-remark');
  const notebook = pedestrian.getObjectByName('Plenum notebook');
  let lastHurt = -Infinity;
  let lastHitWasHeavy = false;
  let lastCrash = -Infinity, lastClosePass = -Infinity, lastCarFault = -Infinity;
  let anotherFault = false, lastForwardAt = -Infinity, passengerMovedAt = -Infinity;
  let travelRole, travelCar, travelModel;
  let remarkUntil = 0;
  let localTopic;
  const remarks = playerRemarks[profile.character];
  const reactions = createRemarkReactions(remarks);
  let nextReactionCheck = 0;
  afterFirstControl.promise.then(() => sound.preloadSpeech(remarks.map(line => line.clip)));

  function playRemark(character, index, name, origin, mouth, canStart, onStart) {
    if (worldPaused() || sound.dialogueBusy || performance.now() < remarkUntil) return false;
    const line = getPlayerRemark(character, index);
    if (!line) return false;
    function caption(seconds) {
      localTopic = onStart ? line.topic : undefined;
      onStart?.(seconds);
      const characterName = playerCharacters[character].label;
      subtitle.firstElementChild.textContent = onStart || name === characterName ? characterName : `${name} · ${characterName}`;
      subtitle.lastElementChild.textContent = line.text;
      subtitle.hidden = false;
      remarkUntil = performance.now() + Math.max(2200, (seconds + .35) * 1000);
    }
    if (sound.muted) caption(line.seconds);
    else if (!sound.speak(line.clip, 'player-remark', mouth, origin, caption, canStart)) return false;
    return true;
  }
  function sayLocal(index, markSpoken) {
    const { topic } = getPlayerRemark(profile.character, index);
    return playRemark(profile.character, index, profile.name, undefined, pose.mouth,
      () => !worldPaused() && cityTopics(playerPosition(), performance.now()).includes(topic),
      seconds => {
        markSpoken(performance.now());
        const loyal = topic.startsWith('ana') || topic === 'vucic';
        const cordial = topic === 'seat' || topic === 'greeting';
        const moods = {
          miki: loyal ? 'amused' : cordial ? 'softened' : ['hurt', 'heavy-hit', 'students', 'crash', 'close-pass', 'car-fault'].includes(topic) ? 'annoyed' : 'skeptical',
          caci: loyal ? 'amused' : cordial ? 'softened' : 'annoyed',
          student: loyal ? 'skeptical' : ['hurt', 'close-pass', 'another-fault'].includes(topic) ? 'worried' : 'softened',
        };
        pose.emote?.(moods[profile.character], seconds);
        multiplayer.sayRemark(index);
      });
  }

  let driverCar, driver;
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
    const facades = building.points.map(([ax, az], i) => {
      const [bx, bz] = building.points[(i + 1) % building.points.length];
      const x = (ax + bx) / 2, z = (az + bz) / 2;
      return new THREE.Vector3(x, terrain.height(x, z) + 4, z);
    });
    return { element, x, z, facades, kind: building.landmark, y: terrain.height(x, z) + building.height + 7 };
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
  const fallJoints = ['Head', 'Pelvis'].map(name => ({
    bone: pedestrian.getObjectByName(`Bip01_${name}`), point: new THREE.Vector3(),
  }));
  const lowerHud = document.querySelector('.footer');
  const touchHud = document.querySelector('.touch-controls');
  const look = createCameraLook(initialHeading + Math.PI);
  const walkFraming = createWalkFraming();
  const drivingCameraArm = createDrivingCameraArm(cameraBlocked);
  const view = {
    yaw: look.yaw, walkYawOffset: 0, mode: 0,
    arm: 6.3, distance: 6.3, height: 3, shoulder: 0, gaze: 5.8, focusHeight: 1.2, baseFov: 53,
    neutralPitch: 0, pitch: 0, fallPitch: 0, fallLift: 0, fallYaw: 0,
  };
  const state = { driving: false, speed: 0 };
  let footSpeed = 0;
  const updateInstruments = createVehicleInstruments(ui['instrument-cluster'], ui.speed, ui['yugo-warnings']);
  const warningLights = createYugoWarningLights();
  const carName = document.querySelector('.car-name');
  const hornControls = document.querySelectorAll('[data-horn]');
  const talkControls = document.querySelectorAll('[data-talk]');
  const zoomControls = document.querySelectorAll('[data-camera-zoom]');
  let tripDistance = 0;
  let handbrake = false;
  const engineOrigin = new THREE.Vector3();
  let lastMap = -1;
  let lastStreet = -1;
  let time = 0;
  let lastTime;
  let lastNotice = -Infinity;
  let idleNotice = false;
  let skyTrack;
  const spottedEvents = new Set();

  function setSkyTrack(track) {
    if (track) cameraInput.cancel();
    skyTrack = track;
    ui['flight-look'].setAttribute('aria-pressed', String(Boolean(track)));
    ui['sky-caption'].hidden = !track;
    if (track) ui['sky-caption'].textContent = track.callsign;
  }

  const canZoom = () => view.mode < 2 && !skyTrack && !worldPaused();
  const cameraInput = bindCameraInput(renderer.domElement, look, {
    active: () => view.mode < 2 && !worldPaused(),
    canZoom,
    shiftMoving: () => multiplayer.role !== 'passenger' && (pressed('ShiftLeft') || pressed('ShiftRight')) &&
      (axis('KeyW', 'KeyS') || axis('KeyA', 'KeyD')),
    sensitivity: ui['orbit-sensitivity'],
    startOrbit() { if (skyTrack) setSkyTrack(); },
  });
  function resetCamera(heading) {
    drivingCameraArm.reset();
    view.walkYawOffset = 0;
    opponentPosition = undefined;
    walkFraming.reset();
    cameraInput.cancel();
    if (skyTrack) setSkyTrack();
    look.face(heading + Math.PI);
    view.yaw = look.yaw;
    view.mode = 0;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelLocalCombat();
      impactAccent.clear();
    }
  });

  function notice(message, { whenIdle = false } = {}) {
    ui.notice.textContent = message;
    ui.notice.hidden = whenIdle && performance.now() < opponentUntil;
    lastNotice = time;
    idleNotice = whenIdle;
  }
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
    driver?.mount(false);
    driverCar = vehicle;
    driver = vehicle && createCarDriver(vehicle, avatar);
    driver?.mount(true);
  }

  function setMode(driving, useDoor = false) {
    if (skyTrack) setSkyTrack();
    state.driving = driving;
    lastClosePass = -Infinity;
    for (const button of fightButtons) button.disabled = driving;
    if (driving) {
      pedestrian.rotation.x = 0;
      heavyCommit = undefined;
    }
    car.visible = driving;
    radio.setInCar(driving);
    if (useDoor) sound.door();
    if (!driving) {
      selectDriverCar(undefined);
      resetDriving(state);
    }
    handbrake = footSpeed = 0;
    sound.footstep(0);
    ui['travel-mode'].lastChild.textContent = driving ? ' DRIVING' : ' ON FOOT';
    ui['travel-mode'].hidden = driving;
    ui['brake-touch'].textContent = driving ? 'Brake' : 'Run';
    ui['brake-touch'].setAttribute('aria-label', driving ? 'Handbrake' : 'Run');
    ui['reverse-touch'].setAttribute('aria-label', driving ? 'Brake or reverse' : 'Move back');
    ui.dashboard.hidden = !driving;
    if (driving) warningLights.reset();
  }

  const destinationMap = { ...manifest, locations: [...manifest.locations, ...rail.places] };
  const navigation = createNavigation(ui, () => {
    const origin = state.driving ? car : pedestrian;
    return { x: origin.position.x, z: origin.position.z, heading: origin.rotation.y };
  }, destinationMap.locations);
  const events = setupCityEvents(navigation);
  const cityMap = setupCityMap(destinationMap, playerPosition, visits.visited, navigation, () => multiplayer.density, () => events.roadworks);

  function facePlayer(target) {
    const player = state.driving ? car : pedestrian;
    if (skyTrack) setSkyTrack();
    cameraInput.cancel();
    look.face(Math.atan2(player.position.x-target.x,player.position.z-target.z), performance.now() + 2000);
    view.mode = 0;
    view.yaw = look.yaw;
  }

  function guidedStarter(guide = firstDrive && multiplayer.ready && !multiplayer.activityGuide()) {
    if (guide && multiplayer.role === 'foot') return multiplayer.engineCar?.position;
  }
  function withinBoardingReach(player, starter) {
    return starter && Math.hypot(player.x - starter.x, player.z - starter.z) <= boardingDistance;
  }

  function handleAction(code) {
    if (worldPaused()) return;
    const now = performance.now();
    if (code === 'KeyE' && !isDown(now) && !isStaggered(now) && !(heavyCommit && now < nextPunch)) {
      const starter = guidedStarter();
      multiplayer.seat(withinBoardingReach(pedestrian.position, starter) ? multiplayer.own.owned : undefined);
    }
    if (code === 'KeyJ' || code === 'KeyL') {
      const heavy = code === 'KeyL';
      if (state.driving || isDown(now) || isStaggered(now) || pressed('KeyK')) return;
      if (localPolice?.warned || multiplayer.own.police === 'warning') {
        notice(policeWarning);
        return;
      }
      if (now < nextPunch) {
        if (!heavy && nextPunch - now <= 150) queuedPunch = now + 200;
        return;
      }
      queuedPunch = 0;
      const heading = view.yaw + Math.PI;
      const origin = pedestrian.position;
      const targets = [...multiplayer.meleeTargets(now), ...npcMelee.targets(now)];
      const counterTarget = !heavy && now < counterUntil ? targets.find(({id,actor}) => (id ?? actor) === counterAgainst) : undefined;
      const target = (counterTarget && meleeTarget(origin, heading, [counterTarget], playerMeleeBlocked)) ??
        meleeTarget(origin, heading, targets, playerMeleeBlocked);
      frameOpponent(target?.position, now);
      const dx = (target?.position.x ?? origin.x) - origin.x;
      const dz = (target?.position.z ?? origin.z) - origin.z;
      const aim = dx || dz ? Math.atan2(dx, dz) : heading;
      const counter = Boolean(!heavy && target && (target.id ?? target.actor) === counterAgainst && now < counterUntil);
      counterUntil = 0;
      const punchStyle = meleeStyle(profile.character, heavy);
      const windup = punchWindup(punchStyle, counter);
      left = !left;
      const action = ++swingAction;
      fightEffect = { kind: 'swing', at: now, heading: aim, left, character: profile.character, counter, action,
        targetId: target?.id, npcTarget: Boolean(target?.actor), heavy };
      sound.swing();
      nextPunch = now + punchDuration(punchStyle, counter);
      heavyCommit = heavy ? fightEffect : undefined;
      if (heavy) combatFeedback('heavy', 'Heavy wind-up', windup);
      multiplayer.punch(target?.id, aim, left, action, heavy, fightEffect.npcTarget);
      // An unclaimed swing can hit an NPC only after the room rules out a PvP hit.
      localStrike = target?.id !== undefined ? undefined :
        { at: now + windup, heading: aim, counter, heavy, action, roomPending: !target?.actor };
    }
    if (code === 'KeyH' && multiplayer.role === 'foot') reactToCity(pedestrian, now, true);
    if (code === 'KeyG') {
      const target = multiplayer.nearbyPlayer(playerPosition());
      if (target) facePlayer(target);
      else multiplayer.openTogether(true);
    }
    if (code === 'KeyV') void toggleFullscreen();
    if (code === 'KeyF') {
      const track = skyTrack ? undefined : flights.findInSky(playerPosition());
      if (!skyTrack && !track) notice('No aircraft to look up at right now');
      setSkyTrack(track);
    }
    if (code === 'KeyC') {
      cameraInput.cancel();
      if (skyTrack) setSkyTrack();
      else view.mode = (view.mode + 1) % (state.driving ? 3 : 4);
    }
    if ((code === 'KeyZ' || code === 'KeyX') && canZoom()) look.zoomBy(code === 'KeyZ' ? .12 : -.12);
  }

  ui['flight-look'].addEventListener('click', () => {
    cityMap.close();
    handleAction('KeyF');
  });
  const worldPaused = () => document.hidden || !multiplayer?.ready || playerSetup.open ||
    multiplayer.open || cityMap.open || events.open || phone.open;
  const cancelHorn = setupHornInput(hornControls, () => {
    if (worldPaused()) return;
    const stopBroadcast = multiplayer.startHorn();
    if (!stopBroadcast) return;
    const release = sound.startHorn(multiplayer.own.model);
    return () => {
      release?.();
      stopBroadcast();
    };
  });
  const { pressed, driveThrottle, clear } = setupInput(handleAction, () => {
    if (skyTrack) setSkyTrack();
  }, worldPaused, cancelHorn);
  const toggleFullscreen = setupFullscreen({
    game: ui.game, button: ui.fullscreen, label: ui['fullscreen-label'],
    feedback: ui['fullscreen-feedback'], openTab: ui['fullscreen-tab'],
    onChange() {
      clear();
      if (document.activeElement === ui.fullscreen) ui.world.focus({ preventScroll: true });
      requestAnimationFrame(resize);
    },
  });
  const phone = createPhone({ ui, pedestrian, pose, animate, onOpen() {
    clear();
    cancelLocalCombat();
    if (skyTrack) setSkyTrack();
    footSpeed = 0;
  } });
  ui['open-player-setup'].addEventListener('click', () => {
    ui.phone.close();
    playerSetup.edit();
  });
  const prepareDetail = object => cityRenderer.prepare(object, camera, scene);
  cityWorld.setDetailPreparation(prepareDetail);
  multiplayer = createMultiplayer({ scene, assets:people, profile, saveGarageModel:playerSetup.setGarageModel, firstVisit, terrain, transit, ground:walkGround, meleeBlocked, vehicleWeather, reducedMotion,
    prepareDetail,
    staticCollision:cityWorld.colliderAt, pauseInput:clear, cancelHorn, notice,facePlayer,routeTo:navigation.start,
    onHorn({ model, x, z, inside }) {
      function perspective(x,z,inside) {
        const position = playerPosition();
        const dx = x - position.x, dz = z - position.z;
        const distance = Math.hypot(dx, dz);
        const proximity = Math.max(0, 1 - distance / 55);
        return {
          level: inside ? .27 : .27 * proximity ** 2,
          pan: inside ? 0 : clamp((dx * Math.cos(view.yaw) - dz * Math.sin(view.yaw)) / Math.max(3, distance), -.9, .9),
          cutoff: inside ? 4500 : state.driving ? 1600 : 4800 - 2100 * (1 - proximity),
        };
      }
      const release = sound.startHorn(model, perspective(x,z,inside));
      if (release) return {release, move:(x,z,inside)=>release.setPerspective(perspective(x,z,inside))};
    },
    onRemark: playRemark,
    strikeMotion(now) {
      if (state.driving || isDown(now) || isStaggered(now)) return;
      if (heavyCommit && now < nextPunch) return heavyCommit;
      if (fightEffect?.kind === 'swing' && !fightEffect.heavy &&
          now - fightEffect.at < punchWindup(meleeStyle(profile.character), fightEffect.targetId !== undefined && fightEffect.counter)) return fightEffect;
    },
    onPunch({t,down,heading,blocked,attacker,counter,action,force,age=0,recovery,heavy,guardBroken}, at, hit, landed, origin) {
      if (t === 'punch' && hit) frameOpponent(origin, at);
      const ownSwing = fightEffect?.kind === 'swing' && (action === undefined || fightEffect.action === action);
      const rtt = multiplayer.telemetry.rtt.at(-1) ?? 0;
      if (t === 'punch-denied') {
        // The room can deny the broadcast while a local NPC strike is eligible.
        if (heavyCommit?.action === action && !heavyCommit.npcTarget) {
          heavyCommit = localStrike = undefined;
          nextPunch = at + Math.max(0, recovery - rtt / 2);
          if (ownSwing) {
            fightEffect = undefined;
            combatResult.hidden = true;
          }
        }
        return;
      }
      if (t === 'punch' && landed) {
        if (ownSwing && fightEffect.targetId !== undefined && fightEffect.counter !== Boolean(counter)) {
          fightEffect.counter = Boolean(counter);
          nextPunch = fightEffect.at + punchDuration(meleeStyle(profile.character, heavy), fightEffect.counter);
        }
      }
      else if (t === 'miss') {
        if (localStrike?.roomPending && localStrike.action === action) localStrike.roomPending = false;
        else if (ownSwing) missedPunch(fightEffect.heavy);
      }
      else if (t === 'impact' && hit) takeHit(down, at, heading, Boolean(blocked), attacker,
        at - age - (blocked ? rtt : rtt / 2), force, heavy, guardBroken);
      else if (landed) {
        if (localStrike?.action === action) localStrike = undefined;
        if (ownSwing && blocked) {
          fightEffect.blocked = true;
          nextPunch = Math.max(fightEffect.at + punchDuration(meleeStyle(profile.character), fightEffect.counter, fightEffect),
            at + (recovery ?? 0) - rtt);
        } else if (ownSwing && guardBroken) {
          fightEffect.guardBroken = true;
          if (recovery !== undefined) nextPunch = at + recovery - rtt / 2;
        }
        landedPunch(origin, heading, at, force, { blocked, guardBroken, down, heavy, counter }, ownSwing);
      }
      else if (origin) {
        if (t === 'punch' && hit && heavy) combatFeedback('heavy', 'Heavy incoming · Move', meleeStyle(profile.character, true).windup);
        const position = playerPosition();
        const dx = origin.x - position.x, dz = origin.z - position.z;
        const distance = Math.hypot(dx, dz);
        if (distance < 13) {
          const volume = .7 * (1 - distance / 13);
          const pan = clamp((dx * Math.cos(view.yaw) - dz * Math.sin(view.yaw)) / Math.max(3, distance), -.9, .9);
          if (t === 'punch') sound.swing(volume, pan);
          else {
            if (blocked) sound.combatBlock(volume, pan);
            else sound.scuffle(down, volume, pan);
            impactAccent.show(origin, heading, blocked ? 'block' : guardBroken ? 'break' : down ? 'down' :
              heavy ? 'heavy' : counter ? 'counter' : 'hit', at, force, false);
          }
        }
      }
    },
    async arrive(own, stillJoining, meeting) {
      const models = [own.garageModel ?? selectedGarageModel(profile)];
      if (own.role !== 'foot') models.push(own.model);
      await Promise.all([cityWorld.prepare(own.x,own.z), ...models.map(model => people.load(model))]);
      if (!stillJoining()) return;
      if (meeting) playerSetup.setFirstRide(meeting.player ? 'meet' : 'drive');
      cityWorld.enter(own.x,own.z);
      navigation.clear();
      tripDistance = 0;
      lastMap = lastStreet = -1;
      setMode(own.role !== 'foot');
      playerDeck = own.deck;
      pedestrian.position.set(own.x,walkGround(own.x,own.z,own.h,own.deck),own.z);
      pedestrian.rotation.y = own.h;
      if (state.driving) {
        const axle = vehicleSpecs(own.model).wheelbase / 2;
        terrain.place(car,own.x,own.z,own.h,axle,0,0,0,own.y,own.deck);
      }
      resetCamera(own.h);
      follow.copy(playerPosition());
    },
  });
  const axis = (positive, negative) => Number(pressed(positive)) - Number(pressed(negative));

  function project(element, x, y, z, inlineInset = 0) {
    projection.set(x, y, z).project(camera);
    if (projection.z < -1 || projection.z > 1 || Math.abs(projection.x) > 0.91 || Math.abs(projection.y) > 0.75) {
      element.hidden = true;
      return;
    }
    element.hidden = false;
    const left = `${(projection.x + 1) * 50}%`;
    element.style.left = inlineInset ? `clamp(${inlineInset}px, ${left}, calc(100% - ${inlineInset}px))` : left;
    element.style.top = `${(1 - projection.y) * 50}%`;
  }

  function updateHUD(player, lightsAhead, warning) {
    const zoomDisabled = !canZoom();
    for (const button of zoomControls) {
      if (button.disabled !== zoomDisabled) button.disabled = zoomDisabled;
    }
    const { x, z } = player.position;
    const role = multiplayer.role;
    navigation.update(time, state.driving, player.position);
    if (state.driving) {
      updateInstruments(multiplayer.own.model, state.speed, state.revs, tripDistance, handbrake, lightsAhead, warning);
      const gear = state.speed < 0 ? 'Reverse' : `Gear ${state.gear + 1}`;
      if (ui['drive-gear'].textContent !== gear) ui['drive-gear'].textContent = gear;
      const waitingForRelease = role === 'driver' && state.directionHold && Math.abs(state.speed) < .05;
      const hint = waitingForRelease ? (state.directionHold < 0
        ? 'Release and press again to reverse'
        : 'Release and press again to move forward') : '';
      if (ui['drive-hint'].textContent !== hint) ui['drive-hint'].textContent = hint;
    }
    const activity = multiplayer.activityGuide();
    if (firstDrive && multiplayer.ready && (role === 'passenger' || (role === 'driver' && Math.abs(state.speed) > 1))) {
      firstDrive = false;
      playerSetup.setFirstRide(undefined);
    }
    const fighting = role === 'foot' && performance.now() < opponentUntil;
    ui.game.classList.toggle('in-combat', fighting);
    const guide = firstDrive && multiplayer.ready && !activity && !fighting;
    const simpleControls = guide && role === 'foot' && touch.matches;
    if (arrivalActions.hidden === simpleControls) {
      arrivalActions.hidden = !simpleControls;
      otherTouchActions.hidden = simpleControls && arrivalActions.ariaExpanded === 'false';
    }
    const starter = guidedStarter(guide);
    const owned = multiplayer.own?.owned;
    if (starter) project(firstCarMarker, starter.x, starter.y + 1.8, starter.z, 46);
    else firstCarMarker.hidden = true;
    const seatHint = touch.matches ? 'Tap Car' : 'Press E';
    let welcomeTitle, welcomeDetail;
    if (guide && role === 'driver') {
      welcomeTitle = 'Take your first drive';
      welcomeDetail = touch.matches ? 'Hold ↑ to pull away.' : 'Hold W to pull away.';
    } else if (guide && owned) {
      welcomeTitle = 'Find your car';
      if (!starter) welcomeDetail = 'Open Together to call your car to the curb.';
      else if (withinBoardingReach(player.position, starter)) welcomeDetail = `${seatHint} to get in.`;
      else if (firstCarMarker.hidden) welcomeDetail = `Follow the gold marker on the map. ${seatHint} when close.`;
      else welcomeDetail = `Walk to the marked car. ${seatHint} when close.`;
    } else if (guide && profile.firstRide === 'meet') {
      welcomeTitle = 'Meet your friend';
      welcomeDetail = `Walk to the same parked car. ${seatHint} to take a seat.`;
    } else if (guide) {
      welcomeTitle = 'Call your car';
      welcomeDetail = 'Open Phone → Garage to call your car.';
    }
    const interaction = state.driving ? 'Exit car' : 'Take a seat';
    const title = activity?.title ?? welcomeTitle ?? (role === 'passenger' ? 'Passenger' : role === 'driver' ? 'Driver' : 'On foot');
    if (ui.destination.textContent !== title) ui.destination.textContent = title;
    const driverDetail = navigation.destination ? 'Follow the route on your map.' : 'Open Map to choose a destination.';
    const passengerDetail = canStepOutOfCar(state) ? `${seatHint} to step out.` : 'Wait for the car to stop before stepping out.';
    const detail = activity?.detail ?? welcomeDetail ?? (role === 'driver' ? driverDetail :
      role === 'passenger' ? passengerDetail : 'Approach a parked car to take a seat.');
    if (ui.instruction.textContent !== detail) ui.instruction.textContent = detail;
    if (ui['interact-label'].textContent !== interaction) ui['interact-label'].textContent = interaction;
    const holdNotice = idleNotice && fighting;
    if (holdNotice) lastNotice = time;
    const noticeExpired = time - lastNotice > 4.5;
    const hideNotice = holdNotice || noticeExpired;
    if (ui.notice.hidden !== hideNotice) ui.notice.hidden = hideNotice;
    if (noticeExpired) idleNotice = false;
    if (!state.driving) {
      const site = sites.find(site => !visits.visited.has(site.id) && Math.hypot(x - site.visit[0], z - site.visit[1]) < 6);
      if (site) {
        visits.record(site.id);
        notice(`${site.name} visited`);
      }
    }

    const point = activity?.point;
    if (time - lastMap >= 0.065) {
      const mapPoint = point ?? starter;
      const target = mapPoint && Math.hypot(x - mapPoint.x, z - mapPoint.z) < 650 ? [mapPoint.x, mapPoint.z] : undefined;
      if (!flights.draw()) drawMinimap(x, z, player.rotation.y,
        target, [...transit.markers, ...rail.markers], events.markers, navigation.minimap, multiplayer.miniPlayers(), events.roadworks);
      lastMap = time;
    }
    if (time - lastStreet >= 0.35) {
      const core = cityWorld.inCore(x,z);
      const street = core ? streetNear(namedRoads, x, z) : cityWorld.street(x,z);
      ui.street.textContent = core && street === 'Stari Grad' && x < -360 && z < -425 ? 'Belgrade Fortress' : street;
      const district = core ? 'Stari Grad' : cityWorld.district(x,z);
      if (ui['district-name'].textContent !== district) ui['district-name'].textContent = district;
      if (ui.notice.hidden) {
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
    for (const landmark of landmarks) {
      if (Math.hypot(x - landmark.x, z - landmark.z) < 98) {
        project(landmark.element, landmark.x, landmark.y, landmark.z);
      } else landmark.element.hidden = true;
    }
    if (point && Math.hypot(x - point.x, z - point.z) <= 125) {
      project(ui.waypoint, point.x, walkGround(point.x, point.z) + 2, point.z);
      ui.waypoint.lastElementChild.textContent = point.name;
    } else ui.waypoint.hidden = true;
  }

  function cameraBlocked(x, z, station) {
    const floor = follow.y + cameraRayFloor(station, view.distance, view.gaze, view.focusHeight, view.height);
    if (worldBlocked(x,z,.27,floor,playerDeck,!state.driving) ||
        multiplayer.collidesWithCar(x,z,.24,true,floor,playerDeck)) return true;
    if (playerDeck !== false) return transit.blocked(x,z,.32,floor);
    for (const collider of transit.colliders()) {
      const {y,height} = collider.body;
      if (y <= floor + .3 && y + height >= floor && collider.distance(x,z) < .32) return true;
    }
    return false;
  }

  function updateCamera(player, dt, now) {
    view.walkYawOffset = 0;
    follow.lerp(player.position, 1 - Math.exp(-dt * (state.driving ? 15 : 19)));
    if (skyTrack && !flights.includes(skyTrack)) setSkyTrack();
    if (skyTrack) {
      drivingCameraArm.reset();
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
      const floor = playerDeck === undefined ? undefined : follow.y + 1.5;
      const clearAngle = [-.28, .32, -.68, .72, 0].find(offset => [.56, 1.14].every(distance =>
        !worldBlocked(follow.x + Math.sin(heading + offset) * distance,
          follow.z + Math.cos(heading + offset) * distance, .16, floor, playerDeck, true)));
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
    if (state.driving && !cameraInput.pinching) {
      const heading = car.rotation.y + Math.PI + state.steer * Math.min(.4, speed * .027);
      look.follow(heading, speed, dt, now);
    }
    if (view.mode === 2) {
      drivingCameraArm.reset();
      view.yaw = settings.firstCamera;
      target.set(follow.x - 10, follow.y + 5, follow.z - 14);
      overhead.position.set(follow.x + Math.sin(view.yaw) * 111, follow.y + 116, follow.z + Math.cos(view.yaw) * 111);
    } else {
      view.yaw = look.yaw;
      const wide = view.mode === 1;
      const portrait = chase.aspect < .8;
      const phoneView = phone.open && !state.driving;
      const pace = state.driving ? clamp(speed / 26, 0, 1) : clamp((footSpeed - 2.4) / 3.2, 0, 1);
      if (chase.fov !== view.baseFov) {
        chase.fov = view.baseFov;
        chase.updateProjectionMatrix();
      }
      const reach = phoneView ? 2.65 : state.driving ? (wide ? 9.3 : 5.85) + pace * 1.65 : (wide ? 5.15 : 3.9) + pace * .36;
      const extraReach = portrait ? state.driving ? 1.65 : .72 : 0;
      const distance = (reach + extraReach) / (phoneView ? 1 : look.zoom);
      view.distance = damp(view.distance, distance, 10, dt);
      const shoulder = phoneView ? -.56 : state.driving ? (wide || portrait ? 0 : .43) : wide ? .3 : portrait ? .4 : .72;
      view.shoulder = damp(view.shoulder, shoulder, 9, dt);
      const height = state.driving ? wide ? 4.65 : 2.37 + pace * .42 : wide ? 2.8 : 2.04 + pace * .18;
      view.height = damp(view.height, height, 8, dt);
      view.gaze = damp(view.gaze, phoneView ? .9 : state.driving ? 5.8 + pace * 3.7 : 1.95 + pace * .65, 8, dt);
      view.focusHeight = damp(view.focusHeight, state.driving ? portrait ? .98 : 1.18 : 1.28, 8, dt);
      // Sweep from the player to the shoulder offset, including the desired endpoint.
      const lateral = view.shoulder / view.distance;
      const inReach = now < opponentUntil && opponentPosition && Math.abs(opponentPosition.y - follow.y) < 1.25 &&
        Math.hypot(opponentPosition.x - follow.x, opponentPosition.z - follow.z) < (isDown(now) ? 4.5 : 2.75);
      const framing = !state.driving && !phoneView ? walkFraming.update({
        origin: follow, yaw: view.yaw, lateral, distance: view.distance, blocked: cameraBlocked,
        opponent: !reducedMotion.matches && inReach ? opponentPosition : undefined,
        manual: look.orbiting(now) || cameraInput.pinching, dt,
      }) : undefined;
      if (!framing) walkFraming.reset();
      const drivingBoom = state.driving ? drivingCameraArm.update(follow, view.yaw, lateral, view.distance, dt) : undefined;
      const angle = drivingBoom?.yaw ?? (view.yaw + (framing?.angle ?? 0));
      const sin = Math.sin(angle), cos = Math.cos(angle);
      const dx = sin + cos * lateral, dz = cos - sin * lateral;
      const clear = drivingBoom?.arm ?? framing?.arm ?? sweepCameraArm(follow, view.yaw, lateral, view.distance, cameraBlocked);
      const minimum = framing?.protectReach ? 1.55 : 0;
      const arm = view.arm = Math.min(clear, Math.max(minimum, damp(view.arm, clear, 5.5, dt)));
      const tight = 1 - THREE.MathUtils.smoothstep(arm, .72, state.driving ? 4.0 : 2.45);
      const lift = tight * (state.driving ? .9 : .27);
      const x = follow.x + dx * arm;
      const z = follow.z + dz * arm;
      const floor = terrain.height(x,z,playerDeck === true ? true : undefined);
      chase.position.set(x, Math.max(follow.y + view.height, floor + view.height - .22) + lift, z);
      const lookAhead = THREE.MathUtils.lerp(view.gaze, .22, tight);
      const offset = lateral * arm;
      const aimSin = drivingBoom ? Math.sin(view.yaw) : sin;
      const aimCos = drivingBoom ? Math.cos(view.yaw) : cos;
      target.set(follow.x - aimSin * lookAhead + aimCos * offset * .64, follow.y + view.focusHeight * (1 - .36 * tight),
        follow.z - aimCos * lookAhead - aimSin * offset * .64);
      if (framing?.blend || framing?.wallBlend) {
        const { blend, wallBlend, focusX, focusZ } = framing;
        const center = Math.max(blend, wallBlend);
        target.x = THREE.MathUtils.lerp(target.x, follow.x + focusX - Math.sin(view.yaw) * (1 - blend), center);
        target.z = THREE.MathUtils.lerp(target.z, follow.z + focusZ - Math.cos(view.yaw) * (1 - blend), center);
        target.y = THREE.MathUtils.lerp(target.y, follow.y + (portrait ? .91 : 1.04), blend);
      }
      if (framing?.wallBlend) {
        // In a corner W still points into the screen, even when the boom swings around the player.
        const screenYaw = Math.atan2(x - target.x, z - target.z);
        view.walkYawOffset = angleDelta(screenYaw, view.yaw) * framing.wallBlend;
      }
      const lookDistance = Math.hypot(target.x - x, target.z - z);
      view.neutralPitch = Math.atan2(target.y - chase.position.y, lookDistance);
      view.pitch = clamp(view.neutralPitch + look.pitch, -1.45, 1.45);
      target.y = chase.position.y + Math.tan(view.pitch) * lookDistance;
      if (state.driving && !reducedMotion.matches) target.y -= state.cameraJolt;
    }
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  function frameKnockdown(dt, now, paused) {
    if (state.driving || view.mode >= 2 || skyTrack || reducedMotion.matches) {
      view.fallPitch = view.fallLift = 0;
      return 0;
    }
    let correction = 0;
    let lift = 0;
    const pitchLimit = -1.55;
    if (!paused && fightEffect?.kind === 'down' && now - (fightEffect.hitAt ?? fightEffect.at) < knockdownTime) {
      const hudTop = Math.min(lowerHud.getBoundingClientRect().top || renderHeight, touchHud.getBoundingClientRect().top || renderHeight);
      const bottom = clamp(hudTop / renderHeight - .082, .55, .80);
      const screenAngle = Math.atan((1 - 2 * bottom) * Math.tan(THREE.MathUtils.degToRad(chase.fov / 2)));
      const dx = target.x - chase.position.x, dz = target.z - chase.position.z;
      const distance = Math.hypot(dx, dz);
      // A wall can collapse the boom until a joint falls behind it. Lift in place at the pitch limit.
      for (const { bone, point } of fallJoints) {
        bone.getWorldPosition(point).sub(chase.position);
        point.z = (point.x * dx + point.z * dz) / distance;
        if (point.z < 0) lift = Math.max(lift, point.y - point.z * Math.tan(pitchLimit + screenAngle));
      }
      // Use the posed joints and the neutral aim so hand-controlled pitch stays additive.
      lift = Math.min(1.9, lift);
      for (const { point } of fallJoints) {
        const pitch = Math.atan2(point.y - lift, point.z);
        correction = Math.min(correction, pitch - screenAngle - view.neutralPitch);
      }
    }
    view.fallLift = damp(view.fallLift, lift, 18, dt);
    view.fallPitch = damp(view.fallPitch, Math.max(-.6, correction), 24, dt);
    if (Math.abs(view.fallLift) < .001) view.fallLift = 0;
    if (Math.abs(view.fallPitch) < .0001) view.fallPitch = 0;
    chase.position.y += view.fallLift;
    return Math.max(view.fallPitch, pitchLimit - view.pitch);
  }

  function frameFallWidth(dt, now, paused) {
    if (camera !== chase || chase.aspect >= .8 || state.driving || skyTrack || reducedMotion.matches) {
      view.fallYaw = 0;
      return;
    }
    let yaw = 0;
    if (!paused && fightEffect?.kind === 'down' && now - (fightEffect.hitAt ?? fightEffect.at) < knockdownTime) {
      // The body can fall sideways out of a portrait frame even when its vertical framing is correct.
      const edge = Math.atan(.86 / chase.projectionMatrix.elements[0]);
      let left = -Infinity, right = Infinity;
      for (const { bone, point } of fallJoints) {
        bone.getWorldPosition(point).applyMatrix4(chase.matrixWorldInverse);
        const bearing = Math.atan2(point.x, -point.z);
        left = Math.max(left, -edge - bearing);
        right = Math.min(right, edge - bearing);
      }
      yaw = left <= right ? clamp(0, left, right) : (left + right) * .5;
    }
    view.fallYaw = damp(view.fallYaw, yaw, 24, dt);
    if (Math.abs(view.fallYaw) < .0001) { view.fallYaw = 0; return; }
    chase.rotateY(view.fallYaw);
    chase.updateMatrixWorld();
  }

  function updateOnlinePlayer(dt,now,paused,guard) {
    const down = multiplayer.own?.down;
    if (down && (fightEffect?.kind !== 'down' || now - fightEffect.at >= knockdownTime)) {
      fightEffect = { kind: 'down', at: now - knockdownTime + down };
    }
    const readControls = () => {
      if (paused || isDown(now) || isStaggered(now)) return [0,0,0,0,0];
      const throttle=multiplayer.role==='driver' ? driveThrottle() : axis('KeyW','KeyS');
      const steering=axis('KeyA','KeyD');
      if (view.mode === 3 && (throttle || steering)) {
        view.mode = 0;
        view.yaw = look.yaw;
      }
      const speed=Math.max(1,Math.hypot(throttle,steering));
      const right=-steering;
      const yaw=view.yaw + view.walkYawOffset;
      const controls = [
        throttle,steering,Number(pressed('Space') || pressed('ShiftLeft') || pressed('ShiftRight')),
        (right*Math.cos(yaw)-throttle*Math.sin(yaw))/speed,
        (-right*Math.sin(yaw)-throttle*Math.cos(yaw))/speed,
      ];
      // The server can start a held guard on the recovery tick, before its next input arrives.
      const aim = guardIntent();
      if (aim !== undefined) controls.push(aim);
      return controls;
    };
    multiplayer.update(dt,now,readControls,guard);
    const net=multiplayer.view();
    if (!net) return;
    playerDeck = net.deck;
    const inside=net.role!=='foot';
    const controlsTitle = ui['controls-title'];
    if (net.role !== travelRole || multiplayer.own.car !== travelCar || net.model !== travelModel) {
      travelRole = net.role;
      travelCar = multiplayer.own.car;
      travelModel = net.model;
      lastForwardAt = lastCrash = lastCarFault = passengerMovedAt = -Infinity;
      anotherFault = false;
    }
    if (controlsTitle.dataset.role !== net.role) {
      controlsTitle.dataset.role = net.role;
      controlsTitle.textContent = {foot:'On-foot controls',driver:'Driving controls',passenger:'Passenger controls'}[net.role];
      ui['motion-label'].textContent = inside ? 'Drive' : 'Walk';
      ui['motion-label'].parentElement.hidden = net.role === 'passenger';
      ui['brake-help'].hidden = ui['handbrake-help'].hidden = net.role !== 'driver';
      ui['run-help'].hidden = inside;
    }
    pedestrian.visible = !inside || Boolean(net.vehicle);
    for (const control of hornControls) {
      const hidden = net.role !== 'driver';
      if (control.hidden !== hidden) control.hidden = hidden;
    }
    for (const control of talkControls) {
      if (control.hidden !== inside) control.hidden = inside;
    }
    if (inside && ui.dashboard.dataset.vehicle !== net.model) {
      ui.dashboard.dataset.vehicle = net.model;
      carName.textContent = vehicleSpecs(net.model).name;
      radio.setVehicle(net.model);
    }
    const wasDriving = state.driving;
    if (state.driving!==inside) {
      setMode(inside,true);
      resetCamera(net.heading);
    }
    if (inside) {
      Object.assign(state,net.drive);
      if (!paused && net.role === 'driver' && state.cameraJolt > .065) lastCrash = now;
      if (net.role==='passenger' && net.speed!==undefined) state.speed=net.speed;
      if (!paused && net.role === 'driver' && state.speed > 2) lastForwardAt = now;
      if (!paused && net.role === 'passenger' && passengerMovedAt === -Infinity && Math.abs(state.speed) > 1.8) passengerMovedAt = now;
      const axle=vehicleSpecs(net.model).wheelbase/2;
      terrain.place(car,net.x,net.z,net.heading,axle,state.pitch,state.roll,0,net.y,net.deck);
      selectDriverCar(net.vehicle);
      if (wasDriving && !paused) tripDistance += Math.abs(state.speed) * dt;
      handbrake = net.role === 'driver' && pressed('Space');
      driver?.update(dt,state,net.role==='passenger');
    } else {
      const distance=Math.hypot(net.x-pedestrian.position.x,net.z-pedestrian.position.z);
      pedestrian.position.set(net.x,walkGround(net.x,net.z,net.heading,net.deck),net.z);
      pedestrian.rotation.y=net.heading;
      footSpeed=net.speed;
      animate(footSpeed>.18?footSpeed>3.5?'run':'walk':'idle',dt,footSpeed);
      sound.footstep(distance<.6?distance:0,pedestrian.position,footSpeed>3.5);
    }
  }

  function cityTopics(position, now) {
    const topics = [];
    if (!state.driving && (localPolice?.warned || multiplayer.own.police === 'warning')) topics.push('police');
    if (!state.driving && now - lastHurt < 4000) topics.push(profile.character === 'miki' && lastHitWasHeavy ? 'heavy-hit' : 'hurt');
    if (multiplayer.role === 'driver') {
      if (now - lastCrash < 5500) topics.push('crash');
      if (multiplayer.own.model === 'yugo' && now - lastCarFault < 5000) {
        if (anotherFault) topics.push('another-fault');
        topics.push('car-fault');
      }
      if (profile.character !== 'miki' && now - lastForwardAt < 6000 && Math.abs(state.speed) < .6 &&
          walkerCrossingAhead(car, vehicleSpecs(multiplayer.own.model), sidewalk.walkers)) topics.push('crossing-wait');
    } else if (multiplayer.role === 'passenger') {
      if (profile.character === 'student' && now - passengerMovedAt < 5000) topics.push('seat');
    } else if (!state.driving) {
      if (multiplayer.movingCars.some(vehicle => trafficThreatensWalker(position, vehicle))) lastClosePass = now;
      if (now - lastClosePass < 5000) topics.push('close-pass');
    }
    if (addressed && now >= addressed.at) {
      const { actor, route, topic, at } = addressed;
      const present = route ? actor.route === route : cafePatrons.patrons.includes(actor);
      if (now - at > 2500 || state.driving || !present || actor.fighting || !actor.pedestrian.visible ||
          position.distanceTo(actor.pedestrian.position) > 4) addressed = undefined;
      else topics.push(topic);
    }
    const artwork = cityWorld.politicalArtwork(position, camera);
    if (artwork) {
      topics.push(artwork);
      if (artwork === 'ana-razumem') topics.push('ana');
    }
    if (!playerDeck && nearRoadwork(events.roadworks, position, 12)) topics.push('works');
    for (const site of landmarks) {
      if (site.kind !== 'rectorate' && site.kind !== 'museum') continue;
      if (Math.hypot(position.x - site.x, position.z - site.z) > 45) continue;
      const eye = { x: position.x, y: position.y + 1.6, z: position.z };
      if (site.facades.some(front => {
        projection.copy(front).project(camera);
        return Math.abs(projection.x) < .85 && Math.abs(projection.y) < .85 && Math.abs(projection.z) < 1 &&
          clearSight(eye, front, cityWorld.blocked);
      })) topics.push(site.kind === 'rectorate' ? 'campus' : 'museum');
    }
    if (profile.character === 'miki' && (multiplayer.role === 'foot' && footSpeed > .55 ||
        multiplayer.role === 'driver' && Math.abs(state.speed) > 1.8)) topics.push('setting-out');
    return topics;
  }

  function reactToCity(player, now, manual = false) {
    if ((!manual && now < nextReactionCheck) || !sound.speechReady) return;
    nextReactionCheck = now + 300;
    const topics = cityTopics(player.position, now);
    reactions(topics, now, sayLocal, manual);
    if (manual && !topics.some(topic => remarks.some(line => line.topic === topic))) {
      notice('Look at a campaign poster or approach a city landmark to comment.');
    }
  }

  function loop(now) {
    const frameGap = now - (lastTime ?? now);
    const dt = Math.min(0.05, frameGap / 1000);
    lastTime = now;
    time += dt;
    const paused = worldPaused();
    if (paused || !multiplayer.present) look.cancelSwipe();
    else look.advanceSwipe(dt);
    if (paused || frameGap > 250) cancelLocalCombat();
    if (paused) {
      addressed = undefined;
      sound.stopSpeech('player-remark');
      sound.stopSpeech('street-voice');
      subtitle.hidden = true;
      remarkUntil = 0;
      cancelHorn();
      impactAccent.clear();
    }
    if (paused && (look.pointerId !== undefined || cameraInput.pinching)) cameraInput.cancel();
    const guard = paused ? undefined : guardHeading(now);
    updateOnlinePlayer(dt, now, paused, guard);
    if (!multiplayer.present) {
      requestAnimationFrame(loop);
      return;
    }

    const player = state.driving ? car : pedestrian;
    if (!subtitle.hidden && now >= remarkUntil) subtitle.hidden = true;
    const speakingOnFoot = localTopic && !subtitle.hidden && !state.driving && footSpeed < .18 && !paused;
    const takingNotes = Boolean(speakingOnFoot && profile.character === 'student' &&
      ['works', 'campus', 'students', 'ana-razumem', 'vucic'].includes(localTopic));
    if (notebook) notebook.visible = takingNotes;
    if (takingNotes) {
      pose.reach('right', -.14, 1.18, .19, .85);
      pose.reach('left', .16, 1.15, .22, .65);
    } else if (speakingOnFoot && profile.character === 'caci') {
      pose.reach('right', -.43, 1.34, .30, .7);
      pose.nod(-.14);
    }
    phone.update(dt, state.driving);
    const warning = warningLights.update(dt, { driving: state.driving && multiplayer.own?.model === 'yugo', paused, revs: state.revs, handbrake,
      serviced: wallet.owns('service') }, () => {
        anotherFault = Number.isFinite(lastCarFault);
        lastCarFault = now;
      });
    cityWorld.update(player.position.x, player.position.z);
    weather.updateClock();
    rail.update(player.position);
    flights.update();
    updateCamera(player, dt, now);
    scenery.updateTrees(camera.position, time, weather.acoustics.windX, weather.acoustics.windZ);
    cafePatrons.update(time, dt, player.position, weather.acoustics);
    sidewalk.update(time, dt, player.position, car, state.driving && !paused ? state.speed : 0);
    updateLocalPolice(now, dt);
    const policeStoppedFight = localPolice?.warned || multiplayer.own.police === 'warning';
    if (!multiplayer.ready || state.driving || policeStoppedFight) {
      localStrike = undefined;
      queuedPunch = 0;
    }
    if (localStrike) landLocalPunch(now);
    if (queuedPunch >= now && now >= nextPunch) handleAction('KeyJ');
    npcMelee.update(now, dt, pedestrian, !state.driving && !paused, isDown(now), policeStoppedFight, guard);
    const currentGuard = paused ? undefined : guardHeading(now);
    if (!state.driving) {
      const playerGround = (x,z) => walkGround(x,z,pedestrian.rotation.y,playerDeck);
      poseMelee(avatar, fightEffect, now, currentGuard, playerGround, playerMeleeBlocked, reducedMotion, footSpeed);
    }
    if (guarding !== (currentGuard !== undefined)) {
      guarding = currentGuard !== undefined;
      for (const button of guardButtons) button.setAttribute('aria-pressed', String(guarding));
    }
    if (!combatResult.hidden && now >= feedbackUntil) combatResult.hidden = true;
    const impactPitch = impactAccent.update(now, paused);
    const fallPitch = frameKnockdown(dt, now, paused);
    if (!state.driving && view.mode < 2 && !skyTrack && (impactPitch || fallPitch || view.fallLift)) {
      camera.rotateX((phone.open ? 0 : impactPitch) + fallPitch);
      camera.updateMatrixWorld();
    }
    frameFallWidth(dt, now, paused);
    const darkness = weather.render(dt, camera, follow);
    cityWorld.lightBillboards(darkness, player.position, !afterFirstControl);
    if (!paused) reactToCity(player, now);
    const engineModel = multiplayer.own?.model ?? 'yugo';
    const parkedCar = multiplayer.engineCar;
    const outsideEngine = parkedCar?.localToWorld(engineOrigin.set(0, .35,
      vehicleSpecs(engineModel).engineRear ? -1.12 : 1.12));
    sound.update({
      position: player.position, yaw: view.yaw, driving: state.driving, speed: state.speed,
      engineLoad: state.engineLoad, revs: state.revs, shift: (state.shift || 0) / vehicleSpecs(engineModel).drive.shiftTime,
      slip: state.slip, weather: weather.acoustics, paused, quiet: false,
      engineModel, engineOrigin: state.driving ? car.position : outsideEngine ?? null,
    });
    face.update(dt, footSpeed);
    flights.render(camera, darkness, wetness.value);
    updateHUD(player, darkness > 0.12, warning);
    multiplayer.projectLabels(project,player.position);
    cityRenderer.render(scene, camera);
    if (afterFirstControl && !paused && !document.getElementById('game').inert) {
      afterFirstControl.resolve();
      afterFirstControl = undefined;
    }
    requestAnimationFrame(loop);
  }

  window.addEventListener('resize', resize);
  resize();
  setMode(false);
  await Promise.all([cityRenderer.prepare(scene, camera), prepareTrafficMaterial(prepareDetail), screenReady]);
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
    const rail = createRail(scene, ui['rail-status'], loadData);
    const mapFiles = [loadData('stari-grad.json'), loadData('elevation.json'), cityManifest()];
    const trackMap = countCompletedLoads(mapFiles.length, fraction => loading.report('map', fraction));
    const sourceModels = createSourceModels();
    const playerSetup = createPlayerSetup(sourceModels);
    const firstVisit = playerSetup.needsIntroduction;
    const profileReady = playerSetup.choose();
    const common = ['fountain', 'lamp', 'bench', 'cafe', 'bin', 'planter', 'manhole', 'tree',
      'walker', 'neighbor', 'commuter', 'local', 'rade'];
    const trackModel = countCompletedLoads(common.length + 3, fraction => loading.report('models', fraction));
    const selectedReady = profileReady.then(async profile => {
      await Promise.all([playerCharacters[profile.character].asset, selectedGarageModel(profile), 'carWearTexture']
        .map(model => sourceModels.load(model).then(trackModel)));
      return profile;
    });
    const modelsReady = Promise.all(common.map(model => sourceModels.load(model, { priority: false }).then(trackModel)));
    const { textures, ready: materialsReady, refine } = loadMaterials(renderer, scene, fraction => loading.report('materials', fraction));
    // Audio device initialization can block. Run it while the startup downloads are in flight.
    const audioReady = new Promise(resolve => setTimeout(() => resolve(prepareWorldAudio()), 0));
    const wetness = { value: 0 };
    const vehicleWeather = { wetness, snow: { value: 0 } };
    const cityReady = Promise.all(mapFiles.map(file => file.then(trackMap))).then(async ([map, elevations, manifest]) => {
      const centerTerrain = createTerrain(elevations);
      const cityWorld = createCityWorld({ scene, manifest, center: map, terrain: centerTerrain, elevations, textures, wetness,
        uploadTexture: texture => renderer.initTexture(texture) });
      const [layout, lightFortress] = await Promise.all([
        Promise.resolve().then(() => {
          const center = new THREE.Group();
          const layout = buildCity(center, map, textures, centerTerrain, wetness);
          freezeStaticTransforms(center);
          scene.add(center);
          return layout;
        }),
        Promise.resolve().then(() => buildFortress(scene, map, centerTerrain, textures)),
        cityWorld.prepare(...spawn),
      ]);
      return { map, elevations, manifest, centerTerrain, cityWorld, layout, lightFortress };
    });
    const [{ map, elevations, manifest, centerTerrain, cityWorld, layout, lightFortress }, profile, audio] = await Promise.all([
      cityReady, selectedReady, audioReady, modelsReady, materialsReady,
    ]);
    loading.report('city', .5);
    const { terrain, blocked: worldBlocked } = cityWorld;
    let resolveFirstControl;
    const firstControl = new Promise(resolve => { resolveFirstControl = resolve; });
    const afterFirstControl = { promise: firstControl, resolve: resolveFirstControl };
    afterFirstControl.promise.then(() => {
      sourceModels.startStreaming();
      void refine(common.map(name => sourceModels[name].scene ?? sourceModels[name]))
        .catch(error => console.warn('Using surface previews', error));
      void placeCityScans(scene, centerTerrain).catch(error => console.warn('Makedonska scan unavailable', error));
    });
    const scenery = dressStreets(scene, map, centerTerrain, worldBlocked, layout, sourceModels,
      [textures.treeSide, textures.treeFront], textures.linden, [textures.parkShrub, textures.parkBloom]);
    placeFountain(scene, sourceModels.fountain, centerTerrain, map.fountain);
    const transit = createTransit(scene, terrain, ui['transit-status'], afterFirstControl.promise);
    loading.report('city');
    await rail.ready;
    const car = new THREE.Group();
    car.visible = false;
    scene.add(car);
    const weather = createWeather({
      scene, renderer, sun, ambient, car, scenery, wetness, snowWear: vehicleWeather.snow, lightFortress,
      button: ui['city-mode'], status: ui.weather, clockLabel: ui['phone-clock'],
    });
    const flights = createFlights(scene, elevations.originMeters, ui['flight-mode'], ui['flight-status'], ui.map);
    const radio = createRadio();
    const groundLevel = (x,z) => cityWorld.inCore(x,z) ? layout.groundLevel(x,z) : cityWorld.groundLevel(x,z);
    await launch({ map, manifest, cityWorld, terrain, groundLevel, worldBlocked, scenery, profile, playerSetup, firstVisit,
      people: sourceModels, scene, renderer, weather, transit, rail, flights, radio, wetness, vehicleWeather, car, audio, afterFirstControl });
    loading.complete();
  } catch (error) {
    console.error(error);
    document.getElementById('player-setup').close();
    loading.fail('The city couldn’t finish loading. Reload the game to try again.');
  }
}

init();
