import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";

const SRC = "google_drive/6833d1b4-0503-4708-8ccb-dc3dbebcb9d0.feb36.png";
const OUT = "tmp/atlas";
await mkdir(OUT, { recursive: true });

const { data, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H, channels: C } = info;
const alphaAt = (x, y) => data[(y * W + x) * C + 3];

// rows/cols that contain ink
const colCount = new Array(W).fill(0);
const rowCount = new Array(H).fill(0);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    if (alphaAt(x, y) > 40) { colCount[x]++; rowCount[y]++; }
  }
}
const colInk = colCount.map((n) => n > 2);
const rowInk = rowCount.map((n) => n > 2);
const runs = (arr) => {
  const out = [];
  let s = -1;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] && s < 0) s = i;
    if (!arr[i] && s >= 0) { out.push([s, i - 1]); s = -1; }
  }
  if (s >= 0) out.push([s, arr.length - 1]);
  return out;
};
const cols = runs(colInk).filter(([a, b]) => b - a > 20);
const rows = runs(rowInk).filter(([a, b]) => b - a > 20);
console.log(`atlas ${W}x${H} → ${cols.length} columns × ${rows.length} rows`);

let n = 0;
const cells = [];
for (let r = 0; r < rows.length; r++) {
  for (let c = 0; c < cols.length; c++) {
    const [x0, x1] = cols[c];
    const [y0, y1] = rows[r];
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const buf = await sharp(SRC).extract({ left: x0, top: y0, width: w, height: h }).png().toBuffer();
    const trimmed = await sharp(buf).trim({ threshold: 2 }).png().toBuffer();
    const meta = await sharp(trimmed).metadata();
    if (meta.width < 8 || meta.height < 8) continue;
    n++;
    const name = `c${String(n).padStart(2, "0")}.png`;
    await writeFile(`${OUT}/${name}`, trimmed);
    cells.push({ name, w: meta.width, h: meta.height, r, c });
  }
}
console.log("cells:", n);

// contact sheet with index labels
const cellSize = 120, pad = 6, colsPerRow = 10;
const sheetW = colsPerRow * (cellSize + pad) + pad;
const sheetH = Math.ceil(cells.length / colsPerRow) * (cellSize + pad + 16) + pad;
const composites = [];
for (let i = 0; i < cells.length; i++) {
  const cx = pad + (i % colsPerRow) * (cellSize + pad);
  const cy = pad + Math.floor(i / colsPerRow) * (cellSize + pad + 16);
  const img = await sharp(`${OUT}/${cells[i].name}`)
    .resize(cellSize - 8, cellSize - 8, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .toBuffer();
  composites.push({ input: img, left: cx + 4, top: cy + 4 });
  const label = Buffer.from(
    `<svg width="60" height="16"><text x="2" y="12" font-family="sans-serif" font-size="12" fill="#fff">${cells[i].name.replace(".png", "")}</text></svg>`,
  );
  composites.push({ input: label, left: cx + 4, top: cy + cellSize - 4 });
}
await sharp({ create: { width: sheetW, height: sheetH, channels: 4, background: { r: 20, g: 20, b: 26, alpha: 1 } } })
  .composite(composites)
  .png()
  .toFile("tmp/atlas-sheet.png");
console.log("sheet tmp/atlas-sheet.png", sheetW, sheetH);
