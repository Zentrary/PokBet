import sharp from "sharp";
const { data, info } = await sharp("google_drive/6833d1b4-0503-4708-8ccb-dc3dbebcb9d0.feb36.png")
  .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H, channels: C } = info;
const px = (x, y) => { const i = (y * W + x) * C; return [data[i], data[i + 1], data[i + 2], data[i + 3]]; };
const diff = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

// vertical edges: fraction of rows where the pixel differs strongly from its left neighbour
const vEdge = new Array(W).fill(0);
const hEdge = new Array(H).fill(0);
for (let y = 1; y < H; y += 2) {
  for (let x = 1; x < W; x += 2) {
    const a = px(x, y), b = px(x - 1, y);
    if (a[3] > 100 && b[3] > 100 && diff(a, b) > 45) vEdge[x]++;
  }
}
for (let y = 1; y < H; y += 2) {
  for (let x = 1; x < W; x += 2) {
    const a = px(x, y), b = px(x, y - 1);
    if (a[3] > 100 && b[3] > 100 && diff(a, b) > 45) hEdge[y]++;
  }
}
const peak = (arr, frac = 0.35) => {
  const max = Math.max(...arr);
  const out = [];
  for (let i = 1; i < arr.length - 1; i++) if (arr[i] > max * frac && arr[i] >= arr[i - 1] && arr[i] >= arr[i + 1]) out.push(i);
  // collapse neighbours within 6px
  return out.filter((v, i) => i === 0 || v - out[i - 1] > 6);
};
const vs = peak(vEdge), hs = peak(hEdge);
console.log("vertical grid lines:", vs.length, vs.slice(0, 40).join(","));
console.log("horizontal grid lines:", hs.length, hs.slice(0, 40).join(","));
const vgaps = vs.slice(1).map((v, i) => v - vs[i]);
console.log("col widths:", [...new Set(vgaps)].sort((a, b) => a - b).slice(0, 12).join(","));
