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

// Long-press shortcut icons from the manifest. Transparent so the launcher can
// place them on its own surface.
const SHORTCUTS = {
  "shortcut-sale.png": `<path d="M48 26v44M26 48h44"/>`,
  "shortcut-inventory.png": `<path d="M24 34 48 20l24 14v28L48 76 24 62V34Z"/><path d="M24 34l24 14 24-14M48 48v28"/>`,
  "shortcut-suppliers.png": `<circle cx="48" cy="36" r="11"/><path d="M26 74c0-11 9.8-18 22-18s22 7 22 18"/>`,
};

for (const [file, glyph] of Object.entries(SHORTCUTS)) {
  const shortcut = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><g fill="none" stroke="#37d6a0" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">${glyph}</g></svg>`;
  await sharp(Buffer.from(shortcut), { density: 384 })
    .resize(96, 96)
    .png({ compressionLevel: 9 })
    .toFile(`${OUT}/${file}`);
}

console.log(
  "Wrote icon-192, icon-512, icon-maskable-512, apple-touch-icon and shortcut icons to public/.",
);
