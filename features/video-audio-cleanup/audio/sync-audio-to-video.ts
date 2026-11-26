const DRIFT_SECONDS = 0.2;
const DRIFT_GRACE_SECONDS = 0.25;

export function attachProcessedAudio(
  video: HTMLVideoElement,
  buffer: AudioBuffer,
): () => void {
  const context = new AudioContext({ sampleRate: buffer.sampleRate });
  let source: AudioBufferSourceNode | null = null;
  let startedAt = 0;
  let offset = 0;
  let startToken = 0;

  const stopSource = () => {
    if (!source) {
      return;
    }
    source.onended = null;
    try {
      source.stop();
    } catch {
      // Already stopped.
    }
    source.disconnect();
    source = null;
  };

  const stop = () => {
    startToken += 1;
    stopSource();
  };

  const start = async () => {
    const token = ++startToken;
    if (context.state === "suspended") {
      await context.resume();
    }
    if (token !== startToken || video.paused) {
      return;
    }

    stopSource();

    const nextOffset = Math.min(Math.max(video.currentTime, 0), buffer.duration);
    if (nextOffset >= buffer.duration) {
      return;
    }

    const next = context.createBufferSource();
    next.buffer = buffer;
    next.playbackRate.value = video.playbackRate || 1;
    next.connect(context.destination);
    next.onended = () => {
      if (source === next) {
        source = null;
      }
    };
    next.start(0, nextOffset);
    source = next;
    startedAt = context.currentTime;
    offset = nextOffset;
  };

  const onPlay = () => {
    void start();
  };

  const onPause = () => {
    stop();
  };

  const onSeeked = () => {
    if (!video.paused) {
      void start();
    }
  };

  const onRateChange = () => {
    if (!video.paused) {
      void start();
    }
  };

  const onTimeUpdate = () => {
    if (!source || video.paused) {
      return;
    }
    const elapsed = context.currentTime - startedAt;
    if (elapsed < DRIFT_GRACE_SECONDS) {
      return;
    }
    const expected = offset + elapsed * (video.playbackRate || 1);
    if (Math.abs(expected - video.currentTime) > DRIFT_SECONDS) {
      void start();
    }
  };

  const keepMuted = () => {
    if (!video.muted) {
      video.muted = true;
    }
  };

  video.muted = true;
  video.addEventListener("play", onPlay);
  video.addEventListener("pause", onPause);
  video.addEventListener("seeked", onSeeked);
  video.addEventListener("ratechange", onRateChange);
  video.addEventListener("timeupdate", onTimeUpdate);
  video.addEventListener("volumechange", keepMuted);

  if (!video.paused) {
    void start();
  }

  return () => {
    video.removeEventListener("play", onPlay);
    video.removeEventListener("pause", onPause);
    video.removeEventListener("seeked", onSeeked);
    video.removeEventListener("ratechange", onRateChange);
    video.removeEventListener("timeupdate", onTimeUpdate);
    video.removeEventListener("volumechange", keepMuted);
    stop();
    void context.close();
  };
}
