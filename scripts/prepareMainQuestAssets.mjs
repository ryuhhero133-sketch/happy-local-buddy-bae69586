// Optional offline art preparation. Originals are never changed.
// ART_SHARP_MODULE may point to a temporary sharp install (no app dependency).
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require(process.env.ART_SHARP_MODULE || "sharp");
const output = new URL("../src/assets/main-quest/", import.meta.url);
await mkdir(output, { recursive: true });
const banners = {
  sunset: "11.png",
  guardian: "22.png",
  forest: "33.png",
  ruby: "44.png",
  ancestral: "55.png",
  safari: "f6b3a9a6-0a7b-49a7-ac5c-222877845318.png",
};
for (const [theme, source] of Object.entries(banners)) {
  const input = fileURLToPath(new URL(`../src/ambiente/Login e reload/${source}`, import.meta.url));
  // Some supplied exports have near-invisible stray pixels around the artwork.
  // Trim only that empty margin; keep the visible drawing's native proportions.
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = info.width, top = info.height, right = 0, bottom = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    if (data[(y * info.width + x) * 4 + 3] < 24) continue;
    left = Math.min(left, x); top = Math.min(top, y);
    right = Math.max(right, x); bottom = Math.max(bottom, y);
  }
  left = Math.max(0, left - 6); top = Math.max(0, top - 6);
  right = Math.min(info.width - 1, right + 6); bottom = Math.min(info.height - 1, bottom + 6);
  const image = await sharp(input).extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .resize({ width: 1536, kernel: "nearest", withoutEnlargement: true })
    .webp({ lossless: true, effort: 6 }).toBuffer();
  await writeFile(new URL(`banner-${theme}.webp`, output), image);
  const metadata = await sharp(image).metadata();
  console.log(`banner-${theme}.webp: ${metadata.width}×${metadata.height}, ${image.length} bytes`);
}
