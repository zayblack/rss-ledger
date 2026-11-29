// Rasterizes public/icon.svg into the PNG sizes the web manifest and home-screen
// install need. Run with `npm run icons` after changing the source SVG.
//
// Uses the `sharp` build that ships with Next.js (an optional dependency used
// for image optimization), so there is no extra install step.
import sharp from "sharp";
import { readFile } from "node:fs/promises";

const BG = "#070a0e";
const SOURCE = "public/icon.svg";
const OUT = "public";

const svg = await readFile(SOURCE);

// Flatten the artwork onto an opaque square. Launchers mask the corners
// themselves, and an opaque background keeps the icon legible on any wallpaper.
async function square(size, glyphScale = 1) {
  const glyphSize = Math.round(size * glyphScale);
  const glyph = await sharp(svg, { density: 512 })
    .resize(glyphSize, glyphSize)
    .png()
    .toBuffer();
  const offset = Math.round((size - glyphSize) / 2);

  return sharp({
    create: { width: size, height: size, channels: 4, background: BG },
  })
    .composite([{ input: glyph, top: offset, left: offset }])
    .png({ compressionLevel: 9 });
}

// 80% keeps the artwork inside the maskable safe zone (a circle of diameter
// 80% of the canvas), so aggressive launcher masks never clip the glyph.
await (await square(192)).toFile(`${OUT}/icon-192.png`);
await (await square(512)).toFile(`${OUT}/icon-512.png`);
await (await square(512, 0.8)).toFile(`${OUT}/icon-maskable-512.png`);
await (await square(180)).toFile(`${OUT}/apple-touch-icon.png`);

console.log("Wrote icon-192, icon-512, icon-maskable-512 and apple-touch-icon to public/.");
