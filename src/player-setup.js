import * as THREE from 'three';
import { createCarPreview } from './car-preview.js';
import { makePlayerAvatar } from './player-avatars.js';
import { playerCharacters, playerName, playerProfileKey, readPlayerProfile, validCharacter } from './player-identity.js';
import { garage } from './vehicles.js';

function createPreview(canvas, assets) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(canvas.width, canvas.height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, canvas.width / canvas.height, .1, 12);
  scene.add(new THREE.HemisphereLight('#e9ece2', '#785948', 2));
  const key = new THREE.DirectionalLight('#ffe4c3', 2.6);
  key.position.set(-3, 3, 4);
  const rim = new THREE.DirectionalLight('#bae5e2', 1.3);
  rim.position.set(1.7, 2.3, -2);
  scene.add(key, rim);
  const avatars = new Map();
  return {
    render(id) {
      if (!avatars.has(id)) avatars.set(id, makePlayerAvatar(scene, assets, id, true));
      for (const [key, { pedestrian }] of avatars) pedestrian.visible = key === id;
      camera.position.set(.67, 1.52, id === 'caci' ? 3.12 : 2.74);
      camera.lookAt(0, 1.16, 0);
      renderer.setClearColor(new THREE.Color(playerCharacters[id].accent).multiplyScalar(.18));
      renderer.render(scene, camera);
    },
    dispose() {
      renderer.dispose();
    },
  };
}

export function createPlayerSetup(assets) {
  const dialog = document.getElementById('player-setup');
  const form = document.getElementById('player-setup-form');
  const name = document.getElementById('player-name');
  const choices = document.getElementById('player-characters');
  const carChoice = document.getElementById('starter-car-choice');
  const car = document.getElementById('starter-car');
  const title = document.getElementById('player-setup-title');
  const submit = document.getElementById('save-player-setup');
  const close = document.getElementById('close-player-setup');
  const status = document.getElementById('player-setup-status');
  const canvas = document.getElementById('player-preview');
  const description = document.getElementById('player-character-description');
  const previewStatus = document.getElementById('player-preview-status');
  let profile;
  for (const storage of ['localStorage', 'sessionStorage']) {
    try { profile = readPlayerProfile(window[storage]); } catch { /* Try the next storage scope. */ }
    if (profile) break;
  }
  let firstRun;
  let preview, previewRequest = 0;

  const refreshCarPreview = createCarPreview({ dialog, select: car, mount: document.getElementById('starter-car-preview'), assets });

  for (const [id, option] of Object.entries(playerCharacters)) {
    const card = document.createElement('label');
    card.className = 'player-choice';
    card.style.setProperty('--character-accent', option.accent);
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'character';
    radio.value = id;
    const label = document.createElement('span');
    label.textContent = option.label;
    card.append(radio, label);
    choices.append(card);
  }

  async function refreshPreview() {
    const character = form.elements.character.value;
    const option = playerCharacters[character];
    const request = ++previewRequest;
    description.textContent = option.description;
    canvas.hidden = true;
    previewStatus.hidden = false;
    previewStatus.textContent = 'Loading character preview…';
    try {
      await assets.load(option.asset);
      if (!dialog.open || request !== previewRequest) return;
      preview ??= createPreview(canvas, assets);
      preview.render(character);
      canvas.setAttribute('aria-label', `${option.label} character preview`);
      canvas.hidden = false;
      previewStatus.hidden = true;
    } catch {
      if (dialog.open && request === previewRequest) previewStatus.textContent = 'Character preview unavailable.';
    }
  }

  function show(editing) {
    name.value = profile?.name ?? '';
    name.setCustomValidity('');
    form.elements.character.value = profile?.character ?? 'miki';
    car.value = profile?.carModel ?? 'yugo';
    carChoice.hidden = car.disabled = editing;
    dialog.toggleAttribute('data-first-visit', !editing);
    title.textContent = editing ? 'Edit character' : 'Welcome to Belgrade';
    close.hidden = !editing;
    submit.textContent = editing ? 'Save and rejoin' : 'Enter Belgrade';
    status.textContent = '';
    dialog.showModal();
    refreshCarPreview();
    void refreshPreview();
  }

  choices.addEventListener('change', refreshPreview);
  name.addEventListener('input', () => name.setCustomValidity(''));
  dialog.addEventListener('close', () => {
    previewRequest++;
    preview?.dispose();
    preview = undefined;
  });
  dialog.addEventListener('cancel', event => { if (firstRun) event.preventDefault(); });
  close.addEventListener('click', () => dialog.close());
  form.addEventListener('submit', event => {
    event.preventDefault();
    const clean = playerName(name.value);
    if (!clean) {
      name.setCustomValidity('Enter a name with at least one letter or number.');
      name.reportValidity();
      return;
    }
    const character = form.elements.character.value;
    if (!validCharacter(character)) return;
    const carModel = firstRun ? car.value : profile.carModel;
    if (!garage.includes(carModel)) return;
    const next = { name: clean, character, carModel, firstRide: firstRun ? 'drive' : profile.firstRide };
    const changed = !profile || clean !== profile.name || character !== profile.character;
    try {
      localStorage.setItem(playerProfileKey, JSON.stringify(next));
    } catch {
      try { sessionStorage.setItem(playerProfileKey, JSON.stringify(next)); } catch {
        if (!firstRun && changed) {
          status.textContent = 'Allow site storage in your browser to switch characters.';
          return;
        }
      }
    }
    profile = next;
    dialog.close();
    if (firstRun) {
      const resolve = firstRun;
      firstRun = undefined;
      resolve(profile);
    } else if (changed) location.reload();
  });

  function savePreference(key,value) {
    profile[key]=value;
    for (const scope of ['localStorage','sessionStorage']) {
      try {
        const storage=window[scope];
        const saved=readPlayerProfile(storage);
        if (saved?.name===profile.name && saved.character===profile.character) {
          storage.setItem(playerProfileKey,JSON.stringify({...saved,[key]:value}));
        }
      } catch { /* The preference still applies for this visit. */ }
    }
  }

  return {
    get open() { return dialog.open; },
    get needsIntroduction() { return !profile || Boolean(profile.firstRide); },
    setGarageModel(model) {
      if (garage.includes(model) && profile?.carModel!==model) savePreference('carModel',model);
    },
    setFirstRide(stage) {
      if (profile?.firstRide && profile.firstRide!==stage) savePreference('firstRide',stage);
    },
    choose() {
      if (profile) return Promise.resolve(profile);
      return new Promise(resolve => {
        firstRun = resolve;
        show(false);
      });
    },
    edit() { show(true); },
  };
}
