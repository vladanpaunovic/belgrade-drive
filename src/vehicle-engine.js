const tones = {
  // Harmonics of the two firing pulses per crank revolution in a four-stroke inline four.
  yugo: { closed: [1, .40, .15, .085], open: [1, .59, .24, .13, .085], pulse: .15, rattle: .092, intake: .18, cutoff: .97, level: 1 },
  fica: { closed: [1, .30, .18, .09], open: [1, .38, .29, .18, .12], pulse: .43, rattle: .17, intake: .082, cutoff: .83, level: 1.09 },
  stojadin: { closed: [1, .34, .18, .085], open: [1, .70, .30, .19, .16], pulse: .22, rattle: .073, intake: .25, cutoff: 1.05, level: 1.02 },
  florida: { closed: [1, .22, .098, .052], open: [1, .48, .18, .11, .045], pulse: .11, rattle: .038, intake: .12, cutoff: .85, level: .90 },
};
const recordings = ['idle', 'engine-bay'];
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const tau = 2 * Math.PI;
export const engineBands = [1200, 2700, 4500];

export function engineWave(model, loaded, sampleRate, rpm = engineBands[0]) {
  const { closed, open, pulse, rattle, intake } = tones[model];
  const harmonics = loaded ? open : closed;
  const effort = clamp((rpm - engineBands[0]) / 3300, 0, 1);
  const rotation = rpm / 30;
  const wave = new Float32Array(sampleRate * 2);
  const amplitudes = harmonics.map((value, index) => value * (1 + effort * index * (loaded ? .14 : .045)));
  let energy = 0;
  for (let i = 0; i < wave.length; i++) {
    const time = i / sampleRate;
    const phase = tau * rotation * time + pulse * .25 * Math.sin(tau * time * 1.5) + .032 * Math.sin(tau * time * 4);
    let value = 0;
    for (let h = 0; h < amplitudes.length; h++) value += amplitudes[h] * Math.sin(phase * (h + 1) + h * .83);
    const crank = Math.sin(phase / 2 + .35);
    const clatter = Math.sin(phase * 10.5) + .53 * Math.sin(phase * 14 + .4) + .29 * Math.sin(phase * 19.25);
    const breath = Math.sin(tau * time * (691 + 3 * rotation) + 1.3 * Math.sin(phase * 3)) +
      .72 * Math.sin(tau * time * (951 + 4 * rotation) + 2.8 * Math.sin(phase * 2.5));
    value = value * (1 + pulse * .24 * crank) + pulse * (1 - .32 * effort) * crank +
      rattle * (1 - .47 * effort) * clatter * (1 + .58 * Math.cos(phase)) +
      intake * (loaded ? .45 + effort * .65 : .18) * breath * (1 + .68 * Math.sin(phase));
    wave[i] = value;
    energy += value * value;
  }
  const gain = .125 / Math.sqrt(energy / wave.length);
  for (let i = 0; i < wave.length; i++) wave[i] *= gain;
  return wave;
}

export function engineBandWeights(rpm) {
  const index = Number(rpm >= engineBands[1]);
  const blend = clamp((rpm - engineBands[index]) / (engineBands[index + 1] - engineBands[index]), 0, 1);
  const weight = blend * blend * (3 - 2 * blend);
  return index ? [0, 1 - weight, weight] : [1 - weight, weight, 0];
}

export function createVehicleEngine(context, output) {
  const buffers = new Map();
  let active;

  function prepare(model) {
    if (!buffers.has(model)) {
      const sampleRate = 16000;
      const generated = engineBands.flatMap((rpm, band) => [false, true].map(open => {
        const wave = engineWave(model, open, sampleRate, rpm);
        const buffer = context.createBuffer(1, wave.length, sampleRate);
        buffer.copyToChannel(wave, 0);
        return { buffer, rpm, band, open };
      }));
      if (model === 'yugo') {
        const promise = Promise.allSettled(recordings.map(async (name, index) => {
          const response = await fetch(`${import.meta.env.BASE_URL}audio/yugo/${name}.wav`);
          if (!response.ok) throw Error('Engine recording unavailable');
          const buffer = await context.decodeAudioData(await response.arrayBuffer());
          return { buffer, rpm: 1560, captured: true, open: index === 1 };
        })).then(results => {
          const captured = results.filter(result => result.status === 'fulfilled').map(result => result.value);
          const clips = [...generated, ...captured];
          buffers.set(model, clips);
          return clips;
        });
        buffers.set(model, promise);
      } else buffers.set(model, generated);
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
      if (gain < .003) return;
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
