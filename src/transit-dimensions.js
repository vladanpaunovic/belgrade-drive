export const CAF_URBOS = 0;
export const TATRA_KT4 = 1;
export const kt4MaxBend = .22;

const caf = { width: 2.30, length: 32.366, height: 3.376, halfAxle: 9 };
const kt4 = { width: 2.20, length: 19.234, height: 3.40, halfAxle: 4.45, bodyLength: 18.11, bodyHeight: 3.11 };
const bus = { width: 2.58, length: 12, height: 3.25, halfAxle: 2.8 };

export const transitDimensions = (type, model) => type === 0 ? model === TATRA_KT4 ? kt4 : caf : bus;
