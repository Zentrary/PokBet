/**
 * Throwaway layout probe: composites the Aztec cabinet from the real assets so the composition can
 * be eyeballed without a browser. Not imported by the app.
 *
 *   node scripts/aztec-mock.mjs   ->  tmp/aztec-mock.png
 */
import { mkdir } from "node:fs/promises";
import sharp from "sharp";

const A = (n) => `public/games/aztec/${n}.webp`;
const W = 828;
const H = 1470;

const boardCodes = [
  ["mask-red", "a", "lady", "j", "flower", "10"],
  ["k", "mask-violet", "q", "mask-brown", "grass", "j"],
  ["q", "flower", "a", "lady", "k", "grass"],
  ["j", "mask-purple", "k", "q", "mask-red", "a"],
  ["10", "grass", "j", "a", "mask-violet", "k"],
  ["flower", "q", "mask-brown", "10", "j", "q"],
];

const file = (code) =>
  A(
    {
      lady: "s-lady",
      "mask-red": "s-mask-red",
      "mask-violet": "s-mask-violet",
      "mask-purple": "s-mask-purple",
      "mask-brown": "s-mask-brown",
      flower: "s-flower",
      grass: "s-grass",
      a: "s-a",
      k: "s-k",
      q: "s-q",
      j: "s-j",
      10: "s-10",
    }[code],
  );

const pad = 26;
const gap = 4;
const cell = Math.floor((W - pad * 2 - gap * 5) / 6);
const cellH = Math.round(cell * 1.04);
const boardTop = 210;
const rows = 6;

const layers = [];

// background
layers.push({ input: await sharp(A("bg-portrait")).resize(W, H, { fit: "cover", position: "top" }).toBuffer(), top: 0, left: 0 });

// plaque
const plaqueTop = boardTop - 8;
const plaqueH = cellH * rows + gap * (rows - 1) + 16;
const plaque = `<svg width="${W}" height="${H}"><rect x="${pad - 8}" y="${plaqueTop}" rx="16" ry="16" width="${W - (pad - 8) * 2}" height="${plaqueH}" fill="#1b0e06" fill-opacity="0.9" stroke="#f4c96b" stroke-opacity="0.45"/></svg>`;
layers.push({ input: Buffer.from(plaque), top: 0, left: 0 });

const blocks = [];
const syms = [];
for (let r = 0; r < 6; r++) {
  for (let i = 0; i < rows; i++) {
    const left = pad + r * (cell + gap);
    const top = boardTop + i * (cellH + gap);
    blocks.push({ input: A("block-a"), left, top, width: cell, height: cellH });
  }
}

// merge blocks in one pass row by row to keep the composite cheap
const blockLayer = await sharp({
  create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
})
  .composite(blocks)
  .png()
  .toBuffer();
layers.push({ input: blockLayer, top: 0, left: 0 });

for (let r = 0; r < 6; r++) {
  for (let i = 0; i < rows; i++) {
    const left = pad + r * (cell + gap);
    const top = boardTop + i * (cellH + gap);
    const inner = Math.round(cell * 0.94);
    const art = await sharp(file(boardCodes[r][i]))
      .resize(inner, Math.round(cellH * 0.94), { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toBuffer();
    syms.push({ input: art, left: left + Math.round((cell - inner) / 2), top: top + Math.round((cellH * 0.03)) });
  }
}

layers.push({ input: await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(syms).png().toBuffer(), top: 0, left: 0 });

const logo = await sharp(A("logo-th")).resize({ width: 420 }).toBuffer();
layers.push({ input: logo, left: 22, top: 30 });

const hudTop = plaqueTop + plaqueH + 16;
const ui = `<svg width="${W}" height="${H}">
  <rect x="22" y="${hudTop}" rx="10" width="${W - 44}" height="46" fill="#2b1a12" fill-opacity="0.92" stroke="#f4c96b" stroke-opacity="0.3"/>
  <text x="60" y="${hudTop + 30}" font-family="sans-serif" font-size="22" fill="#ffe6ad">×1</text>
  <text x="${W / 2}" y="${hudTop + 30}" font-family="sans-serif" font-size="20" fill="#ffe6ad" text-anchor="middle">Treasures of Aztec</text>
  <rect x="22" y="${hudTop + 56}" rx="10" width="${(W - 44) / 3 - 1}" height="52" fill="#22140c" stroke="#f4c96b" stroke-opacity="0.3"/>
  <rect x="${22 + (W - 44) / 3 + 1}" y="${hudTop + 56}" rx="10" width="${(W - 44) / 3 - 2}" height="52" fill="#22140c" stroke="#f4c96b" stroke-opacity="0.3"/>
  <rect x="${22 + ((W - 44) / 3) * 2 + 2}" y="${hudTop + 56}" rx="10" width="${(W - 44) / 3 - 2}" height="52" fill="#22140c" stroke="#f4c96b" stroke-opacity="0.3"/>
  <text x="${W / 6}" y="${hudTop + 82}" font-family="sans-serif" font-size="16" fill="#ffe6ad" text-anchor="middle">BALANCE 12,400</text>
  <text x="${W / 2}" y="${hudTop + 82}" font-family="sans-serif" font-size="16" fill="#ffe6ad" text-anchor="middle">BET 100</text>
  <text x="${(W / 6) * 5}" y="${hudTop + 82}" font-family="sans-serif" font-size="16" fill="#ffe6ad" text-anchor="middle">BUY 8,000</text>
  <circle cx="${W / 2}" cy="${hudTop + 175}" r="58" fill="#f2c25f" stroke="#fff0c8"/>
  <circle cx="${W / 2}" cy="${hudTop + 175}" r="34" fill="#8a5a1c"/>
  <circle cx="120" cy="${hudTop + 175}" r="30" fill="#4e2f16" stroke="#f4c96b"/>
  <circle cx="${W - 120}" cy="${hudTop + 175}" r="30" fill="#4e2f16" stroke="#f4c96b"/>
</svg>`;
layers.push({ input: Buffer.from(ui), top: 0, left: 0 });

await mkdir("tmp", { recursive: true });
await sharp({ create: { width: W, height: H, channels: 3, background: "#0c0704" } })
  .composite(layers)
  .png()
  .toFile("tmp/aztec-mock.png");

console.log("tmp/aztec-mock.png", cell, cellH, plaqueH);
