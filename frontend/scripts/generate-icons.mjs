// Generates the PWA icons and favicons in public/icons from the original Xtreme Center logo
// (docs/marca/logo-original.png: 1080x1080, logo on a yellow background).
//   cd frontend && npm run icons
// The logo only fills the middle of the original, so each icon is a square crop around the logo
// (found with sharp's trim) plus a yellow margin. Rerun it when the source changes and commit the PNGs.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const source = fileURLToPath(new URL('../../docs/marca/logo-original.png', import.meta.url));
const outDir = fileURLToPath(new URL('../public/icons/', import.meta.url));

// `scale` = square side / longest side of the logo. Maskable icons are cropped to a circle by the OS, so
// the logo must stay inside the central 80% (safe zone). Favicons are tiny: as little margin as possible.
const ICONS = [
  { file: 'icon-192.png', size: 192, scale: 1.15 },
  { file: 'icon-512.png', size: 512, scale: 1.15 },
  { file: 'icon-maskable-512.png', size: 512, scale: 1.35 },
  { file: 'apple-touch-icon.png', size: 180, scale: 1.15 },
  { file: 'favicon-32.png', size: 32, scale: 1.02 },
  { file: 'favicon-16.png', size: 16, scale: 1.02 },
];

/** Bounding box of the logo inside the original (everything that is not the flat yellow background). */
async function logoBox() {
  const { info } = await sharp(source).trim({ threshold: 30 }).toBuffer({ resolveWithObject: true });
  return { left: -info.trimOffsetLeft, top: -info.trimOffsetTop, width: info.width, height: info.height };
}

/** Background color, read from the top-left pixel so the margin matches the original exactly. */
async function backgroundColor() {
  const { data } = await sharp(source).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  return { r: data[0], g: data[1], b: data[2], alpha: 1 };
}

const box = await logoBox();
const background = await backgroundColor();
const { width: srcWidth, height: srcHeight } = await sharp(source).metadata();
const centerX = box.left + box.width / 2;
const centerY = box.top + box.height / 2;

mkdirSync(outDir, { recursive: true });
for (const { file, size, scale } of ICONS) {
  const side = Math.round(Math.max(box.width, box.height) * scale);
  const left = Math.round(centerX - side / 2);
  const top = Math.round(centerY - side / 2);
  // Crop what exists inside the original and pad the rest with the background color.
  const crop = {
    left: Math.max(0, left),
    top: Math.max(0, top),
    width: Math.min(srcWidth, left + side) - Math.max(0, left),
    height: Math.min(srcHeight, top + side) - Math.max(0, top),
  };
  const padded = await sharp(source)
    .extract(crop)
    .extend({
      left: crop.left - left,
      top: crop.top - top,
      right: left + side - (crop.left + crop.width),
      bottom: top + side - (crop.top + crop.height),
      background,
    })
    .flatten({ background })
    .png()
    .toBuffer();
  await sharp(padded).resize(size, size).png().toFile(`${outDir}${file}`);
  console.log(`icons/${file} (${size}x${size})`);
}
