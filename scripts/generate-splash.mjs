// Generates iOS apple-touch-startup-image PNGs. Run with `npm run splash`.
//
// iOS picks the entry whose `media` query matches the device's CSS size and
// pixel ratio, so each physical size needs a matching media query in
// src/app/layout.tsx (appleWebApp.startupImage).
import sharp from "sharp";
import { readFile } from "node:fs/promises";

const BG = "#070a0e";
const ACCENT = "#37d6a0";
const OUT = "public/splash";

const svg = await readFile("public/icon.svg");

// Physical pixel sizes (width x height, portrait) and their matching CSS media.
// Keep this list in sync with the startupImage array in layout.tsx.
const DEVICES = [
  {
    w: 750,
    h: 1334,
    media: "(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2)",
  },
  {
    w: 1125,
    h: 2436,
    media: "(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3)",
  },
  {
    w: 1170,
    h: 2532,
    media: "(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)",
  },
  {
    w: 1284,
    h: 2778,
    media: "(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3)",
  },
  {
    w: 1179,
    h: 2556,
    media: "(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3)",
  },
  {
    w: 1290,
    h: 2796,
    media: "(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3)",
  },
  {
    w: 1536,
    h: 2048,
    media: "(device-width: 768px) and (device-height: 1024px) and (-webkit-device-pixel-ratio: 2)",
  },
  {
    w: 2048,
    h: 2732,
    media: "(device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2)",
  },
];

const { mkdir } = await import("node:fs/promises");
await mkdir(OUT, { recursive: true });

for (const d of DEVICES) {
  const iconSize = Math.round(Math.min(d.w, d.h) * 0.22);
  const icon = await sharp(svg, { density: 512 }).resize(iconSize, iconSize).png().toBuffer();

  const label = `<svg xmlns="http://www.w3.org/2000/svg" width="${d.w}" height="${d.h}">
    <rect width="100%" height="100%" fill="${BG}"/>
  </svg>`;
  const base = sharp(Buffer.from(label));

  const iconLeft = Math.round((d.w - iconSize) / 2);
  const iconTop = Math.round(d.h * 0.42 - iconSize / 2);

  // Text label below the icon.
  const fontSize = Math.round(Math.min(d.w, d.h) * 0.045);
  const textSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${d.w}" height="${d.h}">
    <text x="50%" y="${Math.round(d.h * 0.42 + iconSize / 2 + fontSize * 1.6)}"
      font-family="ui-sans-serif, system-ui, -apple-system, sans-serif"
      font-size="${fontSize}" font-weight="600" fill="#e9eff5"
      text-anchor="middle" letter-spacing="-0.5">StockLedger</text>
  </svg>`;

  await base
    .composite([
      { input: icon, top: iconTop, left: iconLeft },
      { input: Buffer.from(textSvg), top: 0, left: 0 },
    ])
    .png({ compressionLevel: 9 })
    .toFile(`${OUT}/splash-${d.w}x${d.h}.png`);

  console.log(`wrote ${OUT}/splash-${d.w}x${d.h}.png`);
}

// Print the media map so it can be pasted into layout.tsx.
console.log("\n--- media map ---");
for (const d of DEVICES) {
  console.log(`${d.w}x${d.h}: ${d.media}`);
}
