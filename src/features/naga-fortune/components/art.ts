/**
 * Naga Fortune — procedural art.
 *
 * Every symbol, the backdrop and the cabinet frame are drawn with PixiJS Graphics: no sprite
 * sheets, no external images, nothing to download. Each symbol is authored on a normalised 100×100
 * canvas and scaled by the caller, so the same routine paints a 64px phone cell and a 132px
 * desktop cell. Palettes come from the math model, which keeps the paytable swatches and the reel
 * art in sync.
 */

import { Container, FillGradient, Graphics, Text, TextStyle } from "pixi.js";
import { SYMBOLS, type SymbolId } from "../lib/math-model";

const TAU = Math.PI * 2;

function hex(value: string): number {
  return Number.parseInt(value.replace("#", ""), 16);
}

function star(g: Graphics, cx: number, cy: number, outer: number, inner: number, points = 5): void {
  const rotation = -Math.PI / 2;
  g.moveTo(cx + Math.cos(rotation) * outer, cy + Math.sin(rotation) * outer);
  for (let i = 1; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = rotation + (i * Math.PI) / points;
    g.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
  }
  g.closePath();
}

/** A scale motif used by the Naga, the fish and the turtle shell. */
function scales(g: Graphics, cx: number, cy: number, radius: number, rows: number, colour: number, alpha = 0.5): void {
  for (let row = 0; row < rows; row += 1) {
    const y = cy + row * radius * 0.62;
    const offset = row % 2 === 0 ? 0 : radius * 0.34;
    for (let col = -2; col <= 2; col += 1) {
      const x = cx + col * radius * 0.68 + offset;
      g.arc(x, y, radius * 0.34, 0, Math.PI).stroke({ width: 1.1, color: colour, alpha });
    }
  }
}

function flame(g: Graphics, cx: number, baseY: number, width: number, height: number, colour: number): void {
  g.moveTo(cx - width / 2, baseY);
  g.quadraticCurveTo(cx - width * 0.55, baseY - height * 0.55, cx - width * 0.12, baseY - height * 0.72);
  g.quadraticCurveTo(cx - width * 0.2, baseY - height, cx, baseY - height);
  g.quadraticCurveTo(cx + width * 0.2, baseY - height, cx + width * 0.12, baseY - height * 0.72);
  g.quadraticCurveTo(cx + width * 0.55, baseY - height * 0.55, cx + width / 2, baseY);
  g.closePath();
  g.fill({ color: colour, alpha: 0.95 });
}

/** Paints one symbol inside the [0,size] box, centred. */
export function drawSymbolArt(g: Graphics, symbol: SymbolId, size: number): void {
  g.clear();
  const s = size / 100;
  const def = SYMBOLS[symbol];
  const base = hex(def.palette.base);
  const light = hex(def.palette.light);
  const dark = hex(def.palette.dark);
  const accent = hex(def.palette.accent);

  switch (symbol) {
    case "DRAGON": {
      // Naga head: long snout, swept horns, whiskers and a mane of flame.
      g.ellipse(50 * s, 56 * s, 30 * s, 24 * s).fill({ color: base });
      g.ellipse(50 * s, 56 * s, 30 * s, 24 * s).stroke({ width: 2 * s, color: dark, alpha: 0.7 });
      g.ellipse(56 * s, 62 * s, 17 * s, 12 * s).fill({ color: light, alpha: 0.55 });
      g.ellipse(62 * s, 52 * s, 11 * s, 8 * s).fill({ color: dark, alpha: 0.75 });
      g.circle(58 * s, 50 * s, 4.2 * s).fill({ color: accent });
      g.circle(58 * s, 50 * s, 1.7 * s).fill({ color: 0x0b1220 });
      // Nostril + jaw line
      g.circle(70 * s, 60 * s, 1.8 * s).fill({ color: dark });
      g.moveTo(34 * s, 64 * s).quadraticCurveTo(52 * s, 74 * s, 70 * s, 66 * s).stroke({ width: 2 * s, color: dark, alpha: 0.7 });
      // Horns
      g.moveTo(38 * s, 34 * s).quadraticCurveTo(26 * s, 12 * s, 42 * s, 8 * s).stroke({ width: 4.5 * s, color: accent, cap: "round" });
      g.moveTo(54 * s, 34 * s).quadraticCurveTo(56 * s, 12 * s, 40 * s, 10 * s).stroke({ width: 3.6 * s, color: light, cap: "round" });
      // Whiskers
      g.moveTo(30 * s, 52 * s).quadraticCurveTo(8 * s, 44 * s, 6 * s, 66 * s).stroke({ width: 2.2 * s, color: accent, alpha: 0.85, cap: "round" });
      g.moveTo(32 * s, 60 * s).quadraticCurveTo(14 * s, 66 * s, 16 * s, 82 * s).stroke({ width: 1.8 * s, color: light, alpha: 0.7, cap: "round" });
      // Mane flames
      flame(g, 72 * s, 34 * s, 16 * s, 22 * s, accent);
      flame(g, 24 * s, 40 * s, 14 * s, 18 * s, light);
      scales(g, 44 * s, 62 * s, 9 * s, 2, accent, 0.55);
      break;
    }
    case "TIGER": {
      g.circle(50 * s, 52 * s, 29 * s).fill({ color: base });
      g.circle(50 * s, 52 * s, 29 * s).stroke({ width: 2 * s, color: dark, alpha: 0.75 });
      // Ears
      g.circle(28 * s, 28 * s, 11 * s).fill({ color: base });
      g.circle(72 * s, 28 * s, 11 * s).fill({ color: base });
      g.circle(28 * s, 28 * s, 5 * s).fill({ color: dark, alpha: 0.6 });
      g.circle(72 * s, 28 * s, 5 * s).fill({ color: dark, alpha: 0.6 });
      // Muzzle
      g.ellipse(50 * s, 64 * s, 18 * s, 12 * s).fill({ color: light, alpha: 0.9 });
      g.moveTo(50 * s, 54 * s).lineTo(44 * s, 60 * s).lineTo(56 * s, 60 * s).closePath().fill({ color: dark });
      g.circle(50 * s, 61 * s, 3 * s).fill({ color: dark });
      // Eyes
      g.ellipse(38 * s, 46 * s, 6 * s, 4 * s).fill({ color: accent });
      g.ellipse(62 * s, 46 * s, 6 * s, 4 * s).fill({ color: accent });
      g.circle(38 * s, 46 * s, 2 * s).fill({ color: 0x1b1220 });
      g.circle(62 * s, 46 * s, 2 * s).fill({ color: 0x1b1220 });
      // Stripes
      for (let i = 0; i < 3; i += 1) {
        g.moveTo(50 * s, (26 + i * 7) * s).quadraticCurveTo((50 + (i % 2 ? 5 : -5)) * s, (30 + i * 7) * s, 50 * s, (34 + i * 7) * s)
          .stroke({ width: 3 * s, color: dark, alpha: 0.8, cap: "round" });
      }
      g.moveTo(24 * s, 52 * s).quadraticCurveTo(30 * s, 56 * s, 26 * s, 62 * s).stroke({ width: 3 * s, color: dark, alpha: 0.7 });
      g.moveTo(76 * s, 52 * s).quadraticCurveTo(70 * s, 56 * s, 74 * s, 62 * s).stroke({ width: 3 * s, color: dark, alpha: 0.7 });
      g.circle(34 * s, 34 * s, 6 * s).fill({ color: light, alpha: 0.2 });
      break;
    }
    case "ELEPHANT": {
      // White elephant head with gold cap and tusks.
      g.ellipse(50 * s, 48 * s, 30 * s, 26 * s).fill({ color: base });
      g.ellipse(50 * s, 48 * s, 30 * s, 26 * s).stroke({ width: 2 * s, color: dark, alpha: 0.6 });
      g.ellipse(30 * s, 44 * s, 15 * s, 20 * s).fill({ color: base });
      g.ellipse(30 * s, 44 * s, 15 * s, 20 * s).stroke({ width: 1.6 * s, color: dark, alpha: 0.5 });
      g.ellipse(70 * s, 44 * s, 15 * s, 20 * s).fill({ color: base });
      g.ellipse(70 * s, 44 * s, 15 * s, 20 * s).stroke({ width: 1.6 * s, color: dark, alpha: 0.5 });
      g.ellipse(36 * s, 56 * s, 7 * s, 9 * s).fill({ color: light, alpha: 0.35 });
      // Trunk
      g.moveTo(52 * s, 62 * s).quadraticCurveTo(56 * s, 82 * s, 44 * s, 92 * s).stroke({ width: 11 * s, color: base, cap: "round" });
      g.moveTo(52 * s, 62 * s).quadraticCurveTo(56 * s, 82 * s, 44 * s, 92 * s).stroke({ width: 5 * s, color: light, alpha: 0.45, cap: "round" });
      // Tusks
      g.moveTo(40 * s, 70 * s).quadraticCurveTo(30 * s, 86 * s, 34 * s, 94 * s).stroke({ width: 4 * s, color: accent, cap: "round" });
      g.moveTo(62 * s, 70 * s).quadraticCurveTo(72 * s, 84 * s, 70 * s, 92 * s).stroke({ width: 4 * s, color: accent, cap: "round" });
      // Eyes + cap
      g.circle(38 * s, 44 * s, 3.2 * s).fill({ color: 0x233043 });
      g.circle(62 * s, 44 * s, 3.2 * s).fill({ color: 0x233043 });
      g.roundRect(24 * s, 20 * s, 52 * s, 12 * s, 6 * s).fill({ color: 0xd8a63a });
      g.roundRect(24 * s, 20 * s, 52 * s, 5 * s, 3 * s).fill({ color: 0xffe6a7 });
      g.circle(50 * s, 16 * s, 5 * s).fill({ color: 0xffe6a7 });
      break;
    }
    case "TURTLE": {
      // Golden turtle: shell with hex plates, head, flippers.
      g.ellipse(50 * s, 54 * s, 30 * s, 26 * s).fill({ color: base });
      g.ellipse(50 * s, 52 * s, 26 * s, 22 * s).fill({ color: light, alpha: 0.28 });
      g.ellipse(50 * s, 54 * s, 30 * s, 26 * s).stroke({ width: 2.2 * s, color: dark, alpha: 0.8 });
      for (let i = 0; i < 5; i += 1) {
        const angle = -Math.PI / 2 + (i * TAU) / 6;
        const cx = 50 * s + Math.cos(angle) * 13 * s;
        const cy = 52 * s + Math.sin(angle) * 11 * s;
        g.moveTo(cx, cy - 6 * s);
        for (let k = 1; k < 6; k += 1) {
          const a = -Math.PI / 2 + (k * TAU) / 6;
          g.lineTo(cx + Math.cos(a) * 6.5 * s, cy + Math.sin(a) * 6.5 * s);
        }
        g.closePath().fill({ color: accent, alpha: 0.32 });
        g.moveTo(cx, cy - 6 * s);
        for (let k = 1; k < 6; k += 1) {
          const a = -Math.PI / 2 + (k * TAU) / 6;
          g.lineTo(cx + Math.cos(a) * 6.5 * s, cy + Math.sin(a) * 6.5 * s);
        }
        g.closePath().stroke({ width: 1 * s, color: dark, alpha: 0.6 });
      }
      g.circle(50 * s, 52 * s, 6 * s).fill({ color: accent });
      // Head
      g.circle(50 * s, 88 * s, 8 * s).fill({ color: base });
      g.circle(47 * s, 86 * s, 1.6 * s).fill({ color: 0x10241b });
      g.circle(53 * s, 86 * s, 1.6 * s).fill({ color: 0x10241b });
      // Flippers
      g.ellipse(18 * s, 62 * s, 9 * s, 5 * s).fill({ color: base });
      g.ellipse(82 * s, 62 * s, 9 * s, 5 * s).fill({ color: base });
      g.ellipse(24 * s, 78 * s, 8 * s, 4 * s).fill({ color: base, alpha: 0.85 });
      g.ellipse(76 * s, 78 * s, 8 * s, 4 * s).fill({ color: base, alpha: 0.85 });
      break;
    }
    case "LOTUS": {
      // Lotus with five gold-rimmed petals and a seed pod.
      for (let i = -2; i <= 2; i += 1) {
        const angle = -Math.PI / 2 + i * 0.52;
        const cx = 50 * s + Math.cos(angle) * 12 * s;
        const cy = 56 * s + Math.sin(angle) * 12 * s;
        g.ellipse(cx, cy, 10 * s, 20 * s).fill({ color: i % 2 === 0 ? base : light, alpha: 0.95 });
        g.ellipse(cx, cy, 10 * s, 20 * s).stroke({ width: 1.2 * s, color: dark, alpha: 0.4 });
      }
      g.circle(50 * s, 58 * s, 11 * s).fill({ color: accent });
      g.circle(50 * s, 58 * s, 11 * s).stroke({ width: 1.6 * s, color: dark, alpha: 0.5 });
      for (let i = 0; i < 6; i += 1) {
        const a = (i * TAU) / 6;
        g.circle(50 * s + Math.cos(a) * 5 * s, 58 * s + Math.sin(a) * 5 * s, 1.8 * s).fill({ color: dark });
      }
      g.ellipse(50 * s, 84 * s, 26 * s, 5 * s).fill({ color: 0x0a3a2a, alpha: 0.35 });
      break;
    }
    case "BELL": {
      // Temple bell with a clapper and a hanging loop.
      g.roundRect(46 * s, 12 * s, 8 * s, 10 * s, 4 * s).fill({ color: dark });
      g.circle(50 * s, 12 * s, 5 * s).stroke({ width: 3 * s, color: base });
      g.moveTo(30 * s, 78 * s);
      g.quadraticCurveTo(30 * s, 30 * s, 50 * s, 22 * s);
      g.quadraticCurveTo(70 * s, 30 * s, 70 * s, 78 * s);
      g.closePath().fill({ color: base });
      g.moveTo(30 * s, 78 * s);
      g.quadraticCurveTo(30 * s, 30 * s, 50 * s, 22 * s);
      g.quadraticCurveTo(70 * s, 30 * s, 70 * s, 78 * s);
      g.closePath().stroke({ width: 2 * s, color: dark, alpha: 0.7 });
      g.ellipse(42 * s, 52 * s, 5 * s, 16 * s).fill({ color: light, alpha: 0.5 });
      g.roundRect(26 * s, 76 * s, 48 * s, 8 * s, 4 * s).fill({ color: light });
      g.circle(50 * s, 88 * s, 5 * s).fill({ color: dark });
      g.circle(50 * s, 96 * s, 4 * s).stroke({ width: 2 * s, color: base });
      break;
    }
    case "FISH": {
      g.ellipse(46 * s, 50 * s, 28 * s, 17 * s).fill({ color: base });
      g.moveTo(70 * s, 50 * s).lineTo(92 * s, 34 * s).lineTo(88 * s, 50 * s).lineTo(92 * s, 66 * s).closePath().fill({ color: light });
      g.ellipse(46 * s, 50 * s, 28 * s, 17 * s).stroke({ width: 1.8 * s, color: dark, alpha: 0.6 });
      g.ellipse(40 * s, 44 * s, 14 * s, 6 * s).fill({ color: light, alpha: 0.45 });
      scales(g, 40 * s, 48 * s, 8 * s, 2, light, 0.5);
      g.circle(26 * s, 44 * s, 3.6 * s).fill({ color: 0x0b1d2a });
      g.circle(25 * s, 43 * s, 1.3 * s).fill({ color: 0xffffff });
      g.moveTo(44 * s, 33 * s).quadraticCurveTo(48 * s, 20 * s, 58 * s, 22 * s).stroke({ width: 4 * s, color: light, cap: "round" });
      g.moveTo(44 * s, 34 * s).lineTo(34 * s, 24 * s).stroke({ width: 3 * s, color: base, cap: "round" });
      break;
    }
    case "LEAF": {
      g.moveTo(50 * s, 12 * s);
      g.quadraticCurveTo(88 * s, 34 * s, 50 * s, 88 * s);
      g.quadraticCurveTo(12 * s, 34 * s, 50 * s, 12 * s);
      g.closePath().fill({ color: base });
      g.moveTo(50 * s, 12 * s);
      g.quadraticCurveTo(88 * s, 34 * s, 50 * s, 88 * s);
      g.quadraticCurveTo(12 * s, 34 * s, 50 * s, 12 * s);
      g.closePath().stroke({ width: 1.6 * s, color: dark, alpha: 0.6 });
      g.moveTo(50 * s, 16 * s).lineTo(50 * s, 88 * s).stroke({ width: 1.8 * s, color: light, alpha: 0.65 });
      for (let i = 0; i < 4; i += 1) {
        const y = 34 * s + i * 13 * s;
        g.moveTo(50 * s, y).quadraticCurveTo(62 * s, y + 3 * s, 70 * s - i * 4 * s, y + 9 * s)
          .stroke({ width: 1.2 * s, color: light, alpha: 0.45 });
        g.moveTo(50 * s, y).quadraticCurveTo(38 * s, y + 3 * s, 30 * s + i * 4 * s, y + 9 * s)
          .stroke({ width: 1.2 * s, color: light, alpha: 0.45 });
      }
      g.circle(50 * s, 92 * s, 2.4 * s).fill({ color: accent });
      break;
    }
    case "GEM": {
      g.moveTo(50 * s, 12 * s);
      g.lineTo(84 * s, 40 * s);
      g.lineTo(50 * s, 90 * s);
      g.lineTo(16 * s, 40 * s);
      g.closePath().fill({ color: base });
      g.moveTo(50 * s, 12 * s).lineTo(84 * s, 40 * s).lineTo(50 * s, 44 * s).closePath().fill({ color: light, alpha: 0.75 });
      g.moveTo(50 * s, 12 * s).lineTo(16 * s, 40 * s).lineTo(50 * s, 44 * s).closePath().fill({ color: light, alpha: 0.4 });
      g.moveTo(16 * s, 40 * s).lineTo(50 * s, 90 * s).lineTo(50 * s, 44 * s).closePath().fill({ color: dark, alpha: 0.5 });
      g.moveTo(84 * s, 40 * s).lineTo(50 * s, 90 * s).lineTo(50 * s, 44 * s).closePath().fill({ color: dark, alpha: 0.25 });
      g.moveTo(50 * s, 12 * s).lineTo(84 * s, 40 * s).lineTo(50 * s, 90 * s).lineTo(16 * s, 40 * s)
        .closePath().stroke({ width: 1.6 * s, color: accent, alpha: 0.6 });
      g.circle(40 * s, 30 * s, 3 * s).fill({ color: 0xffffff, alpha: 0.8 });
      break;
    }
    case "WILD": {
      // The Naga serpent: coiled body, raised head, flame crown, gold eye.
      g.moveTo(18 * s, 84 * s)
        .quadraticCurveTo(38 * s, 96 * s, 52 * s, 82 * s)
        .quadraticCurveTo(66 * s, 68 * s, 52 * s, 58 * s)
        .stroke({ width: 13 * s, color: dark, cap: "round" });
      g.moveTo(18 * s, 84 * s)
        .quadraticCurveTo(38 * s, 96 * s, 52 * s, 82 * s)
        .quadraticCurveTo(66 * s, 68 * s, 52 * s, 58 * s)
        .stroke({ width: 9 * s, color: base, cap: "round" });
      g.ellipse(42 * s, 42 * s, 17 * s, 14 * s).fill({ color: base });
      g.ellipse(42 * s, 42 * s, 17 * s, 14 * s).stroke({ width: 1.8 * s, color: dark, alpha: 0.7 });
      g.ellipse(56 * s, 50 * s, 9 * s, 6 * s).fill({ color: light, alpha: 0.45 });
      g.circle(48 * s, 38 * s, 4 * s).fill({ color: accent });
      g.circle(48 * s, 38 * s, 1.6 * s).fill({ color: 0x06171a });
      g.moveTo(30 * s, 30 * s).quadraticCurveTo(20 * s, 16 * s, 34 * s, 10 * s).stroke({ width: 3.5 * s, color: accent, cap: "round" });
      g.moveTo(46 * s, 28 * s).quadraticCurveTo(52 * s, 12 * s, 38 * s, 8 * s).stroke({ width: 3 * s, color: light, cap: "round" });
      g.moveTo(30 * s, 46 * s).quadraticCurveTo(14 * s, 44 * s, 12 * s, 58 * s).stroke({ width: 1.8 * s, color: accent, alpha: 0.8, cap: "round" });
      flame(g, 66 * s, 34 * s, 13 * s, 18 * s, accent);
      scales(g, 56 * s, 62 * s, 7 * s, 2, accent, 0.5);
      g.moveTo(20 * s, 84 * s).lineTo(14 * s, 90 * s).stroke({ width: 3 * s, color: accent, cap: "round" });
      break;
    }
    case "PEARL":
    default: {
      // The Naga pearl: a luminous orb ringed by a serpent coil.
      for (let i = 3; i >= 1; i -= 1) {
        g.circle(50 * s, 50 * s, (26 + i * 6) * s).fill({ color: accent, alpha: 0.07 });
      }
      g.circle(50 * s, 50 * s, 26 * s).fill({ color: light });
      g.circle(50 * s, 50 * s, 26 * s).stroke({ width: 2 * s, color: dark, alpha: 0.45 });
      g.circle(42 * s, 42 * s, 9 * s).fill({ color: 0xffffff, alpha: 0.9 });
      g.circle(58 * s, 58 * s, 5 * s).fill({ color: accent, alpha: 0.8 });
      g.moveTo(50 * s, 78 * s)
        .quadraticCurveTo(84 * s, 62 * s, 62 * s, 40 * s)
        .quadraticCurveTo(46 * s, 26 * s, 30 * s, 40 * s)
        .stroke({ width: 3.4 * s, color: dark, alpha: 0.55, cap: "round" });
      g.circle(50 * s, 50 * s, 33 * s).stroke({ width: 1.2 * s, color: 0xffffff, alpha: 0.5 });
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
  badge: Text;
}

const LABEL_STYLE = new TextStyle({
  fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  fontSize: 16,
  fontWeight: "800",
  fill: 0xfff4cf,
  align: "center",
});

/** Builds one pooled cell: aura, plate, art, overlay label and multiplier badge. */
export function createCellVisual(cellSize: number): CellVisual {
  const container = new Container();
  const aura = new Graphics();
  const plate = new Graphics();
  const art = new Graphics();
  const label = new Text({ text: "", style: LABEL_STYLE.clone() });
  const badge = new Text({ text: "", style: LABEL_STYLE.clone() });
  label.anchor.set(0.5);
  badge.anchor.set(0.5);
  label.visible = false;
  badge.visible = false;
  aura.visible = false;
  container.addChild(aura, plate, art, label, badge);
  const visual: CellVisual = { container, plate, art, label, aura, badge };
  resizeCellVisual(visual, cellSize);
  return visual;
}

export function resizeCellVisual(visual: CellVisual, cellSize: number): void {
  const { plate, art, label, aura, badge } = visual;
  const s = cellSize / 100;
  plate.clear();
  plate.roundRect(2 * s, 2 * s, 96 * s, 96 * s, 14 * s).fill({ color: 0x0e2b34, alpha: 0.72 });
  plate.roundRect(2 * s, 2 * s, 96 * s, 96 * s, 14 * s).stroke({ width: 1.4 * s, color: 0x2f7d7a, alpha: 0.75 });
  plate.roundRect(6 * s, 6 * s, 88 * s, 88 * s, 11 * s).stroke({ width: 0.8 * s, color: 0x7fe3d4, alpha: 0.22 });
  art.position.set(0, 0);
  aura.clear();
  aura.roundRect(1 * s, 1 * s, 98 * s, 98 * s, 16 * s).stroke({ width: 3.4 * s, color: 0xffd76a, alpha: 0.95 });
  aura.roundRect(4 * s, 4 * s, 92 * s, 92 * s, 14 * s).stroke({ width: 1.2 * s, color: 0xfff3c4, alpha: 0.55 });
  aura.visible = false;
  label.style.fontSize = Math.max(8, Math.round(10 * s));
  badge.style.fontSize = Math.max(10, Math.round(23 * s));
}

/** Full symbol refresh — only called when the symbol/multiplier actually changes. */
export function paintCell(
  visual: CellVisual,
  symbol: SymbolId,
  cellSize: number,
  wildMult = 0,
): void {
  drawSymbolArt(visual.art, symbol, cellSize);
  const { label, badge } = visual;

  if (symbol === "PEARL") {
    label.text = "FREE";
    label.style.fontSize = Math.max(7, Math.round(cellSize * 0.115));
    label.style.fill = 0x1d4a5c;
    label.position.set(cellSize / 2, cellSize * 0.5);
    label.visible = true;
  } else {
    label.visible = false;
  }

  if (symbol === "WILD" && wildMult > 1) {
    badge.text = `x${wildMult}`;
    badge.style.fill = 0xfff1b8;
    badge.position.set(cellSize * 0.79, cellSize * 0.2);
    badge.visible = true;
  } else {
    badge.visible = false;
  }
}

/** Night-Mekong backdrop: moon, Naga silhouettes, temple, lanterns and a shimmering river. */
export function createBackground(width: number, height: number): Container {
  const root = new Container();
  const w = Math.max(width, 900);
  const h = Math.max(height, 700);
  root.position.set(width / 2 - w / 2, height / 2 - h / 2);

  const sky = new Graphics();
  try {
    sky.rect(0, 0, w, h).fill(
      new FillGradient({
        end: { x: 0.2, y: 1 },
        colorStops: [
          { offset: 0, color: 0x061521 },
          { offset: 0.42, color: 0x0d3040 },
          { offset: 0.72, color: 0x14505a },
          { offset: 1, color: 0x0a2a30 },
        ],
      }),
    );
  } catch {
    sky.rect(0, 0, w, h).fill({ color: 0x0d3040 });
  }
  root.addChild(sky);

  const moon = new Graphics();
  for (let i = 4; i >= 1; i -= 1) {
    moon.circle(w * 0.78, h * 0.17, 44 + i * 22).fill({ color: 0xd9f6ff, alpha: 0.045 });
  }
  moon.circle(w * 0.78, h * 0.17, 42).fill({ color: 0xf4fbff, alpha: 0.92 });
  moon.circle(w * 0.78, h * 0.17, 42).stroke({ width: 2, color: 0x9fe8ff, alpha: 0.5 });
  moon.circle(w * 0.765, h * 0.158, 10).fill({ color: 0xdfeef5, alpha: 0.7 });
  moon.circle(w * 0.792, h * 0.184, 6).fill({ color: 0xdfeef5, alpha: 0.55 });
  root.addChild(moon);

  const stars = new Graphics();
  for (let i = 0; i < 90; i += 1) {
    const x = ((i * 0.137 + 0.031) % 1) * w;
    const y = ((i * 0.271 + 0.02) % 1) * h * 0.62;
    const r = 0.8 + ((i * 7) % 5) * 0.5;
    stars.circle(x, y, r).fill({ color: 0xffffff, alpha: 0.25 + ((i * 13) % 40) / 100 });
  }
  for (let i = 0; i < 14; i += 1) {
    star(stars, ((i * 0.211 + 0.09) % 1) * w, ((i * 0.373 + 0.06) % 1) * h * 0.5, 3.4, 1.4, 4);
    stars.fill({ color: 0xbfefff, alpha: 0.6 });
  }
  root.addChild(stars);

  // Karst mountains.
  const hills = new Graphics();
  hills.moveTo(0, h * 0.66);
  hills.lineTo(0, h * 0.5);
  hills.quadraticCurveTo(w * 0.1, h * 0.38, w * 0.2, h * 0.52);
  hills.quadraticCurveTo(w * 0.28, h * 0.62, w * 0.36, h * 0.5);
  hills.quadraticCurveTo(w * 0.46, h * 0.34, w * 0.58, h * 0.5);
  hills.quadraticCurveTo(w * 0.7, h * 0.64, w * 0.8, h * 0.48);
  hills.quadraticCurveTo(w * 0.9, h * 0.36, w, h * 0.52);
  hills.lineTo(w, h * 0.72);
  hills.lineTo(0, h * 0.72);
  hills.closePath().fill({ color: 0x0a2630, alpha: 0.95 });
  root.addChild(hills);

  // Temple silhouette with a golden spire.
  const temple = new Graphics();
  const tx = w * 0.13;
  const ty = h * 0.72;
  temple.moveTo(tx - 92, ty).lineTo(tx - 92, ty - 92).lineTo(tx - 60, ty - 92).lineTo(tx - 44, ty - 140).lineTo(tx - 28, ty - 92).lineTo(tx + 4, ty - 92).lineTo(tx + 20, ty - 154).lineTo(tx + 36, ty - 92).lineTo(tx + 68, ty - 92).lineTo(tx + 68, ty).closePath().fill({ color: 0x071a22, alpha: 0.96 });
  temple.moveTo(tx + 20, ty - 154).lineTo(tx + 20, ty - 186).stroke({ width: 3, color: 0xf4c95d, alpha: 0.85 });
  temple.circle(tx + 20, ty - 190, 4).fill({ color: 0xffe6a7, alpha: 0.9 });
  for (let i = 0; i < 4; i += 1) {
    temple.rect(tx - 78 + i * 34, ty - 84, 16, 24).fill({ color: 0xffcf6b, alpha: 0.5 });
  }
  root.addChild(temple);

  // Naga body arcing behind the reels.
  const naga = new Graphics();
  naga.moveTo(-40, h * 0.94)
    .bezierCurveTo(w * 0.2, h * 0.7, w * 0.34, h * 1.02, w * 0.52, h * 0.82)
    .bezierCurveTo(w * 0.7, h * 0.62, w * 0.86, h * 0.92, w + 40, h * 0.8)
    .stroke({ width: 34, color: 0x0d3f3a, alpha: 0.75 });
  naga.moveTo(-40, h * 0.94)
    .bezierCurveTo(w * 0.2, h * 0.7, w * 0.34, h * 1.02, w * 0.52, h * 0.82)
    .bezierCurveTo(w * 0.7, h * 0.62, w * 0.86, h * 0.92, w + 40, h * 0.8)
    .stroke({ width: 3, color: 0x2f8d7f, alpha: 0.5 });
  for (let i = 0; i < 22; i += 1) {
    const t = i / 21;
    const x = t * w;
    const y = h * (0.94 - Math.sin(t * Math.PI) * 0.16);
    naga.circle(x, y, 5).fill({ color: 0xffd76a, alpha: 0.35 });
  }
  root.addChild(naga);

  // River with moonlight shimmer.
  const river = new Graphics();
  river.rect(0, h * 0.78, w, h * 0.22).fill({ color: 0x082b33, alpha: 0.9 });
  for (let i = 0; i < 26; i += 1) {
    const y = h * (0.8 + ((i * 0.037) % 1) * 0.18);
    const x = ((i * 0.19 + 0.05) % 1) * w;
    const len = 24 + ((i * 17) % 70);
    river.moveTo(x, y).lineTo(x + len, y).stroke({ width: 1.6, color: 0x9fe8ff, alpha: 0.18 + (i % 4) * 0.05 });
  }
  root.addChild(river);

  // Floating lanterns.
  const lanterns = new Graphics();
  for (let i = 0; i < 9; i += 1) {
    const x = ((i * 0.113 + 0.06) % 1) * w;
    const y = h * (0.62 + ((i * 0.07) % 1) * 0.28);
    lanterns.circle(x, y, 26).fill({ color: 0xffb347, alpha: 0.06 });
    lanterns.roundRect(x - 6, y - 9, 12, 16, 4).fill({ color: 0xffc46a, alpha: 0.85 });
    lanterns.roundRect(x - 6, y + 6, 12, 3, 1).fill({ color: 0xd98a2b, alpha: 0.9 });
    lanterns.circle(x, y - 2, 3).fill({ color: 0xfff3c4, alpha: 0.95 });
  }
  root.addChild(lanterns);

  return root;
}

/** Gold frame that sits around the 5×3 reel window. */
export function createGridFrame(width: number, height: number, radius = 26): Graphics {
  const frame = new Graphics();
  frame.roundRect(-16, -16, width + 32, height + 32, radius + 10).fill({ color: 0x04141a, alpha: 0.55 });
  frame.roundRect(-16, -16, width + 32, height + 32, radius + 10).stroke({ width: 3, color: 0xd8a63a, alpha: 0.9 });
  frame.roundRect(-9, -9, width + 18, height + 18, radius + 4).stroke({ width: 1.4, color: 0xffe6a7, alpha: 0.55 });
  frame.roundRect(-2, -2, width + 4, height + 4, radius).stroke({ width: 2, color: 0x2f7d7a, alpha: 0.9 });
  // Corner jewels.
  for (const [x, y] of [
    [-16, -16],
    [width + 16, -16],
    [-16, height + 16],
    [width + 16, height + 16],
  ]) {
    frame.circle(x, y, 6).fill({ color: 0xffd76a });
    frame.circle(x, y, 2.6).fill({ color: 0xffffff, alpha: 0.9 });
  }
  return frame;
}

export { TAU };
