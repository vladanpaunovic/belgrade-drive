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

export function playCarHorn(context, output, model, { level = .29, pan = 0, cutoff = 4500 } = {}) {
  const voices = carHorns[model];
  if (!voices) return;
  const start = context.currentTime + .006;
  const end = start + .25;
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(.0001, start);
  envelope.gain.exponentialRampToValueAtTime(level, start + .018);
  envelope.gain.setValueAtTime(level * .86, end - .043);
  envelope.gain.exponentialRampToValueAtTime(.0001, end);
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  envelope.connect(filter);
  const panner = context.createStereoPanner?.();
  if (panner) {
    panner.pan.value = pan;
    filter.connect(panner).connect(output);
  } else filter.connect(output);

  voices.forEach(({ hz, partials }, index) => {
    const oscillator = context.createOscillator();
    const imaginary = Float32Array.of(0, ...partials);
    const real = new Float32Array(imaginary.length);
    oscillator.setPeriodicWave(context.createPeriodicWave(real, imaginary, { disableNormalization: true }));
    oscillator.frequency.setValueAtTime(hz * .984, start);
    oscillator.frequency.exponentialRampToValueAtTime(hz, start + .024);
    oscillator.frequency.setTargetAtTime(hz * .978, end - .047, .018);
    const voice = context.createGain();
    voice.gain.value = .59 / Math.sqrt(partials.reduce((energy, harmonic) => energy + harmonic ** 2, 0) * voices.length);
    oscillator.connect(voice).connect(envelope);
    oscillator.onended = () => {
      oscillator.disconnect();
      voice.disconnect();
      if (index === voices.length - 1) {
        envelope.disconnect();
        filter.disconnect();
        panner?.disconnect();
      }
    };
    oscillator.start(start);
    oscillator.stop(end);
  });
}
