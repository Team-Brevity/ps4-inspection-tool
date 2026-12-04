export type FrameUrls = {
  create: (blob: Blob) => string;
  revoke: (url: string) => void;
};

type FrameJob = {
  seconds: number;
  resolve: (url: string) => void;
  reject: (error: Error) => void;
};

const browserUrls: FrameUrls = {
  create: (blob) => URL.createObjectURL(blob),
  revoke: (url) => URL.revokeObjectURL(url),
};

export type FrameQueue = {
  request: (seconds: number) => Promise<string>;
  cached: (seconds: number) => string | null;
  dispose: () => void;
};

export function createFrameQueue(
  capture: (seconds: number) => Promise<Blob>,
  urls: FrameUrls = browserUrls,
): FrameQueue {
  const cache = new Map<number, string>();
  const inflight = new Map<number, Promise<string>>();
  const pending: FrameJob[] = [];
  let running = false;
  let disposed = false;

  function fail(job: FrameJob, error: unknown) {
    inflight.delete(job.seconds);
    job.reject(error instanceof Error ? error : new Error("Could not read this frame."));
  }

  function pump() {
    if (disposed || running || pending.length === 0) {
      return;
    }
    const job = pending.shift();
    if (!job) {
      return;
    }
    running = true;
    let result: Promise<Blob>;
    try {
      result = capture(job.seconds);
    } catch (error: unknown) {
      running = false;
      fail(job, error);
      pump();
      return;
    }
    void Promise.resolve(result).then(
      (blob) => {
        if (disposed) {
          running = false;
          job.reject(new Error("Closed."));
          return;
        }
        const url = urls.create(blob);
        cache.set(job.seconds, url);
        inflight.delete(job.seconds);
        running = false;
        pump();
        job.resolve(url);
      },
      (error: unknown) => {
        running = false;
        fail(job, error);
        pump();
      },
    );
  }

  return {
    request(seconds) {
      if (disposed) {
        return Promise.reject(new Error("Closed."));
      }
      const cached = cache.get(seconds);
      if (cached) {
        return Promise.resolve(cached);
      }
      const existing = inflight.get(seconds);
      if (existing) {
        return existing;
      }
      let resolveJob: (url: string) => void = () => {};
      let rejectJob: (error: Error) => void = () => {};
      const promise = new Promise<string>((resolve, reject) => {
        resolveJob = resolve;
        rejectJob = reject;
      });
      inflight.set(seconds, promise);
      pending.push({ seconds, resolve: resolveJob, reject: rejectJob });
      pump();
      return promise;
    },
    cached(seconds) {
      return cache.get(seconds) ?? null;
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const url of cache.values()) {
        urls.revoke(url);
      }
      cache.clear();
      inflight.clear();
      for (const job of pending) {
        job.reject(new Error("Closed."));
      }
      pending.length = 0;
    },
  };
}
