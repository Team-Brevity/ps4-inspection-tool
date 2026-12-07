import type { FramePlace } from "./frame-score";

export type FrameUrls = {
  create: (blob: Blob) => string;
  revoke: (url: string) => void;
};

export type CachedNeighbor = {
  seconds: number;
  place: FramePlace;
  url: string;
};

export type AroundCapture = (
  seconds: number,
) => Promise<Array<{ seconds: number; place: FramePlace; image: Blob }>>;

type FrameJob = {
  kind: "frame";
  seconds: number;
  resolve: (url: string) => void;
  reject: (error: Error) => void;
};

type AroundJob = {
  kind: "around";
  seconds: number;
  resolve: (frames: CachedNeighbor[]) => void;
  reject: (error: Error) => void;
};

type PlaceJob = {
  kind: "place";
  seconds: number;
  resolve: (blob: Blob) => void;
  reject: (error: Error) => void;
};

type Job = FrameJob | AroundJob | PlaceJob;

const browserUrls: FrameUrls = {
  create: (blob) => URL.createObjectURL(blob),
  revoke: (url) => URL.revokeObjectURL(url),
};

const CLOSED = "Closed.";
const NO_FRAME = "Could not read this frame.";

export type FrameQueue = {
  request: (seconds: number) => Promise<string>;
  requestPlace: (seconds: number) => Promise<Blob>;
  cached: (seconds: number) => string | null;
  requestAround: (seconds: number) => Promise<CachedNeighbor[]>;
  cachedAround: (seconds: number) => CachedNeighbor[] | null;
  forget: (seconds: readonly number[]) => void;
  dispose: () => void;
};

export function createFrameQueue(
  capture: (seconds: number) => Promise<Blob>,
  urls: FrameUrls = browserUrls,
  around?: AroundCapture,
  place?: (seconds: number) => Promise<Blob>,
): FrameQueue {
  const cache = new Map<number, string>();
  const aroundCache = new Map<number, CachedNeighbor[]>();
  const epoch = new Map<number, number>();
  const inflight = new Map<number, Promise<string>>();
  const aroundInflight = new Map<number, Promise<CachedNeighbor[]>>();
  const pending: Job[] = [];
  let running = false;
  let disposed = false;

  function fail(job: Job, error: unknown) {
    if (job.kind === "frame") {
      inflight.delete(job.seconds);
    } else if (job.kind === "around") {
      aroundInflight.delete(job.seconds);
    }
    job.reject(error instanceof Error ? error : new Error(NO_FRAME));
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
    if (job.kind === "frame") {
      runFrame(job);
      return;
    }
    if (job.kind === "place") {
      runPlace(job);
      return;
    }
    runAround(job);
  }

  function stampOf(seconds: number) {
    return epoch.get(seconds) ?? 0;
  }

  function runFrame(job: FrameJob) {
    const stamp = stampOf(job.seconds);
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
          job.reject(new Error(CLOSED));
          return;
        }
        if (stampOf(job.seconds) !== stamp) {
          running = false;
          job.reject(new Error(NO_FRAME));
          pump();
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

  function runPlace(job: PlaceJob) {
    if (!place) {
      running = false;
      fail(job, new Error(NO_FRAME));
      pump();
      return;
    }
    let result: Promise<Blob>;
    try {
      result = place(job.seconds);
    } catch (error: unknown) {
      running = false;
      fail(job, error);
      pump();
      return;
    }
    void Promise.resolve(result).then(
      (blob) => {
        running = false;
        if (disposed) {
          job.reject(new Error(CLOSED));
          return;
        }
        pump();
        job.resolve(blob);
      },
      (error: unknown) => {
        running = false;
        fail(job, error);
        pump();
      },
    );
  }

  function runAround(job: AroundJob) {
    if (!around) {
      running = false;
      fail(job, new Error(NO_FRAME));
      pump();
      return;
    }
    const stamp = stampOf(job.seconds);
    let result: ReturnType<AroundCapture>;
    try {
      result = around(job.seconds);
    } catch (error: unknown) {
      running = false;
      fail(job, error);
      pump();
      return;
    }
    void Promise.resolve(result).then(
      (raw) => {
        if (disposed) {
          running = false;
          job.reject(new Error(CLOSED));
          return;
        }
        if (stampOf(job.seconds) !== stamp) {
          running = false;
          job.reject(new Error(NO_FRAME));
          pump();
          return;
        }
        const frames = raw
          .map((frame) => ({
            seconds: frame.seconds,
            place: frame.place,
            url: urls.create(frame.image),
          }))
          .sort((left, right) => left.seconds - right.seconds);
        aroundCache.set(job.seconds, frames);
        aroundInflight.delete(job.seconds);
        running = false;
        pump();
        job.resolve(frames);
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
        return Promise.reject(new Error(CLOSED));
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
      pending.push({ kind: "frame", seconds, resolve: resolveJob, reject: rejectJob });
      pump();
      return promise;
    },
    cached(seconds) {
      return cache.get(seconds) ?? null;
    },
    requestPlace(seconds) {
      if (disposed) {
        return Promise.reject(new Error(CLOSED));
      }
      let resolveJob: (blob: Blob) => void = () => {};
      let rejectJob: (error: Error) => void = () => {};
      const promise = new Promise<Blob>((resolve, reject) => {
        resolveJob = resolve;
        rejectJob = reject;
      });
      pending.push({ kind: "place", seconds, resolve: resolveJob, reject: rejectJob });
      pump();
      return promise;
    },
    requestAround(seconds) {
      if (disposed) {
        return Promise.reject(new Error(CLOSED));
      }
      const cached = aroundCache.get(seconds);
      if (cached) {
        return Promise.resolve(cached);
      }
      const existing = aroundInflight.get(seconds);
      if (existing) {
        return existing;
      }
      let resolveJob: (frames: CachedNeighbor[]) => void = () => {};
      let rejectJob: (error: Error) => void = () => {};
      const promise = new Promise<CachedNeighbor[]>((resolve, reject) => {
        resolveJob = resolve;
        rejectJob = reject;
      });
      aroundInflight.set(seconds, promise);
      pending.push({ kind: "around", seconds, resolve: resolveJob, reject: rejectJob });
      pump();
      return promise;
    },
    cachedAround(seconds) {
      return aroundCache.get(seconds) ?? null;
    },
    forget(seconds) {
      if (disposed) {
        return;
      }
      for (const second of seconds) {
        epoch.set(second, stampOf(second) + 1);
        const url = cache.get(second);
        if (url) {
          urls.revoke(url);
        }
        cache.delete(second);
        inflight.delete(second);
        const aroundFrames = aroundCache.get(second);
        if (aroundFrames) {
          for (const frame of aroundFrames) {
            urls.revoke(frame.url);
          }
        }
        aroundCache.delete(second);
        aroundInflight.delete(second);
      }
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const url of cache.values()) {
        urls.revoke(url);
      }
      for (const frames of aroundCache.values()) {
        for (const frame of frames) {
          urls.revoke(frame.url);
        }
      }
      cache.clear();
      aroundCache.clear();
      inflight.clear();
      aroundInflight.clear();
      for (const job of pending) {
        job.reject(new Error(CLOSED));
      }
      pending.length = 0;
    },
  };
}
