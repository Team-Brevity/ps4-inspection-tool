import {
  ALL_FORMATS,
  AudioSample,
  AudioSampleSource,
  BufferSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  VideoSampleSink,
  type VideoSample,
} from "mediabunny";
import {
  ANALYSIS_LONG_EDGE,
  SAMPLE_INTERVAL_SECONDS,
  blurMeter,
  varianceIsBlurry,
} from "./blur-meter";
import type {
  FinishVideoFailure,
  FinishVideoProgress,
  FinishVideoRequest,
  FinishVideoSuccess,
} from "./finish-video-message";

type WorkerScope = {
  onmessage: ((event: MessageEvent<FinishVideoRequest>) => void) | null;
  postMessage(message: FinishVideoSuccess, transfer: Transferable[]): void;
  postMessage(message: FinishVideoFailure | FinishVideoProgress): void;
};

const NO_PICTURE = "This video has no picture.";
const NO_FRAMES = "Could not read frames from this video.";
const scope = globalThis as unknown as WorkerScope;

scope.onmessage = (event: MessageEvent<FinishVideoRequest>) => {
  void run(event.data)
    .then((result) => {
      scope.postMessage(result, [result.video]);
    })
    .catch((caught: unknown) => {
      const error =
        caught instanceof Error
          ? caught.message
          : "Could not finish this video.";
      const response: FinishVideoFailure = { ok: false, error };
      scope.postMessage(response);
    });
};

async function run(request: FinishVideoRequest): Promise<FinishVideoSuccess> {
  const channels = request.channels.map((buffer) => new Float32Array(buffer));
  const frameCount = channels[0]?.length ?? 0;

  if (channels.length === 0 || frameCount === 0) {
    throw new Error("Processed audio was empty.");
  }

  let blurRatio = 0;
  let muxRatio = 0;
  const report = (part: "blur" | "mux", ratio: number) => {
    if (part === "blur") {
      blurRatio = ratio;
    } else {
      muxRatio = ratio;
    }
    const message: FinishVideoProgress = {
      ok: "progress",
      ratio: Math.min(blurRatio, muxRatio),
    };
    scope.postMessage(message);
  };

  const [blur, muxed] = await Promise.all([
    measureBlur(request.video, (ratio) => report("blur", ratio)),
    muxCleanedAudio(request.video, channels, request.sampleRate, (ratio) =>
      report("mux", ratio),
    ),
  ]);

  return {
    ok: true,
    isBlurry: blur.isBlurry,
    variance: blur.variance,
    video: muxed.video,
    mimeType: muxed.mimeType,
  };
}

async function measureBlur(
  video: ArrayBuffer,
  onProgress: (ratio: number) => void,
): Promise<{ isBlurry: boolean; variance: number }> {
  const input = new Input({
    source: new BufferSource(video),
    formats: ALL_FORMATS,
  });

  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      throw new Error(NO_PICTURE);
    }

    const duration = await track.computeDuration();
    const sink = new VideoSampleSink(track);
    const variances: number[] = [];
    const stamps = frameStamps(duration);
    let seen = 0;

    for await (const sample of sink.samplesAtTimestamps(stamps)) {
      try {
        if (!sample) {
          continue;
        }
        const bitmap = frameBitmap(sample);
        try {
          const { variance } = await blurMeter(bitmap);
          variances.push(variance);
        } finally {
          bitmap.close();
        }
      } finally {
        sample?.close();
        seen += 1;
        onProgress(stamps.length === 0 ? 1 : seen / stamps.length);
      }
    }

    if (variances.length === 0) {
      throw new Error(NO_FRAMES);
    }

    onProgress(1);

    const variance = median(variances);
    return { isBlurry: varianceIsBlurry(variance), variance };
  } finally {
    input.dispose();
  }
}

function frameStamps(duration: number): number[] {
  if (!Number.isFinite(duration) || duration <= 0) {
    return [0];
  }

  const end = Math.max(duration - 1 / 30, 0);
  const count = Math.max(1, Math.ceil(duration / SAMPLE_INTERVAL_SECONDS));
  return Array.from({ length: count }, (_, index) => {
    const at = (index + 0.5) * SAMPLE_INTERVAL_SECONDS;
    return Math.min(at, end);
  });
}

function frameBitmap(sample: VideoSample): ImageBitmap {
  const srcWidth = sample.displayWidth;
  const srcHeight = sample.displayHeight;
  if (srcWidth < 2 || srcHeight < 2) {
    throw new Error(NO_FRAMES);
  }

  const longEdge = Math.max(srcWidth, srcHeight);
  const scale = longEdge > ANALYSIS_LONG_EDGE ? ANALYSIS_LONG_EDGE / longEdge : 1;
  const width = Math.max(2, Math.round(srcWidth * scale));
  const height = Math.max(2, Math.round(srcHeight * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error(NO_FRAMES);
  }

  sample.draw(context, 0, 0, width, height);
  return canvas.transferToImageBitmap();
}

function median(values: number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

async function muxCleanedAudio(
  video: ArrayBuffer,
  channels: Float32Array[],
  sampleRate: number,
  onProgress: (ratio: number) => void,
): Promise<{ video: ArrayBuffer; mimeType: string }> {
  const input = new Input({
    source: new BufferSource(video),
    formats: ALL_FORMATS,
  });
  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target,
  });

  try {
    const conversion = await Conversion.init({
      input,
      output,
      audio: { discard: true },
      composable: true,
      showWarnings: false,
    });

    if (!conversion.utilizedTracks.some((track) => track.isVideoTrack())) {
      throw new Error(NO_PICTURE);
    }

    const frameCount = channels.reduce(
      (shortest, channel) => Math.min(shortest, channel.length),
      channels[0]?.length ?? 0,
    );
    if (frameCount === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
      throw new Error("Processed audio was empty.");
    }

    const audioSource = new AudioSampleSource({
      codec: "aac",
      bitrate: 128_000,
    });
    output.addAudioTrack(audioSource);
    await output.start();

    const chunkFrames = Math.max(1, Math.floor(sampleRate));
    let timestamp = 0;

    for (let offset = 0; offset < frameCount; offset += chunkFrames) {
      const count = Math.min(chunkFrames, frameCount - offset);
      const data = new Float32Array(count * channels.length);

      for (let channel = 0; channel < channels.length; channel += 1) {
        const source = channels[channel];
        if (!source) {
          continue;
        }
        data.set(source.subarray(offset, offset + count), channel * count);
      }

      const sample = new AudioSample({
        data,
        format: "f32-planar",
        numberOfChannels: channels.length,
        sampleRate,
        timestamp,
      });
      timestamp += count / sampleRate;
      await audioSource.add(sample);
      sample.close();
      await conversion.execute({ until: timestamp });
      onProgress(((offset + count) / frameCount) * 0.92);
    }

    audioSource.close();
    await conversion.execute();
    await output.finalize();

    if (!target.buffer) {
      throw new Error("Could not write the processed video.");
    }

    onProgress(1);

    return { video: target.buffer, mimeType: output.format.mimeType };
  } catch (error) {
    if (output.state === "started") {
      try {
        await output.cancel();
      } catch {
        // The original failure is the one to report.
      }
    }
    throw error;
  } finally {
    input.dispose();
  }
}
