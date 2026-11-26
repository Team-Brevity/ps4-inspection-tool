const VENDOR_PATH = "/vendor/web-noise-suppressor";

export const RNNOISE_WORKLET_URL = `${VENDOR_PATH}/rnnoiseWorklet.js`;

let wasmPromise: Promise<ArrayBuffer> | null = null;

export function loadRnnoiseWasm(): Promise<ArrayBuffer> {
  if (!wasmPromise) {
    wasmPromise = import("@sapphi-red/web-noise-suppressor")
      .then(({ loadRnnoise }) =>
        loadRnnoise({
          url: `${VENDOR_PATH}/rnnoise.wasm`,
          simdUrl: `${VENDOR_PATH}/rnnoise_simd.wasm`,
        }),
      )
      .catch((error: unknown) => {
        wasmPromise = null;
        throw error;
      });
  }

  return wasmPromise;
}
