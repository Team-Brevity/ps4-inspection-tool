import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(
  root,
  "node_modules/@sapphi-red/web-noise-suppressor/dist",
);
const destDir = join(root, "public/vendor/web-noise-suppressor");

const files = [
  ["rnnoise/workletProcessor.js", "rnnoiseWorklet.js"],
  ["rnnoise.wasm", "rnnoise.wasm"],
  ["rnnoise_simd.wasm", "rnnoise_simd.wasm"],
  ["rnnoise/workletProcessor.js.map", "workletProcessor.js.map"],
];

await mkdir(destDir, { recursive: true });

for (const [from, to] of files) {
  await copyFile(join(distDir, from), join(destDir, to));
}
