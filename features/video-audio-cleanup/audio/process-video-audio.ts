import {
  COMPRESSOR,
  HIGHPASS_HZ,
  HIGHPASS_Q,
  RNNOISE_SAMPLE_RATE,
} from "./chain-settings";
import { loadRnnoiseWasm, RNNOISE_WORKLET_URL } from "./load-rnnoise";

const NO_AUDIO_MESSAGE = "This video has no audio.";
const SILENT_OUTPUT_MESSAGE =
  "Processed audio was silent. The noise suppressor did not start.";

/**
 * RNNoise compiles WASM after the node is constructed and writes silence until that finishes.
 * The wait runs before rendering. The leading second covers compile that only advances once rendering starts.
 */
const READY_WAITS_MS = [750, 1500];
const LEADER_SECONDS = 1;

export class VideoAudioProcessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VideoAudioProcessError";
  }
}

export async function processVideoAudio(
  file: Blob,
  onProgress?: (ratio: number) => void,
): Promise<AudioBuffer> {
  onProgress?.(0.06);
  const [bytes, wasmBinary] = await Promise.all([
    file.arrayBuffer(),
    loadRnnoiseWasm(),
  ]);
  onProgress?.(0.16);
  const decoded = await decodeVideoAudio(bytes);
  onProgress?.(0.3);

  for (const waitMs of READY_WAITS_MS) {
    onProgress?.(0.36);
    const rendered = await renderCleanup(decoded, wasmBinary.slice(0), waitMs);
    if (!isSilentFailure(decoded, rendered)) {
      onProgress?.(0.48);
      return rendered;
    }
  }

  throw new VideoAudioProcessError(SILENT_OUTPUT_MESSAGE);
}

async function decodeVideoAudio(bytes: ArrayBuffer): Promise<AudioBuffer> {
  const context = new AudioContext({ sampleRate: RNNOISE_SAMPLE_RATE });

  try {
    const decoded = await context.decodeAudioData(bytes.slice(0));
    if (decoded.length === 0 || decoded.duration === 0) {
      throw new VideoAudioProcessError(NO_AUDIO_MESSAGE);
    }
    return decoded;
  } catch (error) {
    if (error instanceof VideoAudioProcessError) {
      throw error;
    }
    throw new VideoAudioProcessError(NO_AUDIO_MESSAGE);
  } finally {
    await context.close();
  }
}

async function renderCleanup(
  decoded: AudioBuffer,
  wasmBinary: ArrayBuffer,
  readyWaitMs: number,
): Promise<AudioBuffer> {
  const channels = Math.min(2, decoded.numberOfChannels);
  const leaderSamples = LEADER_SECONDS * RNNOISE_SAMPLE_RATE;
  const audioSamples = Math.ceil(decoded.duration * RNNOISE_SAMPLE_RATE);
  const offline = new OfflineAudioContext(
    channels,
    leaderSamples + audioSamples,
    RNNOISE_SAMPLE_RATE,
  );

  await offline.audioWorklet.addModule(RNNOISE_WORKLET_URL);

  const { RnnoiseWorkletNode } = await import(
    "@sapphi-red/web-noise-suppressor"
  );

  const source = offline.createBufferSource();
  source.buffer = decoded;

  const highpass = offline.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = HIGHPASS_HZ;
  highpass.Q.value = HIGHPASS_Q;

  const rnnoise = new RnnoiseWorkletNode(offline as unknown as AudioContext, {
    maxChannels: channels,
    wasmBinary,
  });

  const compressor = offline.createDynamicsCompressor();
  compressor.threshold.value = COMPRESSOR.threshold;
  compressor.knee.value = COMPRESSOR.knee;
  compressor.ratio.value = COMPRESSOR.ratio;
  compressor.attack.value = COMPRESSOR.attack;
  compressor.release.value = COMPRESSOR.release;

  source.connect(highpass);
  highpass.connect(rnnoise);
  rnnoise.connect(compressor);
  compressor.connect(offline.destination);

  try {
    await wait(readyWaitMs);
    source.start(LEADER_SECONDS);
    const rendered = await offline.startRendering();
    return sliceFrom(rendered, leaderSamples);
  } finally {
    rnnoise.destroy();
  }
}

function sliceFrom(buffer: AudioBuffer, startSample: number): AudioBuffer {
  const length = buffer.length - startSample;
  const holder = new OfflineAudioContext(
    buffer.numberOfChannels,
    length,
    buffer.sampleRate,
  );
  const sliced = holder.createBuffer(
    buffer.numberOfChannels,
    length,
    buffer.sampleRate,
  );

  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    const chunk = new Float32Array(length);
    chunk.set(data.subarray(startSample, startSample + length));
    sliced.copyToChannel(chunk, channel);
  }

  return sliced;
}

function isSilentFailure(source: AudioBuffer, rendered: AudioBuffer): boolean {
  return rms(source) > 1e-3 && rms(rendered) < 1e-4;
}

function rms(buffer: AudioBuffer): number {
  const stride = 64;
  let sum = 0;
  let count = 0;

  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < data.length; index += stride) {
      const sample = data[index] ?? 0;
      sum += sample * sample;
      count += 1;
    }
  }

  if (count === 0) {
    return 0;
  }

  return Math.sqrt(sum / count);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
