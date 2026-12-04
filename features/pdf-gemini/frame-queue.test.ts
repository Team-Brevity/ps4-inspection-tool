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
});
