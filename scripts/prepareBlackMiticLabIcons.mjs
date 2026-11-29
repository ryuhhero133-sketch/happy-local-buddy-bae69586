// Sharp is installed only in a temporary tools directory, not in the game.
// SHARP_MODULE=<.../sharp/lib/index.js> node scripts/prepareBlackMiticLabIcons.mjs [ball-ultra.png]
// Preserve the source files. Remove only near-white pixels connected to the
// image border; the white lower half of the Ultra Ball must stay opaque.
import { mkdir } from "node:fs/promises";
import { pathToFileURL, fileURLToPath } from "node:url";
if (!process.env.SHARP_MODULE) throw new Error("Set SHARP_MODULE to the temporary Sharp installation.");
const { default: sharp } = await import(pathToFileURL(process.env.SHARP_MODULE).href);
const output = new URL("../src/assets/black-mitic-lab/", import.meta.url);
await mkdir(output, { recursive: true });
const sources = [
  [process.argv[2] ?? fileURLToPath(new URL("../src/ambiente/Login e reload/ball-ultra.png", import.meta.url)), "ball-ultra.webp"],
  [fileURLToPath(new URL("../src/assets/black-mitic-egg.webp", import.meta.url)), "black-mitic-egg.webp"],
];
for (const [source, name] of sources) {
  const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0, tail = 0;
  const visit = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const pixel = y * width + x;
    if (visited[pixel]) return;
    visited[pixel] = 1;
    const offset = pixel * 4;
    const r = data[offset], g = data[offset + 1], b = data[offset + 2];
    if (data[offset + 3] > 0 && (Math.min(r, g, b) < 225 || Math.max(r, g, b) - Math.min(r, g, b) > 24)) return;
    data[offset + 3] = 0;
    queue[tail++] = pixel;
  };
  for (let x = 0; x < width; x++) { visit(x, 0); visit(x, height - 1); }
  for (let y = 0; y < height; y++) { visit(0, y); visit(width - 1, y); }
  while (head < tail) {
    const pixel = queue[head++], x = pixel % width, y = Math.floor(pixel / width);
    visit(x - 1, y); visit(x + 1, y); visit(x, y - 1); visit(x, y + 1);
  }
  const destination = fileURLToPath(new URL(name, output));
  await sharp(data, { raw: { width, height, channels: 4 } })
    .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 })
    .resize(240, 240, { fit: "contain", background: "#00000000", kernel: "nearest" })
    .extend({ top: 8, bottom: 8, left: 8, right: 8, background: "#00000000" })
    .webp({ quality: 94, alphaQuality: 100, effort: 6 })
    .toFile(destination);
  console.log(name, await sharp(destination).metadata());
}
