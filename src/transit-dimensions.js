const tram = { width: 2.30, length: 32.366, height: 3.376, halfAxle: 9 };
const bus = { width: 2.58, length: 12, height: 3.25, halfAxle: 2.8 };

export const transitDimensions = type => type === 0 ? tram : bus;
