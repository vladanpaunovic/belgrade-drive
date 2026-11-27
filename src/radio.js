import { createTunerSound } from './fm-sound.js';

const fm = [
  { id: 's3', name: 'Radio S3', preset: 'S3', mhz: 88.9, format: 'Folk-pop', url: 'https://stream.radios.rs:9004/stream' },
  { id: 'pink', name: 'Radio Pink', preset: 'Pink', mhz: 91.3, format: 'Domestic hits and narodna', url: 'https://edge9.pink.rs/pinkstream' },
  { id: 'play', name: 'PLAY Radio', preset: 'Play', mhz: 92.5, url: 'https://stream.playradio.rs:8443/play.mp3' },
  { id: 's1', name: 'Radio S1', preset: 'S1', mhz: 94.9, url: 'https://stream.radios.rs:9000/stream' },
  { id: 'naxi', name: 'Naxi Radio', preset: 'Naxi', mhz: 96.9, url: 'https://naxi128ssl.streaming.rs:9152/;stream.nsv' },
  { id: 'lola', name: 'Radio Lola', preset: 'Lola', mhz: 101.4, format: 'Traditional and starogradska folk', url: 'https://streaming.tdiradio.com/radiolola.mp3' },
];
const defaultFm = fm.find(item => item.id === 'naxi');
const radioNames = {
  fica: 'Fića analog accessory radio',
  stojadin: 'Stojadin analog cassette radio',
  yugo: 'Koral cassette radio',
  florida: 'Florida electronic cassette radio',
};
const tape = { id: 'local', name: 'Midnight Cruiser', url: `${import.meta.env.BASE_URL}audio/midnight-cruiser.mp3` };
const drivingKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

function readSetting(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function saveSetting(key, value) {
  try { localStorage.setItem(key, value); } catch { /* Keep the current session's setting. */ }
}

export function createRadio() {
  const deck = document.getElementById('yugo-radio');
  const power = document.getElementById('radio');
  const tune = document.getElementById('fm-tune');
  const cassette = document.getElementById('fm-tape');
  const presets = document.getElementById('fm-presets');
  const status = document.getElementById('radio-status');
  const band = document.getElementById('fm-band');
  const frequency = document.getElementById('fm-frequency');
  const stationName = document.getElementById('fm-station');
  const audio = new Audio();
  const sound = createTunerSound();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  audio.preload = 'none';
  const selectedId = readSetting('belgrade-station');
  const tunedId = readSetting('belgrade-last-fm');
  let station = [...fm, tape].find(item => item.id === selectedId) ?? defaultFm;
  let lastFm = station.mhz ? station : fm.find(item => item.id === tunedId) ?? defaultFm;
  let enabled = readSetting('belgrade-radio') === 'on';
  let state = enabled ? 'ready' : 'off';
  let inCar = true;
  let model = 'yugo';
  let returnToTape = false;
  let dialogue = false;
  let tapePosition = 0;
  let playback;
  let dialAngle = 0;

  const presetButtons = fm.map(item => {
    const button = document.createElement('button');
    button.type = 'button';
    const label = document.createElement('span');
    label.textContent = item.preset;
    const value = document.createElement('small');
    value.textContent = item.mhz.toFixed(1);
    button.append(label, value);
    button.setAttribute('aria-label', `${item.name} ${item.mhz} FM`);
    button.title = [`${item.name} · ${item.mhz} FM`, item.format].filter(Boolean).join(' · ');
    button.addEventListener('click', () => select(item));
    presets.append(button);
    return button;
  });

  const controls = [power, tune, cassette, ...presetButtons];
  const canOperate = () => inCar && !document.getElementById('game').inert && !document.querySelector('dialog[open]');
  const volume = () => dialogue ? .13 : .38;
  const showFrequency = mhz => {
    frequency.textContent = mhz.toFixed(1);
    deck.style.setProperty('--tuning-position', `${Math.min(100, Math.max(0, (mhz - 88) / 16 * 100))}%`);
  };

  function sync() {
    const isTape = station === tape;
    deck.dataset.state = state;
    deck.dataset.source = isTape ? 'tape' : 'fm';
    for (const button of controls) button.disabled = !inCar;
    power.setAttribute('aria-pressed', String(enabled && inCar));
    cassette.setAttribute('aria-pressed', String(enabled && isTape));
    for (const [index, button] of presetButtons.entries()) {
      button.setAttribute('aria-pressed', String(enabled && station === fm[index]));
    }
    band.textContent = isTape ? '' : 'FM';
    showFrequency(lastFm.mhz);
    if (state === 'off' || isTape) frequency.textContent = state === 'off' ? '--.-' : 'TAPE';
    const label = ({
      off: 'Radio off', ready: station.name, tuning: isTape ? 'Loading tape…' : 'Tuning…',
      connecting: isTape ? 'Loading tape…' : 'Seeking signal…', playing: station.name,
      failed: isTape ? 'Tape unavailable' : 'No signal',
    })[state];
    stationName.textContent = label;
    const source = isTape ? station.name : `${station.name}, ${station.mhz} FM`;
    status.textContent = state === 'off' ? label : state === 'playing' ? source : `${source} · ${state === 'ready' ? 'ready' : label}`;
    deck.title = state === 'failed' ? `${source} unavailable. Select it again to retry.` : '';
  }

  function stop(next) {
    const active = playback;
    playback = undefined;
    if (active) {
      clearTimeout(active.timeout);
      clearTimeout(active.lockTimer);
      cancelAnimationFrame(active.frame);
      if (active.station === tape && audio.currentTime > 0) tapePosition = audio.currentTime;
    }
    sound.stop();
    audio.pause();
    if (audio.hasAttribute('src')) {
      audio.removeAttribute('src');
      audio.load();
    }
    state = next;
    sync();
  }

  function lock(active) {
    if (playback !== active || !active.ready || !active.swept) return;
    clearTimeout(active.timeout);
    audio.volume = volume();
    state = 'playing';
    sync();
  }

  function sweep(active, fromMhz, duration) {
    sound.play(duration, active.station === tape);
    if (fromMhz !== undefined && !reducedMotion.matches) {
      const start = performance.now();
      function slide(now) {
        if (playback !== active || active.swept) return;
        const fraction = Math.min(1, (now - start) / duration);
        showFrequency(fromMhz + (active.station.mhz - fromMhz) * fraction);
        if (fraction < 1) active.frame = requestAnimationFrame(slide);
      }
      showFrequency(fromMhz);
      active.frame = requestAnimationFrame(slide);
    }
    active.lockTimer = setTimeout(() => {
      if (playback !== active) return;
      active.swept = true;
      if (active.ready) lock(active);
      else {
        state = 'connecting';
        sync();
      }
    }, duration);
  }

  function start(duration = 0, fromMhz) {
    if (!enabled || !inCar || state !== 'ready') return;
    const active = { station, ready: false, swept: !duration };
    playback = active;
    state = duration ? 'tuning' : 'connecting';
    audio.volume = 0;
    audio.loop = station === tape;
    audio.src = station.url;
    if (station === tape && tapePosition > 0) audio.currentTime = tapePosition;
    sync();
    if (duration) sweep(active, fromMhz, duration);
    active.timeout = setTimeout(() => { if (playback === active) stop('failed'); }, 11_000);
    // Start in the input gesture. Keep the stream muted until the dial and media are both ready.
    audio.play().then(() => {
      if (playback !== active) return;
      active.ready = true;
      lock(active);
    }, error => {
      if (playback === active) stop(error?.name === 'NotAllowedError' ? 'ready' : 'failed');
    });
  }

  function setPower(value) {
    enabled = value;
    saveSetting('belgrade-radio', enabled ? 'on' : 'off');
  }

  function select(next, direction = 0) {
    if (model === 'fica' && next === tape) return;
    if (!canOperate() || (station === next && ['tuning', 'connecting', 'playing'].includes(state))) return;
    returnToTape = false;
    const currentMhz = enabled && station.mhz ? Number(frequency.textContent) || station.mhz : undefined;
    stop('ready');
    station = next;
    saveSetting('belgrade-station', station.id);
    setPower(true);
    if (station !== tape) {
      lastFm = station;
      saveSetting('belgrade-last-fm', station.id);
      dialAngle += 53 * (direction || Math.sign(station.mhz - (currentMhz ?? station.mhz)) || 1);
      tune.style.setProperty('--dial-angle', `${dialAngle}deg`);
    }
    const delta = currentMhz === undefined || station === tape ? 0 : Math.abs(station.mhz - currentMhz);
    start(station === tape ? 215 : 430 + Math.min(235, delta * 43), station === tape ? undefined : currentMhz);
  }

  function step(direction) {
    const index = fm.indexOf(lastFm);
    const next = station === tape ? lastFm : fm[(index + direction + fm.length) % fm.length];
    select(next, direction);
  }

  power.addEventListener('click', () => {
    if (!canOperate()) return;
    setPower(!enabled);
    stop(enabled ? 'ready' : 'off');
    if (enabled) start(station === tape ? 215 : 430);
  });
  tune.addEventListener('click', () => step(1));
  cassette.addEventListener('click', () => select(station === tape && enabled && state !== 'failed' ? lastFm : tape));
  audio.addEventListener('error', () => {
    if (playback && audio.error) stop('failed');
  });
  window.addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey || !canOperate()) return;
    if (event.code === 'KeyM' || event.code === 'BracketLeft' || event.code === 'BracketRight') {
      if (event.repeat) return;
      if (event.code === 'KeyM') power.click();
      else step(event.code === 'BracketLeft' ? -1 : 1);
    } else if (state === 'ready' && drivingKeys.has(event.code)) start();
  });
  for (const button of document.querySelectorAll('.touch-drive button, [data-key="KeyE"]')) {
    button.addEventListener('pointerup', () => { if (state === 'ready' && canOperate()) start(); });
  }
  sync();
  return {
    setVehicle(next) {
      model = next;
      const analogOnly = model === 'fica';
      deck.dataset.vehicle = model;
      deck.setAttribute('aria-label', radioNames[model]);
      cassette.hidden = presets.hidden = analogOnly;
      if (analogOnly && station === tape) {
        returnToTape = true;
        station = lastFm;
      } else if (!analogOnly && returnToTape) {
        returnToTape = false;
        station = tape;
      } else return;
      stop(enabled ? 'ready' : 'off');
      if (navigator.userActivation?.isActive !== false) start();
    },
    setDialogue(playing) {
      dialogue = playing;
      if (state === 'playing') audio.volume = volume();
    },
    setInCar(value) {
      if (value === inCar) return;
      inCar = value;
      if (!inCar) stop(enabled ? 'ready' : 'off');
      else {
        sync();
        if (navigator.userActivation?.isActive !== false) start();
      }
    },
  };
}
