import { engineBands, engineWave } from './vehicle-engine-wave.js';

self.onmessage = ({ data: model }) => {
  const sampleRate = 16000;
  const clips = engineBands.flatMap((rpm, band) => [false, true].map(open => ({
    rpm, band, open, wave: engineWave(model, open, sampleRate, rpm),
  })));
  self.postMessage({ sampleRate, clips }, clips.map(({ wave }) => wave.buffer));
};
