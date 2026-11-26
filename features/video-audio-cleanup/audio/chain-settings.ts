/** RNNoise only accepts 48 kHz audio. */
export const RNNOISE_SAMPLE_RATE = 48_000;

/** Requested cutoff band is 80–100 Hz. 90 sits in the middle. */
export const HIGHPASS_HZ = 90;

export const HIGHPASS_Q = 0.707;

/** Gentle compression. Values are DynamicsCompressorNode parameters. */
export const COMPRESSOR = {
  threshold: -20,
  knee: 24,
  ratio: 2.5,
  attack: 0.02,
  release: 0.25,
} as const;
