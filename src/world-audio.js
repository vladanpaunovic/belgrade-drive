import { createVehicleEngine } from './vehicle-engine.js';
import { clearSight } from './sightline.js';
import { createStreetVoices } from './street-voices.js';
import { startCarHorn } from './car-horns.js';

const audioRoot = `${import.meta.env.BASE_URL}audio/`;
const stepSurfaces = ['paving', 'grass'];
const assetNames = [
  'door-open', 'door-close', 'traffic', 'rain', 'rain-glass', 'wind', 'birds', 'chatter',
  ...stepSurfaces.flatMap(surface => ['l1', 'l2', 'r1', 'r2'].map(variant => `${surface}-${variant}`)),
];
const muteKey = 'belgrade-city-sound';
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const impactSounds = {
  building: { pitch: 78, noise: 680, decay: .19 },
  tree: { pitch: 112, noise: 440, decay: .15 },
  vehicle: { pitch: 145, noise: 1770, decay: .23 },
  transit: { pitch: 96, noise: 1240, decay: .24 },
  street: { pitch: 204, noise: 1120, decay: .14 },
};

function openAudioContext() {
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  if (Audio) {
    try { return new Audio(); } catch { /* A later gesture can retry. */ }
  }
}

export function prepareWorldAudio() {
  let muted = false;
  try { muted = localStorage.getItem(muteKey) === 'off'; } catch { /* Session setting still works. */ }
  const context = muted ? undefined : openAudioContext();
  const setupGestures = new AbortController();
  if (context && context.state !== 'running') {
    const resume = event => {
      if (event.isTrusted && context.state !== 'running') void context.resume().catch(() => {});
    };
    const options = { capture: true, signal: setupGestures.signal };
    window.addEventListener('keydown', resume, options);
    window.addEventListener('pointerup', resume, options);
  }
  return { context, muted, setupGestures };
}

export function createWorldAudio({ button, car, traffic, transit, sidewalk, cafePatrons, cityWorld, groundLevel, onSpeech, onStreetLine }, prepared) {
  const files = new Map();
  const decoding = new Map();
  const buffers = new Map();
  const loops = new Map();
  const passing = new Map();
  let { muted } = prepared;
  let context;
  let master;
  let exterior;
  let exteriorGain;
  let engine;
  let nextMix = 0;
  let listener, listenerDriving;
  let footTravel = 0;
  let footIndex = 0;
  let doorSequence = 0;
  let doorSounds = [];
  const speech = new Map();
  const pickStreetVoice = createStreetVoices();
  let impactNoise;

  function fetchClip(name) {
    if (!files.has(name)) {
      const path = name.includes('/') ? name : `city/${name}`;
      files.set(name, fetch(audioRoot + path + '.mp3')
        .then(response => {
          if (!response.ok) throw Error('Audio unavailable');
          return response.arrayBuffer();
        })
        .catch(() => { files.delete(name); }));
    }
    return files.get(name);
  }

  function prepareClip(name) {
    if (!decoding.has(name)) {
      decoding.set(name, fetchClip(name).then(bytes => bytes && context.decodeAudioData(bytes))
        .catch(() => { files.delete(name); })
        .then(buffer => {
          if (buffer) buffers.set(name, buffer);
          else decoding.delete(name);
          return buffer;
        }));
    }
    return decoding.get(name);
  }

  function applyMaster() {
    button.setAttribute('aria-pressed', String(!muted));
    button.textContent = muted ? 'City sound off' : 'City sound on';
    master?.gain.setTargetAtTime(muted || document.hidden ? 0 : .85, context.currentTime, .04);
    if (muted || document.hidden) stopSpeech();
  }

  function unlock() {
    if (muted) return;
    if (!context) {
      context = prepared.context ?? openAudioContext();
      if (!context) return;
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.knee.value = 12;
      limiter.ratio.value = 6;
      master = context.createGain();
      master.gain.value = 0;
      master.connect(limiter).connect(context.destination);
      exterior = context.createBiquadFilter();
      exterior.type = 'lowpass';
      exterior.frequency.value = 950;
      exteriorGain = context.createGain();
      exteriorGain.gain.value = .34;
      exterior.connect(exteriorGain).connect(master);
      engine = createVehicleEngine(context, master);
      for (const name of assetNames) void prepareClip(name);
      applyMaster();
    }
    if (context.state !== 'running') void context.resume().catch(() => {});
    return context;
  }

  button.addEventListener('click', () => {
    muted = !muted;
    try { localStorage.setItem(muteKey, muted ? 'off' : 'on'); } catch { /* Session setting still works. */ }
    if (!muted) unlock();
    applyMaster();
  });
  window.addEventListener('keydown', event => {
    if (event.isTrusted && !event.metaKey && !event.ctrlKey && !event.altKey) unlock();
  }, { capture: true });
  window.addEventListener('pointerdown', event => { if (event.pointerType === 'mouse') unlock(); }, { capture: true });
  window.addEventListener('pointerup', unlock, { capture: true });
  prepared.setupGestures?.abort();
  if (prepared.context?.state === 'running' || navigator.userActivation?.hasBeenActive) unlock();
  document.addEventListener('visibilitychange', applyMaster);
  applyMaster();
  void fetchClip('door-open');
  void fetchClip('door-close');

  function makeVoice(buffer, output, gain, pan, rate, loop = false) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = rate;
    const level = context.createGain();
    level.gain.value = gain;
    source.connect(level);
    const panner = context.createStereoPanner?.();
    if (panner) {
      panner.pan.value = pan;
      level.connect(panner).connect(output);
    } else level.connect(output);
    source.onended = () => {
      source.disconnect();
      level.disconnect();
      panner?.disconnect();
    };
    return { source, level, panner };
  }

  function play(name, volume, pan, rate, at, output) {
    const buffer = buffers.get(name);
    if (!buffer) return;
    const voice = makeVoice(buffer, output, volume, pan, rate);
    voice.source.start(at);
    return voice.source;
  }

  function stopSpeech(channel) {
    for (const [slot, request] of speech) {
      if (channel && request.channel !== channel) continue;
      speech.delete(slot);
      request.mouth?.(0);
      if (request.channel === 'street-voice') onStreetLine?.();
      if (request.source) {
        request.source.stop();
        onSpeech([...speech.values()].some(voice => voice.source));
      }
    }
  }

  function speak(clip, channel, mouth, origin, onStart, canStart) {
    if (muted || document.hidden || !unlock()) return;
    const slot = channel === 'impact' ? 'impact' : 'dialogue';
    const current = speech.get(slot);
    if (current && (channel === 'player-remark' || channel === 'street-voice')) return;
    if (current) stopSpeech(current.channel);
    const name = `voices/${clip}`;
    const request = { channel, mouth, origin };
    speech.set(slot, request);
    function start(buffer) {
      if (speech.get(slot) !== request) return;
      if (!buffer || (canStart && !canStart())) {
        speech.delete(slot);
        return;
      }
      const { source, level, panner } = makeVoice(buffer, master,
        channel === 'street-voice' ? 0 : slot === 'dialogue' && speech.get('impact')?.source ? .38 : 1, 0, 1);
      source.addEventListener('ended', () => {
        if (speech.get(slot) !== request) return;
        speech.delete(slot);
        mouth?.(0);
        if (channel === 'street-voice') onStreetLine?.();
        onSpeech([...speech.values()].some(voice => voice.source));
      }, { once: true });
      request.source = source;
      request.level = level;
      request.panner = panner;
      request.startAt = context.currentTime + .012;
      if (mouth) {
        request.samples = buffer.getChannelData(0);
        request.sampleRate = buffer.sampleRate;
      }
      source.start(request.startAt);
      onStart?.(buffer.duration);
      onSpeech(true);
    }
    if (buffers.has(name)) start(buffers.get(name));
    else void prepareClip(name).then(start);
    return request;
  }

  function updateSpeechPose(request, now) {
    if (!request.samples || now < request.startAt) return;
    const { samples, sampleRate, startAt, mouth } = request;
    const start = Math.floor((now - startAt) * sampleRate);
    const end = Math.min(samples.length, start + Math.round(sampleRate * .024));
    let energy = 0;
    let count = 0;
    for (let i = start; i < end; i += 16) {
      energy += samples[i] ** 2;
      count++;
    }
    mouth(count ? clamp((Math.sqrt(energy / count) - .018) * 5.5, 0, 1) : 0);
  }

  function door() {
    if (!unlock() || muted || document.hidden) return;
    const sequence = ++doorSequence;
    const started = performance.now();
    Promise.all(['door-open', 'door-close'].map(name => buffers.get(name) ?? prepareClip(name))).then(([open]) => {
      if (sequence !== doorSequence || performance.now() - started > 850 || muted || document.hidden) return;
      const at = context.currentTime + .012;
      for (const source of doorSounds) source.stop(at);
      doorSounds = [
        play('door-open', .68, -.09, 1, at, master),
        play('door-close', .72, -.09, 1, at + clamp((open?.duration ?? .6) * .76, .4, .76), master),
      ].filter(Boolean);
    });
  }

  function footstep(distance, position, running) {
    if (!context || context.state !== 'running' || muted) return;
    if (distance <= .001) { footTravel = 0; return; }
    footTravel += distance;
    const stride = running ? 1.53 : 1.07;
    if (footTravel < stride) return;
    footTravel -= stride;
    const { x, z } = position;
    const grass = groundLevel(x, z) < .08 && cityWorld.isPark(x, z);
    const side = footIndex % 2 ? 'r' : 'l';
    const variant = Math.floor(footIndex++ / 2) % 2 + 1;
    play(`${grass ? 'grass' : 'paving'}-${side}${variant}`, running ? .56 : .42,
      side === 'l' ? -.17 : .17, .97 + Math.random() * .08, context.currentTime, exterior);
  }

  function tone(at, frequency, length, volume, type, endFrequency) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, at + length);
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + Math.min(.024, length / 4));
    gain.gain.exponentialRampToValueAtTime(.0001, at + length);
    oscillator.connect(gain).connect(master);
    oscillator.start(at);
    oscillator.stop(at + length);
  }

  function collisionNoise(at, frequency, decay, volume, pan, rate) {
    if (!impactNoise) {
      impactNoise = context.createBuffer(1, Math.ceil(context.sampleRate * .29), context.sampleRate);
      const samples = impactNoise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    filter.Q.value = .75;
    filter.connect(master);
    const { source, level } = makeVoice(impactNoise, filter, .0001, pan, rate);
    level.gain.setValueAtTime(.0001, at);
    level.gain.exponentialRampToValueAtTime(volume, at + .008);
    level.gain.exponentialRampToValueAtTime(.0001, at + decay);
    source.addEventListener('ended', () => filter.disconnect(), { once: true });
    source.start(at);
    source.stop(at + decay);
  }

  function layer(bank, key, name, volume, pan, rate, output) {
    let voice = bank.get(key);
    if (!voice) {
      const buffer = buffers.get(name);
      if (volume < .003 || !buffer) return;
      voice = makeVoice(buffer, output, 0, pan, rate, true);
      voice.source.start(context.currentTime, Math.random() * buffer.duration);
      bank.set(key, voice);
    }
    const now = context.currentTime;
    voice.level.gain.setTargetAtTime(volume, now, .12);
    voice.panner?.pan.setTargetAtTime(pan, now, .10);
    voice.source.playbackRate.setTargetAtTime(rate, now, .12);
  }

  function mixEngine({ position, driving, engineLoad, revs, shift, engineModel, engineOrigin }, panFrom, attenuation) {
    const dx = engineOrigin ? engineOrigin.x - position.x : 0;
    const dz = engineOrigin ? engineOrigin.z - position.z : 0;
    const distance = engineOrigin ? Math.hypot(dx, dz) : Infinity;
    const load = driving ? engineLoad : 0;
    const presence = driving ? .54 + .27 * Math.max(0, load) : .5 * Math.max(0, 1 - distance / 16) ** 2;
    engine.mix(engineModel, {
      rpm: driving ? revs || 900 : 900, load, gain: presence * attenuation,
      pan: driving ? 0 : panFrom(dx, dz, distance), exterior: !driving, shift: driving ? shift : 0,
    });
  }

  function clearStreetPath(a, b) {
    return clearSight({ x: a.x, y: a.y + 1.35, z: a.z }, { x: b.x, y: b.y + 1.35, z: b.z }, cityWorld.blocked);
  }

  function update({ position, yaw, driving, speed, engineLoad = 0, revs, shift = 0, slip, weather, paused, quiet, engineModel = 'yugo', engineOrigin = car.position }) {
    listener = position;
    listenerDriving = driving;
    if (!context || context.state !== 'running' || document.hidden) return;
    const now = context.currentTime;
    for (const request of speech.values()) updateSpeechPose(request, now);
    if (now < nextMix) return;
    nextMix = now + .05;
    const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
    const panFrom = (dx, dz, distance) => clamp((dx * rightX + dz * rightZ) / Math.max(3, distance), -.9, .9);
    if (!paused && !muted && !speech.size) {
      const next = pickStreetVoice(now, position, sidewalk.walkers, cafePatrons.patrons, driving, clearStreetPath);
      if (next) {
        const { actor, line } = next;
        const route = actor.route;
        const present = () => actor.pedestrian.visible && !actor.fighting &&
          (route ? actor.route === route : cafePatrons.patrons.includes(actor));
        // A recycled walker must never carry an old line across the map mid-sentence.
        const origin = actor.pedestrian.position.clone();
        const request = speak(line.clip, 'street-voice', weight => { if (present()) actor.pose.mouth(weight); }, origin,
          seconds => { onStreetLine?.(line, actor, next.addressed, seconds); next.onStart?.(context.currentTime, seconds); },
          () => present() && (next.stillRelevant ? next.stillRelevant(listener, listenerDriving) : !listenerDriving) &&
            actor.pedestrian.position.distanceTo(listener) < 10 && clearStreetPath(listener, actor.pedestrian.position));
        if (request) request.street = { actor, present };
      }
    }
    const dialogue = speech.get('dialogue');
    if (dialogue?.level) {
      if (dialogue.street?.present()) dialogue.origin.copy(dialogue.street.actor.pedestrian.position);
      let volume = speech.get('impact')?.source ? .38 : 1;
      if (dialogue.origin) {
        const dx = dialogue.origin.x - position.x;
        const dz = dialogue.origin.z - position.z;
        const distance = Math.hypot(dx, dz);
        dialogue.panner?.pan.setTargetAtTime(panFrom(dx, dz, distance), now, .09);
        volume *= dialogue.street ? (driving ? .35 : .72) * clamp(1 - distance / 14, 0, 1) :
          clamp(1.15 - distance * .04, .04, 1);
      }
      dialogue.level.gain.setTargetAtTime(volume, now, .08);
    }
    exterior.frequency.setTargetAtTime(driving ? 950 : weather.snow > .25 ? 4800 : 12500, now, .14);
    exteriorGain.gain.setTargetAtTime(driving ? .34 : 1, now, .13);
    const attenuation = paused ? .48 : 1;
    const streetAttenuation = quiet ? attenuation * .43 : attenuation;
    const rain = weather.rain * (1 - .7 * weather.snow);
    const wind = Math.hypot(weather.windX, weather.windZ);
    const inPark = cityWorld.isPark(position.x, position.z);
    const velocity = Math.abs(speed);
    mixEngine({ position, driving, engineLoad, revs, shift, engineModel, engineOrigin }, panFrom, attenuation);
    const scrub = Math.min(.24, Math.max(0, Math.abs(slip) - .06) * velocity * .07);
    layer(loops, 'tires', 'traffic', driving ? scrub * attenuation : 0,
      clamp(slip, -.25, .25), 1.55 + Math.min(.4, velocity * .03), master);
    layer(loops, 'rain', 'rain', rain * .54 * attenuation, 0, 1, exterior);
    layer(loops, 'rain-glass', 'rain-glass', driving ? rain * .48 * attenuation : 0, 0, 1, master);
    layer(loops, 'wind', 'wind', (.061 + Math.min(.28, wind * .024) + (driving ? velocity * .004 : 0)) * attenuation,
      panFrom(-weather.windX, -weather.windZ, wind) * .45, .92 + Math.min(.24, wind * .013), exterior);
    layer(loops, 'birds', 'birds', inPark ? .40 * (1 - rain) * (1 - weather.snow) * (1 - weather.darkness) * attenuation : 0,
      0, 1, exterior);

    let crowd = 0;
    let crowdPan = 0;
    function addCrowd(actors, volume) {
      for (const { pedestrian } of actors) {
        if (!pedestrian.visible) continue;
        const dx = pedestrian.position.x - position.x, dz = pedestrian.position.z - position.z;
        const distance = Math.hypot(dx, dz);
        const presence = Math.max(0, 1 - distance / 24) ** 2 * volume;
        crowd += presence;
        crowdPan += panFrom(dx, dz, distance) * presence;
      }
    }
    addCrowd(sidewalk.walkers, .115);
    addCrowd(cafePatrons.patrons, .22);
    layer(loops, 'chatter', 'chatter', Math.min(.38, crowd) * streetAttenuation,
      crowd ? crowdPan / crowd : 0, 1, exterior);

    const candidates = [];
    function vehicle(key, x, z, motion, transitType) {
      const dx = x - position.x, dz = z - position.z;
      const distance = Math.hypot(dx, dz);
      const reach = transitType === undefined ? 73 : 93;
      const presence = Math.max(0, 1 - distance / reach) ** 2.15;
      if (presence < .02) return;
      candidates.push({ key, presence, pan: panFrom(dx, dz, distance), motion, transitType });
    }
    for (const { id, car, speed } of traffic()) vehicle(id, car.position.x, car.position.z, speed);
    for (const marker of transit.markers) vehicle(marker, marker.x, marker.z, marker.speed, marker.type);
    const nearby = candidates.sort((a, b) => b.presence - a.presence).slice(0, 4);
    for (const [key, voice] of passing) {
      if (nearby.some(candidate => candidate.key === key)) continue;
      voice.level.gain.setTargetAtTime(0, now, .10);
      voice.source.stop(now + .28);
      passing.delete(key);
    }
    for (const { key, presence, pan, motion, transitType } of nearby) {
      const rail = transitType === 0;
      const bus = transitType === 3 || transitType === 11;
      const gain = rail ? Math.min(.68, motion * .15) : bus ? .68 : .49;
      const rate = rail ? .93 + motion * .043 : bus ? .51 + motion * .033 : .74 + motion * .044;
      layer(passing, key, 'traffic', presence * gain * streetAttenuation * (.65 + Math.min(.5, motion * .042)), pan, rate, exterior);
    }
  }

  function startHorn(model, perspective) {
    if (muted || document.hidden) return;
    if (perspective ? context?.state !== 'running' : !unlock()) return;
    return startCarHorn(context, master, model, perspective);
  }

  return {
    unlock, door, footstep, update, speak, stopSpeech,
    get muted() { return muted; },
    get dialogueBusy() { return speech.has('dialogue'); },
    get speechReady() { return muted || context?.state === 'running'; },
    startHorn,
    storyFoley(kind) {
      if (context?.state !== 'running' || muted || document.hidden) return;
      const at=context.currentTime+.01;
      if (kind==='brake') collisionNoise(at,1850,.45,.09,.24,1);
      else for (const delay of [0,.045,.13]) tone(at+delay,kind==='lid'?530:810,.05,.014,'triangle',kind==='lid'?320:480);
    },
    swing(volume = 1, pan = 0) {
      if (context?.state !== 'running' || muted || document.hidden) return;
      collisionNoise(context.currentTime + .012, 2050, .105, .063 * volume, pan, 1.1);
    },
    combatBlock(volume = 1, pan = 0) {
      if (context?.state !== 'running' || muted || document.hidden) return;
      collisionNoise(context.currentTime + .008, 1750, .10, .16 * volume, pan, 1.15);
    },
    combatMiss() {
      if (context?.state !== 'running' || muted || document.hidden) return;
      collisionNoise(context.currentTime + .008, 3400, .08, .034, 0, 1.25);
    },
    scuffle(down = false, volume = 1, pan = 0) {
      if (context?.state !== 'running' || muted || document.hidden) return;
      const at = context.currentTime + .008;
      tone(at, down ? 84 : 112, down ? .17 : .095, (down ? .17 : .105) * volume, 'triangle', 52);
      collisionNoise(at, down ? 650 : 940, down ? .21 : .13, .13 * volume, pan, 1);
    },
    preloadSpeech(clips) {
      for (const clip of clips) void fetchClip(`voices/${clip}`);
    },
    bump(impact, kind, side) {
      if (context?.state !== 'running' || muted || document.hidden) return;
      const at = context.currentTime + .008;
      const { pitch, noise, decay } = impactSounds[kind];
      const level = clamp(impact * .029, .021, .47);
      const rate = .91 + Math.random() * .17;
      tone(at, pitch * rate, decay, level * .63, 'triangle', pitch * .46);
      collisionNoise(at, noise * rate, decay, level, -side * .55, rate);
    },
    horn(model = 'yugo', perspective) {
      startHorn(model, perspective)?.(context.currentTime + .20);
    },
    knock() {
      if (context?.state !== 'running') return;
      const now = context.currentTime + .006;
      tone(now, 205, .066, .044, 'triangle', 110);
      tone(now, 537, .049, .019, 'sine', 470);
    },
  };
}
