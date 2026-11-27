// A short sweep across the old receiver's noise floor and its mechanical detents.
export function createTunerSound() {
  let context;
  let noise;
  let current;

  function stop() {
    if (!current) return;
    const { source, gain } = current;
    current = undefined;
    gain.disconnect();
    source.stop();
  }

  function play(milliseconds, tape) {
    stop();
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) return;
    try { context ??= new AudioContextClass(); } catch { return; }
    if (context.state !== 'running') void context.resume().catch(() => {});

    if (!noise) {
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const source = context.createBufferSource();
    source.buffer = noise;
    const highpass = context.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = tape ? 220 : 430;
    const lowpass = context.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.Q.value = tape ? 1.35 : .85;
    const gain = context.createGain();
    const start = context.currentTime;
    const seconds = milliseconds / 1000;
    const envelope = tape
      ? [[0, 0], [.009, .39], [.035, .012], [.12, 0], [.15, .22], [.19, 0]]
      : [[0, 0], [.007, .31], [.027, .11], [.071, .22], [seconds * .37, .14],
        [seconds * .52, .045], [seconds * .61, .21], [seconds * .84, .11], [seconds, 0]];
    lowpass.frequency.setValueAtTime(tape ? 1450 : 3550, start);
    if (!tape) lowpass.frequency.linearRampToValueAtTime(5600, start + seconds * .72);
    gain.gain.setValueAtTime(0, start);
    for (const [time, level] of envelope.slice(1)) gain.gain.linearRampToValueAtTime(level, start + time);
    source.connect(highpass).connect(lowpass).connect(gain).connect(context.destination);
    current = { source, gain };
    source.addEventListener('ended', () => {
      source.disconnect();
      highpass.disconnect();
      lowpass.disconnect();
      gain.disconnect();
      if (current?.source === source) current = undefined;
    }, { once: true });
    source.start(start, Math.random() * .13, seconds);
  }

  return { play, stop };
}
