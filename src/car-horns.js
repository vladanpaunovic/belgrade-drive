// Fundamentals and relative harmonics measured from reference recordings of each car.
export const carHorns = {
  yugo: [{ hz: 334, partials: [1, .39, .15, .03, .14, .02, .05, .10, .06, .75, .85, .39, .12] }],
  fica: [{ hz: 398, partials: [.39, .05, .02, .01, .04, .32, .16, .27, 1, .13] }],
  stojadin: [
    { hz: 390, partials: [1, .055, .06, .09, .14, .40, .14, .15, .05, .065] },
    { hz: 490, partials: [.61, .047, .018, .14, .093, .38, .093, .06] },
  ],
  florida: [{ hz: 468, partials: [1, .45, .59, .46, .09, .09, .095, .027, .027] }],
};

export function startCarHorn(context, output, model, perspective) {
  if (!Object.hasOwn(carHorns, model)) return;
  const voices = carHorns[model];
  const start = context.currentTime;
  const floor = .0001;
  const attack = .018;
  const pitchAttack = .024;
  const envelope = context.createGain();
  const level = .29;
  envelope.gain.setValueAtTime(floor, start);
  envelope.gain.exponentialRampToValueAtTime(level, start + attack);
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = perspective?.cutoff ?? 4500;
  envelope.connect(filter);
  const distanceGain = perspective && context.createGain();
  if (distanceGain) {
    distanceGain.gain.value = (perspective.level ?? level) / level;
    filter.connect(distanceGain);
  }
  const source = distanceGain ?? filter;
  const panner = context.createStereoPanner?.();
  if (panner) {
    panner.pan.value = perspective?.pan ?? 0;
    source.connect(panner).connect(output);
  } else source.connect(output);

  let active = voices.length;
  const oscillators = voices.map(({ hz, partials }) => {
    const oscillator = context.createOscillator();
    const imaginary = Float32Array.of(0, ...partials);
    const real = new Float32Array(imaginary.length);
    oscillator.setPeriodicWave(context.createPeriodicWave(real, imaginary, { disableNormalization: true }));
    oscillator.frequency.setValueAtTime(hz * .984, start);
    oscillator.frequency.exponentialRampToValueAtTime(hz, start + pitchAttack);
    const voice = context.createGain();
    voice.gain.value = .59 / Math.sqrt(partials.reduce((energy, harmonic) => energy + harmonic ** 2, 0) * voices.length);
    oscillator.connect(voice).connect(envelope);
    oscillator.onended = () => {
      oscillator.disconnect();
      voice.disconnect();
      if (--active === 0) {
        envelope.disconnect();
        filter.disconnect();
        distanceGain?.disconnect();
        panner?.disconnect();
      }
    };
    oscillator.start(start);
    return oscillator;
  });

  function hold(param, from, to, duration, at) {
    const elapsed = at - start;
    if (elapsed >= duration) {
      param.setValueAtTime(to, at);
      return;
    }
    // A quick tap can release while the attack is still rising.
    param.cancelScheduledValues(at);
    const value = from * (to / from) ** (elapsed / duration);
    if (elapsed > 0) param.exponentialRampToValueAtTime(value, at);
    else param.setValueAtTime(value, at);
  }

  let released = false;
  function release(at = context.currentTime) {
    if (released) return;
    released = true;
    const end = at + .05;
    hold(envelope.gain, floor, level, attack, at);
    envelope.gain.exponentialRampToValueAtTime(floor, end);
    for (const [index, oscillator] of oscillators.entries()) {
      const { hz } = voices[index];
      hold(oscillator.frequency, hz * .984, hz, pitchAttack, at);
      oscillator.frequency.setTargetAtTime(hz * .978, at, .018);
      oscillator.stop(end);
    }
  }
  if (distanceGain) release.setPerspective = next => {
    if (released) return;
    const now = context.currentTime;
    distanceGain.gain.setTargetAtTime(next.level / level, now, .040);
    filter.frequency.setTargetAtTime(next.cutoff, now, .040);
    panner?.pan.setTargetAtTime(next.pan, now, .040);
  };
  return release;
}
