// Generate web-sized WebP variants for the built-in theme artwork. Originals are kept untouched;
// outputs go to static/images/opt/ and are referenced by src/lib/theme/packs.ts.
// Usage: node scripts/optimize-theme-images.mjs
import { mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = path.join(root, 'static/images');
const out = path.join(src, 'opt');
const scenes = [
  'makeine-img_visual03.jpg',
  'makeine-img_visual04.jpg',
  'makeine-img_visual05.jpg',
  'makeine-img_visual07.jpg',
  'makeine-img_visual08.jpg',
  'makeine-img_visual09.jpg',
  'makeine-kv_visual06.jpg',
  'chihiro-night.webp',
  'chihiro-journey.webp',
  'chihiro-farewell.webp'
];
// Scene art is shown as hero (≤1600 css px wide, cover-cropped), cards and theme thumbnails.
const widths = [1600, 800, 360];

await mkdir(out, { recursive: true });
for (const file of scenes) {
  const base = file.replace(/\.[a-z]+$/, '');
  const meta = await sharp(path.join(src, file)).metadata();
  for (const width of widths) {
    const target = path.join(out, `${base}-${width}.webp`);
    await sharp(path.join(src, file))
      .resize({ width: Math.min(width, meta.width ?? width), withoutEnlargement: true })
      .webp({ quality: width <= 360 ? 70 : 78, effort: 6 })
      .toFile(target);
    console.log(`${path.relative(root, target)} ${Math.round((await stat(target)).size / 1024)} KB`);
  }
}
for (const size of [96, 192]) {
  const target = path.join(out, `makeine-anna-${size}.webp`);
  await sharp(path.join(src, 'makeine-anna.png')).resize(size, size).webp({ quality: 82 }).toFile(target);
  console.log(`${path.relative(root, target)} ${Math.round((await stat(target)).size / 1024)} KB`);
}
