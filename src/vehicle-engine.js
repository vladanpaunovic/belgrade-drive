import { engineBands, tones } from './vehicle-engine-wave.js';

export { engineBands, engineWave } from './vehicle-engine-wave.js';

const recordings = ['idle', 'engine-bay'];
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function engineBandWeights(rpm) {
  const index = Number(rpm >= engineBands[1]);
  const blend = clamp((rpm - engineBands[index]) / (engineBands[index + 1] - engineBands[index]), 0, 1);
  const weight = blend * blend * (3 - 2 * blend);
  return index ? [0, 1 - weight, weight] : [1 - weight, weight, 0];
}

function synthesize(model) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./vehicle-engine-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      worker.terminate();
      resolve(data);
    };
    worker.onerror = worker.onmessageerror = event => {
      worker.terminate();
      reject(event.error ?? new Error('Engine synthesis unavailable'));
    };
    worker.postMessage(model);
  });
}

export function createVehicleEngine(context, output) {
  const buffers = new Map();
  const retryAt = new Map();
  let active;

  function prepare(model) {
    if (!buffers.has(model)) {
      const generated = synthesize(model).then(({sampleRate, clips}) => clips.map(({wave, ...clip}) => {
        const buffer = context.createBuffer(1, wave.length, sampleRate);
        buffer.copyToChannel(wave, 0);
        return { ...clip, buffer };
      }));
      const captured = model === 'yugo' ? Promise.allSettled(recordings.map(async (name, index) => {
        const response = await fetch(`${import.meta.env.BASE_URL}audio/yugo/${name}.wav`);
        if (!response.ok) throw Error('Engine recording unavailable');
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        return { buffer, rpm: 1560, captured: true, open: index === 1 };
      })) : [];
      const request = Promise.all([generated, captured]).then(([waves, results]) => {
        const clips = [...waves, ...results.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])];
        buffers.set(model, clips);
        retryAt.delete(model);
        return clips;
      }, () => {
        buffers.delete(model);
        retryAt.set(model, performance.now() + 1000);
      });
      buffers.set(model, request);
    }
    return buffers.get(model);
  }

  function stop() {
    if (!active) return;
    const now = context.currentTime;
    for (const { source, level } of active.layers) {
      level.gain.setTargetAtTime(0, now, .028);
      source.stop(now + .15);
    }
    active = undefined;
  }

  function mix(model, { rpm, load, gain, pan = 0, exterior = false, shift = 0 }) {
    const now = context.currentTime;
    if (model !== active?.model) stop();
    if (!active) {
      if (gain < .003 || (retryAt.get(model) ?? 0) > performance.now()) return;
      const clips = prepare(model);
      if (!Array.isArray(clips)) return;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1100;
      filter.Q.value = .42;
      const panner = context.createStereoPanner?.();
      if (panner) filter.connect(panner).connect(output);
      else filter.connect(output);
      const layers = clips.map((clip, index) => {
        const source = context.createBufferSource();
        const level = context.createGain();
        source.buffer = clip.buffer;
        source.loop = true;
        source.playbackRate.value = rpm / clip.rpm;
        level.gain.value = 0;
        source.connect(level).connect(filter);
        source.onended = () => {
          source.disconnect();
          level.disconnect();
          if (index === clips.length - 1) {
            filter.disconnect();
            panner?.disconnect();
          }
        };
        source.start(now);
        return { source, level, clip };
      });
      active = { model, layers, filter, panner, recorded: clips.some(clip => clip.captured) };
    }

    const progress = clamp((rpm - 900) / 5200, 0, 1);
    const tone = tones[model];
    const pull = Math.max(0, load);
    const overrun = Math.max(0, -load);
    const bright = clamp(pull * .89 + progress * .11 - overrun * .09, 0, .95);
    const recording = active.recorded ? 1 - clamp((rpm - 1080) / 1250 + pull * .70, 0, 1) : 0;
    const weights = engineBandWeights(rpm);
    const level = gain * tone.level * (1 - .37 * shift) * (.82 + .18 * overrun + .20 * pull);
    active.panner?.pan.setTargetAtTime(pan, now, .10);
    active.filter.frequency.setTargetAtTime(tone.cutoff *
      (exterior ? 3700 : 930 + 2850 * pull + 1370 * progress - 285 * overrun), now, .075);
    for (const { source, level: layer, clip } of active.layers) {
      const toneMix = clip.captured ? (exterior ? .82 : .21 + .45 * pull) : bright;
      const weight = clip.captured ? recording : (1 - recording) * weights[clip.band];
      layer.gain.setTargetAtTime(level * weight * (clip.open ? toneMix : 1 - toneMix), now, .043);
      source.playbackRate.setTargetAtTime(rpm / clip.rpm, now, .037);
    }
  }

  return { prepare, mix, stop };
}
