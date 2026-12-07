import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createFrameQueue } from "./frame-queue";

const urls = {
  create(blob: Blob) {
    return `blob:${blob.size}:${urls.issued++}`;
  },
  revoke() {},
  issued: 0,
};

function deferred() {
  let resolve: (blob: Blob) => void = () => {};
  const promise = new Promise<Blob>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("createFrameQueue", () => {
  it("runs captures one at a time", async () => {
    let active = 0;
    let peak = 0;
    const pending: Array<(blob: Blob) => void> = [];
    const queue = createFrameQueue(() => {
      active += 1;
      peak = Math.max(peak, active);
      return new Promise<Blob>((resolve) => {
        pending.push((blob) => {
          active -= 1;
          resolve(blob);
        });
      });
    }, urls);

    const first = queue.request(10);
    const second = queue.request(20);
    assert.equal(pending.length, 1);
    assert.equal(peak, 1);

    pending[0]?.(new Blob(["a"]));
    await first;
    assert.equal(pending.length, 2);
    assert.equal(peak, 1);

    pending[1]?.(new Blob(["b"]));
    await second;
    assert.equal(peak, 1);
    queue.dispose();
  });

  it("shares one capture for the same timestamp", async () => {
    let calls = 0;
    const held = deferred();
    const queue = createFrameQueue(() => {
      calls += 1;
      return held.promise;
    }, urls);

    const first = queue.request(47);
    const second = queue.request(47);
    assert.equal(calls, 1);

    held.resolve(new Blob(["frame"]));
    const [left, right] = await Promise.all([first, second]);
    assert.equal(left, right);
    assert.equal(calls, 1);
    queue.dispose();
  });

  it("returns the cached image without capturing again", async () => {
    let calls = 0;
    const queue = createFrameQueue(async () => {
      calls += 1;
      return new Blob(["frame"]);
    }, urls);

    const first = await queue.request(47);
    const second = await queue.request(47);
    assert.equal(calls, 1);
    assert.equal(first, second);
    queue.dispose();
  });

  it("searches around a timestamp once and returns the cached frames", async () => {
    let calls = 0;
    const revoked: string[] = [];
    const queue = createFrameQueue(async () => new Blob(["frame"]), {
      create: urls.create,
      revoke(url) {
        revoked.push(url);
      },
    }, async () => {
      calls += 1;
      return [
        { seconds: 33.4, place: "before-near", image: new Blob(["a"]) },
        { seconds: 34.6, place: "after-near", image: new Blob(["b"]) },
      ];
    });

    const first = await queue.requestAround(34);
    const second = await queue.requestAround(34);
    assert.equal(calls, 1);
    assert.equal(first, second);
    assert.deepEqual(
      first.map((frame) => frame.place),
      ["before-near", "after-near"],
    );
    assert.deepEqual(queue.cachedAround(34), first);
    assert.equal(queue.cachedAround(10), null);

    queue.dispose();
    assert.equal(revoked.length, 2);
    await assert.rejects(queue.requestAround(34), /Closed/);
  });

  it("does not search while a frame capture is in flight", async () => {
    let active = 0;
    let peak = 0;
    const pending: Array<() => void> = [];
    function track<T>(value: T): Promise<T> {
      active += 1;
      peak = Math.max(peak, active);
      return new Promise((resolve) => {
        pending.push(() => {
          active -= 1;
          resolve(value);
        });
      });
    }
    const queue = createFrameQueue(
      () => track(new Blob(["frame"])),
      urls,
      () => track([{ seconds: 33, place: "before-near", image: new Blob(["a"]) }]),
    );

    const frame = queue.request(34);
    const around = queue.requestAround(34);
    assert.equal(pending.length, 1);
    assert.equal(peak, 1);

    pending[0]?.();
    await frame;
    assert.equal(pending.length, 2);
    assert.equal(peak, 1);

    pending[1]?.();
    await around;
    assert.equal(peak, 1);
    queue.dispose();
  });

  it("drops cached frames so the next request captures again", async () => {
    let calls = 0;
    const revoked: string[] = [];
    const queue = createFrameQueue(
      async () => {
        calls += 1;
        return new Blob([String(calls)]);
      },
      {
        create: urls.create,
        revoke(url) {
          revoked.push(url);
        },
      },
      async () => [{ seconds: 46.5, place: "before-near", image: new Blob(["near"]) }],
    );

    const first = await queue.request(47);
    const around = await queue.requestAround(47);
    queue.forget([47]);

    assert.equal(queue.cached(47), null);
    assert.equal(queue.cachedAround(47), null);
    assert.deepEqual(revoked, [first, around[0]?.url]);

    const second = await queue.request(47);
    assert.equal(calls, 2);
    assert.notEqual(second, first);
    assert.equal(queue.cached(47), second);
    queue.dispose();
  });
});
