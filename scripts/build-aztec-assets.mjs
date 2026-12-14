/**
 * Builds the web assets for Treasures of Aztec from the operator-supplied art pack.
 *
 * Source: the "Treasures of Aztec" Google Drive folder (files downloaded into ./google_drive).
 * Output: public/games/aztec/*.webp — trimmed, sized and compressed for the cabinet.
 *
 *   node scripts/build-aztec-assets.mjs
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const SRC = "google_drive";
const OUT = "public/games/aztec";

const src = (name) => path.join(SRC, name);

/**
 * Symbol tiles.
 *
 * The pack ships every one-cell symbol on a 210×210 canvas, but each artwork is drawn at a different
 * size inside that canvas — a red mask fills 59 % of it, the J only 31 %. Two wrong answers were
 * tried and rejected: fitting the trimmed ink to the square (everything ends up the same weight, and
 * the royals read as big as the masks) and keeping the 210 canvas as-is (everything ends up small,
 * with the royals smaller than the masks). Neither matches the live table, where the tiles are full
 * and the heights sit between 75 % and 95 % of the cell.
 *
 * So: trim, then scale to a target ink height of the cell, and centre it. The per-symbol heights
 * below were read off a published 800×1421 gameplay capture and are good to about ±5 % — "10" and A
 * nearly fill the tile, J is the smallest of the five, the picture symbols sit at about four fifths.
 */
const TARGET_H = {
  "s-10": 0.94,
  "s-a": 0.88,
  "s-q": 0.84,
  "s-k": 0.84,
  "s-j": 0.72,
  "s-mask-red": 0.8,
  "s-mask-violet": 0.8,
  "s-mask-purple": 0.8,
  "s-mask-brown": 0.8,
  "s-flower": 0.78,
  "s-flower-win": 0.78,
  "s-grass": 0.8,
  "s-wild": 0.86,
  "s-wild-silver": 0.86,
  "s-wild-gold": 0.86,
  "s-scatter": 0.92,
};

async function symbol(from, to, size = 256, { h } = {}) {
  const name = to.replace(/\.webp$/, "");
  const target = h ?? TARGET_H[name] ?? 0.8;
  const box = Math.round(size * target);
  const trimmed = await sharp(src(from)).trim({ threshold: 1 }).toBuffer();
  const ink = await sharp(trimmed).metadata();
  const scale = Math.min(box / (ink.height ?? box), (size * 0.98) / (ink.width ?? box));
  const w = Math.max(1, Math.round((ink.width ?? box) * scale));
  const h2 = Math.max(1, Math.round((ink.height ?? box) * scale));
  const art = await sharp(trimmed).resize(w, h2, { fit: "fill" }).toBuffer();
  const buf = await sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: art, left: Math.round((size - w) / 2), top: Math.round((size - h2) / 2) }])
    .webp({ quality: 88, alphaQuality: 90, effort: 6 })
    .toBuffer();
  await writeFile(path.join(OUT, to), buf);
  return buf.length;
}

/** Block / frame art keeps its aspect ratio (the block heights are the grid unit multiples). */
async function art(from, to, width, quality = 88) {
  const buf = await sharp(src(from))
    .resize({ width, withoutEnlargement: false })
    .webp({ quality, alphaQuality: 90, effort: 6 })
    .toBuffer();
  await writeFile(path.join(OUT, to), buf);
  return buf.length;
}

async function photo(from, to, width, quality = 74) {
  const buf = await sharp(src(from)).resize({ width }).webp({ quality, effort: 6 }).toBuffer();
  await writeFile(path.join(OUT, to), buf);
  return buf.length;
}

/** The princess is only supplied as full-body key art — cut the bust out for the top symbol. */
async function lady(to, size = 512) {
  const meta = await sharp(src("treasures-of-aztec_lady1.png")).metadata();
  const W = meta.width;
  const H = meta.height;
  const buf = await sharp(src("treasures-of-aztec_lady1.png"))
    .extract({
      left: Math.round(W * 0.26),
      top: Math.round(H * 0.015),
      width: Math.round(W * 0.54),
      height: Math.round(H * 0.42),
    })
    .trim({ threshold: 1 })
    .resize(Math.round(size * 0.9), Math.round(size * 0.9), { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .extend({ top: Math.round(size * 0.05), bottom: Math.round(size * 0.05), left: Math.round(size * 0.05), right: Math.round(size * 0.05), background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 90, alphaQuality: 92, effort: 6 })
    .toBuffer();
  await writeFile(path.join(OUT, to), buf);
  return buf.length;
}

const jobs = [];
const log = (label, bytes) => jobs.push(`${label} ${(bytes / 1024).toFixed(1)}kB`);

await mkdir(OUT, { recursive: true });

// --- symbols -------------------------------------------------------------------------------
log("lady", await lady("s-lady.webp", 512));
log("mask-red", await symbol("treasures-of-aztec_h_red_mask_a.png", "s-mask-red.webp"));
log("mask-red-win", await symbol("treasures-of-aztec_h_red_mask_b.png", "s-mask-red-win.webp"));
log("mask-violet", await symbol("treasures-of-aztec_h_redviolet_mask_a.png", "s-mask-violet.webp"));
log("mask-violet-win", await symbol("treasures-of-aztec_h_redviolet_mask_b.png", "s-mask-violet-win.webp"));
log("mask-purple", await symbol("treasures-of-aztec_h_purple_mask_a.png", "s-mask-purple.webp"));
log("mask-brown", await symbol("treasures-of-aztec_h_brown_mask_a.png", "s-mask-brown.webp"));
log("mask-brown-win", await symbol("treasures-of-aztec_h_brown_mask_b.png", "s-mask-brown-win.webp"));
log("flower", await symbol("treasures-of-aztec_h_flower_a.png", "s-flower.webp"));
log("flower-win", await symbol("treasures-of-aztec_h_flower_b.png", "s-flower-win.webp"));
log("grass", await symbol("treasures-of-aztec_h_grass_a.png", "s-grass.webp"));
log("a", await symbol("treasures-of-aztec_l_a.png", "s-a.webp"));
log("k", await symbol("treasures-of-aztec_l_k.png", "s-k.webp"));
log("q", await symbol("treasures-of-aztec_l_q.png", "s-q.webp"));
log("j", await symbol("treasures-of-aztec_l_j.png", "s-j.webp"));
log("10", await symbol("treasures-of-aztec_l_10.png", "s-10.webp"));
log("wild", await symbol("treasures-of-aztec_s_wild_a_en.png", "s-wild.webp"));
log("wild-silver", await symbol("treasures-of-aztec_s_wild_b_en.png", "s-wild-silver.webp", 256, { keepCanvas: false }));
log("wild-gold", await symbol("treasures-of-aztec_s_wild_c_en.png", "s-wild-gold.webp", 256, { keepCanvas: false }));
log("wild-tall", await symbol("treasures-of-aztec_s_wild_d_en.png", "s-wild-tall.webp", 256, { keepCanvas: false }));
log("scatter", await symbol("treasures-of-aztec_s_scatter_a_en.png", "s-scatter.webp"));
log("scatter-win", await symbol("treasures-of-aztec_s_scatter_b_en.png", "s-scatter-win.webp", 256, { keepCanvas: false }));

// --- block backs (1–4 grid rows tall) and the wild frames -------------------------------------
log("block-a", await art("treasures-of-aztec_h_block_back_a.png", "block-a.webp", 200, 86));
log("block-b", await art("treasures-of-aztec_h_block_back_b.png", "block-b.webp", 200, 86));
log("block-c", await art("treasures-of-aztec_h_block_back_c.png", "block-c.webp", 200, 86));
log("block-d", await art("treasures-of-aztec_h_block_back_d.png", "block-d.webp", 200, 86));
log("frame-silver", await art("treasures-of-aztec_s_silver_frame.png", "frame-silver.webp", 220, 90));
log("frame-gold", await art("treasures-of-aztec_s_gold_frame.png", "frame-gold.webp", 220, 90));

// --- cabinet art ------------------------------------------------------------------------------
log("bg-portrait", await photo("treasures-of-aztec_background-portrait-1.jpg", "bg-portrait.webp", 828, 76));
log("bg-landscape", await photo("treasures-of-aztec_background-landscape-1.jpg", "bg-landscape.webp", 960, 78));
log("splash", await photo("treasure-of-aztec_splash-screen_en.jpg", "splash.webp", 720, 74));
log("banner", await photo("treasure-of-aztec_web_banner_500_500_en.jpg", "banner.webp", 420, 80));
log("logo-en", await art("treasures-of-aztec_logo_en.png", "logo-en.webp", 720, 90));
log("logo-th", await art("treasures-of-aztec_logo_th.png", "logo-th.webp", 720, 90));
log("icon", await art("treasures-of-aztec_icon_1024_rounded.png", "icon.webp", 512, 88));
// Lobby tile: the pack ships exactly the 500×500 web banner the lobby tiles use.
log("tile", await photo("treasure-of-aztec_web_banner_500_500_en.jpg", "tile.webp", 500, 82));

console.log(jobs.join("\n"));
