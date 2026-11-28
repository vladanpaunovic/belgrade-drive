export const tones = {
  // Harmonics of the two firing pulses per crank revolution in a four-stroke inline four.
  yugo: { closed: [1, .40, .15, .085], open: [1, .59, .24, .13, .085], pulse: .15, rattle: .092, intake: .18, cutoff: .97, level: 1 },
  fica: { closed: [1, .30, .18, .09], open: [1, .38, .29, .18, .12], pulse: .43, rattle: .17, intake: .082, cutoff: .83, level: 1.09 },
  stojadin: { closed: [1, .34, .18, .085], open: [1, .70, .30, .19, .16], pulse: .22, rattle: .073, intake: .25, cutoff: 1.05, level: 1.02 },
  florida: { closed: [1, .22, .098, .052], open: [1, .48, .18, .11, .045], pulse: .11, rattle: .038, intake: .12, cutoff: .85, level: .90 },
};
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
