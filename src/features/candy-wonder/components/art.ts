/**
 * Candy Wonderland — procedural art.
 *
 * Every pixel is drawn with PixiJS Graphics: no image URLs, no spritesheets, no fonts beyond one
 * system font for the coin faces. Each symbol is authored on a normalised 100x100 canvas and then
 * scaled by the caller, so the same routine paints a 48px phone cell and a 110px desktop cell.
 */

import { Container, FillGradient, Graphics, Text, TextStyle } from "pixi.js";
import { SYMBOLS, type SymbolId } from "../lib/math-model";

const TAU = Math.PI * 2;

function star(g: Graphics, cx: number, cy: number, outer: number, inner: number, points = 5, rotation = -Math.PI / 2): void {
  g.moveTo(cx + Math.cos(rotation) * outer, cy + Math.sin(rotation) * outer);
  for (let i = 1; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = rotation + (i * Math.PI) / points;
    g.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
  }
  g.closePath();
}

/** Soft chocolate "sprinkle" bar. */
function sprinkle(g: Graphics, cx: number, cy: number, angle: number, color: number, length = 8): void {
  const x = Math.cos(angle) * length * 0.5;
  const y = Math.sin(angle) * length * 0.5;
  g.moveTo(cx - x, cy - y).lineTo(cx + x, cy + y).stroke({ width: 2.2, color, cap: "round" });
}

/** Paints one symbol inside the [0, size] box, centred. */
export function drawSymbolArt(g: Graphics, symbol: SymbolId, size: number): void {
  g.clear();
  const s = size / 100;
  const def = SYMBOLS[symbol];
  const base = def ? Number.parseInt(def.palette.base.slice(1), 16) : 0xff8fab;
  const light = def ? Number.parseInt(def.palette.light.slice(1), 16) : 0xffe1ee;
  const dark = def ? Number.parseInt(def.palette.dark.slice(1), 16) : 0xd6337c;
  const accent = def ? Number.parseInt(def.palette.accent.slice(1), 16) : 0xffffff;

  switch (symbol) {
    case "BEAR": {
      // Purple gummy bear: ears, head, muzzle, body with translucent highlights.
      g.circle(31 * s, 24 * s, 11 * s).fill({ color: base, alpha: 0.95 });
      g.circle(69 * s, 24 * s, 11 * s).fill({ color: base, alpha: 0.95 });
      g.circle(31 * s, 24 * s, 5.5 * s).fill({ color: dark, alpha: 0.6 });
      g.circle(69 * s, 24 * s, 5.5 * s).fill({ color: dark, alpha: 0.6 });
      g.roundRect(24 * s, 30 * s, 52 * s, 42 * s, 18 * s).fill({ color: base });
      g.ellipse(50 * s, 58 * s, 15 * s, 11 * s).fill({ color: light, alpha: 0.85 });
      g.circle(50 * s, 55 * s, 4.2 * s).fill({ color: dark });
      g.circle(38 * s, 44 * s, 3.4 * s).fill({ color: 0x1b1224 });
      g.circle(62 * s, 44 * s, 3.4 * s).fill({ color: 0x1b1224 });
      g.circle(39 * s, 43 * s, 1.2 * s).fill({ color: accent, alpha: 0.9 });
      g.circle(63 * s, 43 * s, 1.2 * s).fill({ color: accent, alpha: 0.9 });
      g.roundRect(30 * s, 68 * s, 40 * s, 22 * s, 11 * s).fill({ color: base, alpha: 0.96 });
      g.ellipse(40 * s, 87 * s, 8 * s, 5 * s).fill({ color: dark, alpha: 0.9 });
      g.ellipse(60 * s, 87 * s, 8 * s, 5 * s).fill({ color: dark, alpha: 0.9 });
      g.circle(34 * s, 35 * s, 6 * s).fill({ color: 0xffffff, alpha: 0.32 });
      g.circle(50 * s, 76 * s, 6 * s).fill({ color: 0xffffff, alpha: 0.18 });
      break;
    }
    case "TRUFFLE": {
      g.circle(50 * s, 54 * s, 32 * s).fill({ color: base });
      g.circle(50 * s, 54 * s, 32 * s).stroke({ width: 2 * s, color: dark, alpha: 0.8 });
      g.ellipse(50 * s, 38 * s, 28 * s, 12 * s).fill({ color: light, alpha: 0.35 });
      g.circle(42 * s, 44 * s, 7 * s).fill({ color: 0xffffff, alpha: 0.22 });
      const sprinkleColors = [0xffd166, 0xff8fab, 0x80ed99, 0x4cc9f0, 0xffffff];
      const spots: [number, number, number][] = [
        [35, 52, 0.5], [50, 40, 1.1], [64, 50, 0.2], [43, 66, 1.4], [59, 68, 0.8], [30, 62, 2.1], [70, 60, 1.7], [50, 78, 0.4],
      ];
      spots.forEach(([x, y, a], i) => sprinkle(g, x * s, y * s, a, sprinkleColors[i % sprinkleColors.length], 9 * s));
      for (let i = 0; i < 3; i += 1) {
        star(g, (38 + i * 12) * s, (30 + (i % 2) * 6) * s, 3.4 * s, 1.6 * s, 5);
        g.fill({ color: 0xffffff, alpha: 0.85 });
      }
      break;
    }
    case "LOLLIPOP": {
      g.roundRect(47 * s, 58 * s, 6 * s, 36 * s, 3 * s).fill({ color: 0xfff3f7 });
      g.roundRect(47 * s, 58 * s, 3 * s, 36 * s, 1.5 * s).fill({ color: 0xffd6e0 });
      g.circle(50 * s, 42 * s, 30 * s).fill({ color: light });
      g.circle(50 * s, 42 * s, 30 * s).stroke({ width: 2.4 * s, color: dark, alpha: 0.55 });
      // Spiral drawn as a thick tapering line: 3.2 turns from the rim to the centre.
      const turns = 3.2;
      const steps = 64;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const radius = 27 * s * (1 - t * 0.94);
        const angle = t * turns * TAU;
        const x = 50 * s + Math.cos(angle) * radius;
        const y = 42 * s + Math.sin(angle) * radius;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke({ width: 6 * s, color: base, cap: "round", join: "round" });
      g.circle(50 * s, 42 * s, 4 * s).fill({ color: dark });
      g.circle(38 * s, 30 * s, 6 * s).fill({ color: 0xffffff, alpha: 0.5 });
      g.circle(62 * s, 52 * s, 3.4 * s).fill({ color: 0xffffff, alpha: 0.3 });
      break;
    }
    case "JELLY": {
      g.roundRect(24 * s, 30 * s, 52 * s, 40 * s, 20 * s).fill({ color: base });
      g.roundRect(24 * s, 30 * s, 52 * s, 40 * s, 20 * s).stroke({ width: 2 * s, color: dark, alpha: 0.5 });
      g.ellipse(40 * s, 42 * s, 13 * s, 7 * s).fill({ color: 0xffffff, alpha: 0.55 });
      g.ellipse(60 * s, 58 * s, 9 * s, 4 * s).fill({ color: 0xffffff, alpha: 0.25 });
      g.ellipse(50 * s, 52 * s, 16 * s, 5 * s).fill({ color: light, alpha: 0.35 });
      break;
    }
    case "STRIPED": {
      // Candy cane: rounded stem plus a hook, stripes clipped by drawing short diagonal bars.
      g.roundRect(44 * s, 22 * s, 15 * s, 66 * s, 7 * s).fill({ color: light });
      g.moveTo(51 * s, 24 * s)
        .quadraticCurveTo(62 * s, 14 * s, 68 * s, 24 * s)
        .stroke({ width: 9 * s, color: light, cap: "round" });
      for (let i = 0; i < 5; i += 1) {
        const y = 30 * s + i * 12 * s;
        g.moveTo(44 * s, y).lineTo(59 * s, y - 6 * s).stroke({ width: 4 * s, color: base, cap: "round" });
      }
      g.moveTo(52 * s, 28 * s).quadraticCurveTo(59 * s, 20 * s, 66 * s, 27 * s).stroke({ width: 4 * s, color: base, cap: "round" });
      g.roundRect(44 * s, 22 * s, 15 * s, 66 * s, 7 * s).stroke({ width: 1.8 * s, color: dark, alpha: 0.4 });
      g.roundRect(46 * s, 28 * s, 4 * s, 52 * s, 2 * s).fill({ color: 0xffffff, alpha: 0.5 });
      break;
    }
    case "LAYER": {
      // Hexagon honeycomb candy with three sugar bands.
      const cx = 50 * s;
      const cy = 52 * s;
      const r = 32 * s;
      const hex = (radius: number) => {
        g.moveTo(cx, cy - radius);
        for (let i = 1; i < 6; i += 1) {
          const a = -Math.PI / 2 + (i * TAU) / 6;
          g.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
        }
        g.closePath();
      };
      hex(r);
      g.fill({ color: light });
      g.rect(20 * s, 44 * s, 60 * s, 8 * s).fill({ color: base });
      g.rect(24 * s, 58 * s, 52 * s, 6 * s).fill({ color: dark, alpha: 0.55 });
      g.rect(26 * s, 36 * s, 48 * s, 5 * s).fill({ color: base, alpha: 0.8 });
      hex(r);
      g.stroke({ width: 2.4 * s, color: dark, alpha: 0.5 });
      g.circle(40 * s, 32 * s, 4 * s).fill({ color: 0xffffff, alpha: 0.5 });
      break;
    }
    case "PINK": {
      g.roundRect(22 * s, 34 * s, 56 * s, 34 * s, 14 * s).fill({ color: light });
      g.roundRect(22 * s, 34 * s, 56 * s, 34 * s, 14 * s).stroke({ width: 2 * s, color: dark, alpha: 0.5 });
      for (let i = 0; i < 4; i += 1) {
        g.rect(30 * s + i * 12 * s, 34 * s, 6 * s, 34 * s).fill({ color: base });
      }
      g.roundRect(26 * s, 38 * s, 48 * s, 6 * s, 3 * s).fill({ color: 0xffffff, alpha: 0.55 });
      g.circle(28 * s, 50 * s, 3 * s).fill({ color: dark, alpha: 0.25 });
      break;
    }
    case "WILD": {
      // Rainbow lollipop: concentric rainbow rings + stick + sparkle crown.
      g.roundRect(47 * s, 56 * s, 6 * s, 38 * s, 3 * s).fill({ color: 0xfff8ff });
      const rings = [0xff5d8f, 0xffa94d, 0xffe066, 0x6ee7b7, 0x60a5fa, 0xc084fc];
      rings.forEach((color, i) => {
        g.circle(50 * s, 40 * s, (30 - i * 4.2) * s).fill({ color, alpha: 0.95 });
      });
      g.circle(50 * s, 40 * s, 30 * s).stroke({ width: 2.4 * s, color: 0xffffff, alpha: 0.75 });
      g.circle(50 * s, 40 * s, 6 * s).fill({ color: 0xffffff });
      g.circle(38 * s, 28 * s, 5 * s).fill({ color: 0xffffff, alpha: 0.7 });
      star(g, 76 * s, 20 * s, 7 * s, 3 * s, 5);
      g.fill({ color: 0xfff6c9 });
      star(g, 24 * s, 24 * s, 5 * s, 2 * s, 5);
      g.fill({ color: 0xffffff, alpha: 0.9 });
      break;
    }
    case "SCATTER": {
      // Big gold coin with a candy rim; the "FREE SPINS" text is a sibling Text object.
      g.circle(50 * s, 50 * s, 38 * s).fill({ color: 0xc98a10 });
      g.circle(50 * s, 48 * s, 36 * s).fill({ color: 0xf6c945 });
      g.circle(50 * s, 48 * s, 29 * s).stroke({ width: 3 * s, color: 0xb07a00, alpha: 0.8 });
      g.circle(50 * s, 48 * s, 36 * s).stroke({ width: 2 * s, color: 0xfff1b8, alpha: 0.9 });
      for (let i = 0; i < 12; i += 1) {
        const a = (i * TAU) / 12;
        g.circle(50 * s + Math.cos(a) * 33 * s, 48 * s + Math.sin(a) * 33 * s, 1.8 * s).fill({ color: 0xfff6cf });
      }
      g.circle(38 * s, 32 * s, 8 * s).fill({ color: 0xffffff, alpha: 0.35 });
      break;
    }
    case "COIN": {
      g.circle(50 * s, 50 * s, 33 * s).fill({ color: 0xc98a10 });
      g.circle(50 * s, 47 * s, 31 * s).fill({ color: 0xffdf7a });
      g.circle(50 * s, 47 * s, 24 * s).stroke({ width: 2.4 * s, color: 0xb07a00, alpha: 0.7 });
      g.circle(40 * s, 32 * s, 7 * s).fill({ color: 0xffffff, alpha: 0.4 });
      break;
    }
    case "MYSTERY":
    default: {
      g.roundRect(22 * s, 22 * s, 56 * s, 56 * s, 16 * s).fill({ color: base });
      g.roundRect(28 * s, 28 * s, 44 * s, 44 * s, 12 * s).stroke({ width: 2 * s, color: 0xffffff, alpha: 0.65 });
      for (let i = 0; i < 3; i += 1) {
        star(g, (32 + i * 18) * s, (34 + (i % 2) * 30) * s, 4 * s, 1.8 * s, 5);
        g.fill({ color: 0xffffff, alpha: 0.55 });
      }
      break;
    }
  }
}

export interface CellVisual {
  container: Container;
  plate: Graphics;
  art: Graphics;
  label: Text;
  aura: Graphics;
}

const LABEL_STYLE = new TextStyle({
  fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
  fontSize: 18,
  fontWeight: "800",
  fill: 0x4a2b00,
  align: "center",
});

/** Builds one pooled cell: plate, art, overlay label and win aura. */
export function createCellVisual(cellSize: number): CellVisual {
  const container = new Container();
  const aura = new Graphics();
  const plate = new Graphics();
  const art = new Graphics();
  const label = new Text({ text: "", style: LABEL_STYLE.clone() });
  label.anchor.set(0.5);
  label.visible = false;
  container.addChild(aura, plate, art, label);
  resizeCellVisual({ container, plate, art, label, aura }, cellSize);
  return { container, plate, art, label, aura };
}

export function resizeCellVisual(visual: CellVisual, cellSize: number): void {
  const { plate, art, label, aura } = visual;
  const s = cellSize / 100;
  plate.clear();
  plate.roundRect(3 * s, 3 * s, 94 * s, 94 * s, 16 * s).fill({ color: 0xffffff, alpha: 0.16 });
  plate.roundRect(4 * s, 4 * s, 92 * s, 92 * s, 15 * s).stroke({ width: 1.4 * s, color: 0xffffff, alpha: 0.45 });
  art.position.set(0, 0);
  aura.clear();
  aura.roundRect(2 * s, 2 * s, 96 * s, 96 * s, 18 * s).stroke({ width: 3 * s, color: 0xfff1b8, alpha: 0.9 });
  aura.visible = false;
  label.style.fontSize = Math.max(11, Math.round(19 * s));
}

/** Full symbol refresh. Only called when the symbol actually changes, never per frame. */
export function paintCell(visual: CellVisual, symbol: SymbolId, cellSize: number, coin = 0, split = 1): void {
  drawSymbolArt(visual.art, symbol, cellSize);
  const { label } = visual;
  if (symbol === "SCATTER") {
    label.text = "FREE\nSPINS";
    label.style.fontSize = Math.max(8, Math.round(cellSize * 0.145));
    label.style.lineHeight = Math.max(9, Math.round(cellSize * 0.16));
    label.style.wordWrap = true;
    label.style.wordWrapWidth = cellSize * 0.7;
    label.style.fill = 0x8a5a00;
    label.position.set(cellSize / 2, cellSize * 0.48);
    label.visible = true;
  } else if (symbol === "COIN" && coin > 0) {
    label.text = `${coin % 1 === 0 ? coin : coin.toFixed(1)}x`;
    label.style.fontSize = Math.max(10, Math.round(cellSize * 0.24));
    label.style.wordWrap = false;
    label.style.fill = 0x7a4a00;
    label.position.set(cellSize / 2, cellSize * 0.47);
    label.visible = true;
  } else if (symbol === "MYSTERY") {
    label.text = "?";
    label.style.fontSize = Math.max(16, Math.round(cellSize * 0.46));
    label.style.wordWrap = false;
    label.style.fill = 0xffffff;
    label.position.set(cellSize / 2, cellSize * 0.48);
    label.visible = true;
  } else {
    label.visible = false;
  }
  // xWays / xSplit marker in the corner of the plate.
  const existing = visual.container.getChildByName("split");
  if (split > 1) {
    const badge = (existing as Text | null) ?? new Text({ text: "", style: LABEL_STYLE.clone() });
    badge.name = "split";
    badge.anchor.set(0.5);
    badge.text = `x${split}`;
    badge.style.fontSize = Math.max(9, Math.round(cellSize * 0.17));
    badge.style.fill = 0xffffff;
    badge.position.set(cellSize * 0.8, cellSize * 0.18);
    if (!existing) visual.container.addChild(badge);
    badge.visible = true;
  } else if (existing) {
    existing.visible = false;
  }
}

/** Paints the candy-land backdrop once; the caller only ever resizes/scrolls it. */
export function createBackground(width: number, height: number): Container {
  const root = new Container();
  const w = Math.max(width, 1200);
  const h = Math.max(height, 900);
  root.position.set(width / 2 - w / 2, height / 2 - h / 2);

  const sky = new Graphics();
  try {
    sky.rect(0, 0, w, h).fill(
      new FillGradient({
        end: { x: 0, y: 1 },
        colorStops: [
          { offset: 0, color: 0xbde0fe },
          { offset: 0.45, color: 0xffd6e8 },
          { offset: 1, color: 0xffe8c9 },
        ],
      }),
    );
  } catch {
    sky.rect(0, 0, w, h).fill({ color: 0xffd6e8 });
  }
  root.addChild(sky);

  // Sun with a soft halo.
  const sun = new Graphics();
  for (let i = 3; i >= 1; i -= 1) sun.circle(w * 0.82, h * 0.16, 60 + i * 34).fill({ color: 0xfff3c4, alpha: 0.12 });
  sun.circle(w * 0.82, h * 0.16, 58).fill({ color: 0xfff1b8, alpha: 0.9 });
  root.addChild(sun);

  // Cotton-candy clouds.
  const clouds = new Graphics();
  const cloud = (cx: number, cy: number, scale: number) => {
    clouds.circle(cx, cy, 34 * scale).fill({ color: 0xffffff, alpha: 0.85 });
    clouds.circle(cx + 34 * scale, cy + 6 * scale, 26 * scale).fill({ color: 0xffffff, alpha: 0.85 });
    clouds.circle(cx - 32 * scale, cy + 8 * scale, 22 * scale).fill({ color: 0xffffff, alpha: 0.85 });
    clouds.ellipse(cx, cy + 20 * scale, 62 * scale, 17 * scale).fill({ color: 0xffffff, alpha: 0.85 });
  };
  cloud(w * 0.16, h * 0.12, 1.2);
  cloud(w * 0.52, h * 0.07, 0.8);
  cloud(w * 0.34, h * 0.22, 0.55);
  root.addChild(clouds);

  // Rolling candy hills.
  const hills = new Graphics();
  hills.moveTo(0, h);
  hills.lineTo(0, h * 0.62);
  hills.quadraticCurveTo(w * 0.18, h * 0.46, w * 0.36, h * 0.6);
  hills.quadraticCurveTo(w * 0.55, h * 0.74, w * 0.7, h * 0.58);
  hills.quadraticCurveTo(w * 0.86, h * 0.44, w, h * 0.62);
  hills.lineTo(w, h);
  hills.closePath();
  hills.fill({ color: 0xf7c7dc });
  hills.moveTo(0, h);
  hills.lineTo(0, h * 0.74);
  hills.quadraticCurveTo(w * 0.24, h * 0.6, w * 0.48, h * 0.76);
  hills.quadraticCurveTo(w * 0.68, h * 0.9, w * 0.84, h * 0.72);
  hills.quadraticCurveTo(w * 0.94, h * 0.62, w, h * 0.7);
  hills.lineTo(w, h);
  hills.closePath();
  hills.fill({ color: 0xf3aecb });
  root.addChild(hills);

  // Lollipop trees, candy-cane poles and swirl lollipops in the mid ground.
  const props = new Graphics();
  const lollipopTree = (cx: number, cy: number, radius: number, a: number, b: number) => {
    props.roundRect(cx - 5, cy, 10, radius * 2.4, 5).fill({ color: 0xfff6fb });
    props.circle(cx, cy, radius).fill({ color: 0xfff0f6 });
    for (let i = 0; i < 4; i += 1) {
      props.circle(cx, cy, radius * (1 - i * 0.22)).fill({ color: i % 2 === 0 ? a : b, alpha: 0.92 });
    }
    props.circle(cx, cy, radius).stroke({ width: 3, color: 0xffffff, alpha: 0.7 });
    props.circle(cx - radius * 0.35, cy - radius * 0.4, radius * 0.16).fill({ color: 0xffffff, alpha: 0.6 });
  };
  const cane = (cx: number, top: number, height: number, color: number) => {
    props.roundRect(cx, top, 16, height, 8).fill({ color: 0xfff8fb });
    for (let i = 0; i < Math.floor(height / 22); i += 1) {
      props.moveTo(cx, top + 12 + i * 22).lineTo(cx + 16, top + 2 + i * 22).stroke({ width: 7, color, alpha: 0.95 });
    }
    props.moveTo(cx + 8, top + 20)
      .quadraticCurveTo(cx + 34, top - 12, cx + 44, top + 22)
      .stroke({ width: 14, color: 0xfff8fb, cap: "round" });
  };
  lollipopTree(w * 0.08, h * 0.58, 74, 0xff8fab, 0xfff0f6);
  lollipopTree(w * 0.92, h * 0.52, 92, 0x9b5de5, 0xfff0f6);
  lollipopTree(w * 0.74, h * 0.66, 56, 0x4cc9f0, 0xfff0f6);
  lollipopTree(w * 0.22, h * 0.72, 48, 0x80ed99, 0xfff0f6);
  cane(w * 0.03, h * 0.64, h * 0.28, 0xff5d8f);
  cane(w * 0.95, h * 0.7, h * 0.24, 0x9b5de5);
  cane(w * 0.63, h * 0.78, h * 0.18, 0x4cc9f0);
  root.addChild(props);

  // Gumdrops along the floor.
  const gumdrops = new Graphics();
  for (let i = 0; i < 14; i += 1) {
    const x = ((i * 0.078 + 0.03) % 1) * w;
    const y = h * (0.86 + ((i * 37) % 9) * 0.012);
    const r = 14 + ((i * 13) % 10);
    const colors = [0xff8fab, 0xffd166, 0x80ed99, 0x4cc9f0, 0xc084fc];
    gumdrops.moveTo(x - r, y).quadraticCurveTo(x - r, y - r * 1.8, x, y - r * 1.8).quadraticCurveTo(x + r, y - r * 1.8, x + r, y).closePath();
    gumdrops.fill({ color: colors[i % colors.length], alpha: 0.9 });
    gumdrops.circle(x - r * 0.3, y - r * 1.2, r * 0.18).fill({ color: 0xffffff, alpha: 0.6 });
  }
  root.addChild(gumdrops);

  // Confetti sparkles (static; the animated layer lives in GameCanvas).
  const sparks = new Graphics();
  for (let i = 0; i < 46; i += 1) {
    const x = ((i * 0.137 + 0.07) % 1) * w;
    const y = ((i * 0.213 + 0.05) % 1) * h * 0.8;
    star(sparks, x, y, 3 + (i % 4), 1.4 + (i % 3), 5);
    sparks.fill({ color: 0xffffff, alpha: 0.55 });
  }
  root.addChild(sparks);

  return root;
}

/** Rounded frame around the reel window. */
export function createGridFrame(width: number, height: number, radius = 26): Graphics {
  const frame = new Graphics();
  frame.roundRect(-14, -14, width + 28, height + 28, radius + 8).fill({ color: 0xffffff, alpha: 0.22 });
  frame.roundRect(-14, -14, width + 28, height + 28, radius + 8).stroke({ width: 3, color: 0xffffff, alpha: 0.7 });
  frame.roundRect(-4, -4, width + 8, height + 8, radius).stroke({ width: 2, color: 0xffd6e8, alpha: 0.9 });
  return frame;
}

export { TAU };
