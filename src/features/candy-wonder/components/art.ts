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
      // A proper gummy bear: two-tone body, translucent shell, cast shadow and a sugar kiss.
      g.ellipse(50 * s, 92 * s, 26 * s, 5 * s).fill({ color: 0x2a1633, alpha: 0.18 });
      // ears
      for (const cx of [30, 70]) {
        g.circle(cx * s, 25 * s, 12 * s).fill({ color: base });
        g.circle(cx * s, 25 * s, 7 * s).fill({ color: dark, alpha: 0.45 });
        g.circle((cx - 3) * s, 21 * s, 3.4 * s).fill({ color: accent, alpha: 0.75 });
      }
      // head + body sharing one silhouette, then a lighter belly
      g.circle(50 * s, 45 * s, 25 * s).fill({ color: base });
      g.roundRect(28 * s, 62 * s, 44 * s, 27 * s, 13 * s).fill({ color: base });
      g.ellipse(50 * s, 47 * s, 16 * s, 13 * s).fill({ color: light, alpha: 0.9 });
      g.ellipse(50 * s, 74 * s, 14 * s, 10 * s).fill({ color: light, alpha: 0.75 });
      // eyes with catch-lights, muzzle, nose
      for (const cx of [41, 59]) {
        g.circle(cx * s, 41 * s, 4.2 * s).fill({ color: 0x1b1224 });
        g.circle((cx - 1.2) * s, 39.6 * s, 1.5 * s).fill({ color: 0xffffff, alpha: 0.95 });
      }
      g.ellipse(50 * s, 52 * s, 7 * s, 5 * s).fill({ color: dark });
      g.ellipse(50 * s, 50.6 * s, 3.4 * s, 2.2 * s).fill({ color: 0x1b1224 });
      // Anchored arc: Pixi continues from the current point, so an un-anchored `arc` strokes a
      // long diagonal streak across the tile.
      g.moveTo(50 * s + Math.cos(0.25) * 4 * s, 54 * s + Math.sin(0.25) * 4 * s);
      g.arc(50 * s, 54 * s, 4 * s, 0.25, Math.PI - 0.25);
      g.stroke({ width: 1.4 * s, color: 0x1b1224, alpha: 0.65 });
      // feet
      for (const cx of [38, 62]) g.ellipse(cx * s, 87 * s, 8 * s, 4.6 * s).fill({ color: dark, alpha: 0.85 });
      // glossy shell + sugar
      g.circle(38 * s, 33 * s, 6.5 * s).fill({ color: 0xffffff, alpha: 0.4 });
      g.ellipse(44 * s, 70 * s, 5 * s, 9 * s).fill({ color: 0xffffff, alpha: 0.22 });
      g.circle(63 * s, 30 * s, 1.8 * s).fill({ color: 0xffffff, alpha: 0.5 });
      break;
    }
    case "TRUFFLE": {
      // Chocolate truffle in a paper cup: ridged case, glossy dome, drizzled sprinkles.
      g.ellipse(50 * s, 89 * s, 27 * s, 5 * s).fill({ color: 0x2a1608, alpha: 0.22 });
      const cx = 50 * s;
      const rimY = 58 * s;
      // paper case: trapezoid with pleats
      g.moveTo(26 * s, rimY).lineTo(74 * s, rimY).lineTo(66 * s, 87 * s).quadraticCurveTo(cx, 92 * s, 34 * s, 87 * s).closePath();
      g.fill({ color: 0xffd9c2 });
      for (let i = 0; i < 6; i += 1) {
        const x = (28 + i * 8.8) * s;
        g.moveTo(x, rimY).lineTo(x - 1.6 * s, 88 * s).stroke({ width: 1.6 * s, color: 0xd9a184, alpha: 0.65 });
      }
      g.moveTo(24 * s, rimY - 3 * s).lineTo(76 * s, rimY - 3 * s).lineTo(74 * s, rimY + 3 * s).lineTo(26 * s, rimY + 3 * s).closePath();
      g.fill({ color: 0xffffff, alpha: 0.35 });
      // dome
      g.circle(50 * s, 44 * s, 25 * s).fill({ color: base });
      g.ellipse(50 * s, 33 * s, 21 * s, 9 * s).fill({ color: light, alpha: 0.45 });
      g.circle(41 * s, 34 * s, 7 * s).fill({ color: 0xffffff, alpha: 0.3 });
      // drizzle
      g.moveTo(31 * s, 43 * s)
        .quadraticCurveTo(40 * s, 36 * s, 47 * s, 44 * s)
        .quadraticCurveTo(54 * s, 52 * s, 63 * s, 42 * s)
        .stroke({ width: 2.6 * s, color: 0x3f1d13, alpha: 0.8, cap: "round" });
      g.moveTo(34 * s, 53 * s)
        .quadraticCurveTo(44 * s, 48 * s, 52 * s, 55 * s)
        .quadraticCurveTo(60 * s, 61 * s, 69 * s, 54 * s)
        .stroke({ width: 2.2 * s, color: 0x3f1d13, alpha: 0.65, cap: "round" });
      const sprinkleColors = [0xffd166, 0xff8fab, 0x80ed99, 0x4cc9f0];
      [[36, 40, 0.6], [50, 31, 1.4], [62, 37, 0.2], [45, 49, 1.1], [58, 52, 1.9]].forEach(([x, y, a], i) =>
        sprinkle(g, x * s, y * s, a, sprinkleColors[i % sprinkleColors.length], 8 * s),
      );
      g.circle(50 * s, 44 * s, 25 * s).stroke({ width: 1.6 * s, color: dark, alpha: 0.45 });
      break;
    }
    case "LOLLIPOP": {
      // Swirl lollipop with a translucent sugar shell and a wrapped stick.
      g.ellipse(50 * s, 93 * s, 16 * s, 4 * s).fill({ color: 0x2a1633, alpha: 0.18 });
      g.roundRect(46.5 * s, 56 * s, 7 * s, 35 * s, 3.5 * s).fill({ color: 0xfff6fb });
      g.roundRect(46.5 * s, 56 * s, 2.6 * s, 35 * s, 1.3 * s).fill({ color: 0xe3c9d6, alpha: 0.8 });
      g.circle(50 * s, 40 * s, 32 * s).fill({ color: light });
      // spiral
      const turns = 3.4;
      const steps = 90;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const radius = 29 * s * (1 - t * 0.95);
        const angle = t * turns * TAU;
        const x = 50 * s + Math.cos(angle) * radius;
        const y = 40 * s + Math.sin(angle) * radius;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke({ width: 7 * s, color: base, cap: "round", join: "round" });
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const radius = 29 * s * (1 - t * 0.95);
        const angle = t * turns * TAU;
        const x = 50 * s + Math.cos(angle) * radius;
        const y = 40 * s + Math.sin(angle) * radius;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke({ width: 2 * s, color: 0xffffff, alpha: 0.55, cap: "round", join: "round" });
      g.circle(50 * s, 40 * s, 32 * s).stroke({ width: 2.6 * s, color: dark, alpha: 0.4 });
      g.circle(37 * s, 27 * s, 8 * s).fill({ color: 0xffffff, alpha: 0.55 });
      g.circle(63 * s, 50 * s, 4.4 * s).fill({ color: 0xffffff, alpha: 0.35 });
      g.circle(50 * s, 40 * s, 3.6 * s).fill({ color: dark });
      break;
    }
    case "JELLY": {
      // Jelly bean lying on a diagonal. Pixi v8 Graphics has no transform stack, so the bean is
      // built from four quadrants of an ellipse, rotated by hand — cheaper than a Container and it
      // keeps the symbol a single Graphics for pooling.
      g.ellipse(50 * s, 79 * s, 27 * s, 5 * s).fill({ color: 0x0d2436, alpha: 0.18 });
      const angle = -0.34;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const rx = 31 * s;
      const ry = 19 * s;
      const cx = 50 * s;
      const cy = 47 * s;
      const bean = (scaleX: number, scaleY: number) => {
        for (let i = 0; i <= 48; i += 1) {
          const t = (i / 48) * TAU;
          const ex = Math.cos(t) * rx * scaleX;
          const ey = Math.sin(t) * ry * scaleY;
          const x = cx + ex * cos - ey * sin;
          const y = cy + ex * sin + ey * cos;
          // Start with a move — a `lineTo` from the previous path would streak to that point.
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.closePath();
      };
      bean(1, 1);
      g.fill({ color: base });
      bean(0.97, 0.94);
      g.fill({ color: light, alpha: 0.3 });
      // specular streak, also rotated
      bean(0.5, 0.3);
      g.fill({ color: 0xffffff, alpha: 0.45 });
      bean(1, 1);
      g.stroke({ width: 1.8 * s, color: dark, alpha: 0.5 });
      g.circle(70 * s, 34 * s, 2.2 * s).fill({ color: 0xffffff, alpha: 0.7 });
      break;
    }
    case "STRIPED": {
      // Candy cane: hooked top, red spiral bands, glossy highlight.
      g.ellipse(52 * s, 93 * s, 15 * s, 4 * s).fill({ color: 0x2a1633, alpha: 0.16 });
      const path = () => {
        g.moveTo(52 * s, 30 * s);
        g.lineTo(52 * s, 86 * s);
      };
      g.moveTo(52 * s, 30 * s).quadraticCurveTo(52 * s, 14 * s, 66 * s, 15 * s).quadraticCurveTo(78 * s, 16 * s, 78 * s, 29 * s);
      g.stroke({ width: 15 * s, color: light, cap: "round" });
      path();
      g.stroke({ width: 15 * s, color: light, cap: "round" });
      for (let i = 0; i < 6; i += 1) {
        const y = (34 + i * 9.2) * s;
        g.moveTo(45 * s, y + 4 * s).lineTo(59 * s, y - 4 * s).stroke({ width: 7 * s, color: base, cap: "butt" });
      }
      g.moveTo(52 * s, 28 * s).quadraticCurveTo(56 * s, 16 * s, 66 * s, 17 * s).quadraticCurveTo(75 * s, 18 * s, 75 * s, 28 * s);
      g.stroke({ width: 7 * s, color: base, cap: "round" });
      g.moveTo(47 * s, 34 * s).lineTo(47 * s, 84 * s).stroke({ width: 3 * s, color: 0xffffff, alpha: 0.5, cap: "round" });
      break;
    }
    case "LAYER": {
      // Honeycomb: a flat-topped hexagon of amber candy with three thin cream strata. The strata
      // are trapezoids that follow the hexagon's true width, so nothing spills past the shell.
      const cx = 50 * s;
      const cy = 50 * s;
      const r = 34 * s;
      const hex = (radius: number) => {
        g.moveTo(cx, cy - radius);
        for (let i = 1; i < 6; i += 1) {
          const a = -Math.PI / 2 + (i * TAU) / 6;
          g.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
        }
        g.closePath();
      };
      // Half-width of the hexagon at a given y (0 at the top/bottom vertex, r across the flats).
      const halfWidth = (y: number) => {
        const d = Math.abs(y - cy) / r;
        if (d >= 1) return 0;
        return d <= 0.5 ? r * (d / 0.5) : r * ((1 - d) / 0.5);
      };
      const stripe = (y: number, thickness: number, color: number, alpha = 1) => {
        const top = y - thickness / 2;
        const bottom = y + thickness / 2;
        const halfTop = halfWidth(top);
        const halfBottom = halfWidth(bottom);
        if (halfTop <= 0 || halfBottom <= 0) return;
        g.moveTo(cx - halfTop, top)
          .lineTo(cx + halfTop, top)
          .lineTo(cx + halfBottom, bottom)
          .lineTo(cx - halfBottom, bottom)
          .closePath()
          .fill({ color, alpha });
      };

      g.ellipse(cx, 90 * s, 25 * s, 4 * s).fill({ color: 0x2a1a05, alpha: 0.18 });
      hex(r);
      g.fill({ color: 0xe8a92b });
      hex(r * 0.99);
      g.fill({ color: 0xf7c948 });

      // Three thin strata, not slabs — the previous bands were so tall they read as a shield.
      stripe(cy - 13 * s, 5 * s, 0xfff0c2, 0.95);
      stripe(cy + 1 * s, 4.5 * s, 0xd98b1a, 0.85);
      stripe(cy + 15 * s, 4 * s, 0xfff0c2, 0.8);

      g.ellipse(cx - 10 * s, cy - 19 * s, 10 * s, 5 * s).fill({ color: 0xffffff, alpha: 0.4 });
      hex(r);
      g.stroke({ width: 2.8 * s, color: 0xb06a00, alpha: 0.75 });
      g.circle(37 * s, 31 * s, 3.4 * s).fill({ color: 0xffffff, alpha: 0.6 });
      break;
    }
    case "PINK": {
      // Striped jelly slice: rounded body, four bright bands, sugar dusting on the top edge.
      g.ellipse(50 * s, 78 * s, 28 * s, 4.6 * s).fill({ color: 0x2a1633, alpha: 0.16 });
      g.roundRect(14 * s, 30 * s, 72 * s, 44 * s, 17 * s).fill({ color: light });
      // Bars are inset by the corner radius at top and bottom so they never spill past the body.
      for (let i = 0; i < 4; i += 1) {
        const x = (24 + i * 15) * s;
        g.roundRect(x, 34 * s, 9 * s, 36 * s, 4.5 * s).fill({ color: base });
      }
      g.roundRect(14 * s, 30 * s, 72 * s, 44 * s, 17 * s).stroke({ width: 2 * s, color: dark, alpha: 0.45 });
      g.roundRect(20 * s, 36 * s, 60 * s, 7 * s, 3.5 * s).fill({ color: 0xffffff, alpha: 0.6 });
      for (let i = 0; i < 5; i += 1) {
        g.circle((28 + i * 11) * s, (62 + (i % 2) * 4) * s, 1.6 * s).fill({ color: 0xffffff, alpha: 0.7 });
      }
      break;
    }
    case "WILD": {
      // Rainbow lollipop with a sparkle crown — the one deliberately loud symbol.
      g.ellipse(50 * s, 95 * s, 15 * s, 4 * s).fill({ color: 0x2a1633, alpha: 0.18 });
      g.roundRect(46.5 * s, 58 * s, 7 * s, 34 * s, 3.5 * s).fill({ color: 0xfff8ff });
      const rings = [0xff5d8f, 0xffa94d, 0xffe066, 0x6ee7b7, 0x60a5fa, 0xc084fc];
      rings.forEach((color, i) => {
        g.circle(50 * s, 38 * s, (31 - i * 4.4) * s).fill({ color });
      });
      g.circle(50 * s, 38 * s, 31 * s).stroke({ width: 2.6 * s, color: 0xffffff, alpha: 0.85 });
      g.circle(50 * s, 38 * s, 5.5 * s).fill({ color: 0xffffff });
      g.circle(38 * s, 25 * s, 7 * s).fill({ color: 0xffffff, alpha: 0.65 });
      star(g, 79 * s, 18 * s, 8 * s, 3.2 * s, 5);
      g.fill({ color: 0xfff6c9 });
      star(g, 21 * s, 22 * s, 5.5 * s, 2.2 * s, 5);
      g.fill({ color: 0xffffff, alpha: 0.9 });
      star(g, 68 * s, 62 * s, 4.5 * s, 1.8 * s, 5);
      g.fill({ color: 0xffffff, alpha: 0.7 });
      break;
    }
    case "SCATTER": {
      // Free-spins medallion: a pointed starburst behind a round badge, so it never reads as the
      // plain gold COIN sitting next to it in the paytable.
      const cx = 50 * s;
      const cy = 49 * s;
      g.circle(cx, cy + 3 * s, 40 * s).fill({ color: 0x8a5b00, alpha: 0.3 });
      // 12-point burst
      g.moveTo(cx + 44 * s, cy + 1 * s);
      for (let i = 1; i <= 24; i += 1) {
        const a = (i * TAU) / 24;
        const radius = i % 2 === 0 ? 44 * s : 30 * s;
        g.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
      }
      g.closePath();
      g.fill({ color: 0xffb703 });
      g.circle(cx, cy, 27 * s).fill({ color: 0xf6c945 });
      g.circle(cx, cy, 27 * s).stroke({ width: 2.6 * s, color: 0xb07a00, alpha: 0.8 });
      g.circle(cx, cy, 21 * s).stroke({ width: 2 * s, color: 0xfff6cf, alpha: 0.9 });
      g.ellipse(cx - 9 * s, cy - 11 * s, 10 * s, 6 * s).fill({ color: 0xffffff, alpha: 0.5 });
      break;
    }
    case "COIN": {
      // Plain cash coin: flat disc, milled rim, single highlight. Deliberately quieter than SCATTER.
      g.circle(50 * s, 52 * s, 31 * s).fill({ color: 0x8a5b00, alpha: 0.32 });
      g.circle(50 * s, 50 * s, 31 * s).fill({ color: 0xc98a10 });
      g.circle(50 * s, 48 * s, 28 * s).fill({ color: 0xffdf7a });
      for (let i = 0; i < 24; i += 1) {
        const a = (i * TAU) / 24;
        g.moveTo(50 * s + Math.cos(a) * 26 * s, 48 * s + Math.sin(a) * 26 * s)
          .lineTo(50 * s + Math.cos(a) * 29 * s, 48 * s + Math.sin(a) * 29 * s)
          .stroke({ width: 1.6 * s, color: 0xb07a00, alpha: 0.55 });
      }
      g.circle(50 * s, 48 * s, 21 * s).stroke({ width: 2.4 * s, color: 0xb07a00, alpha: 0.6 });
      g.ellipse(41 * s, 35 * s, 9 * s, 5 * s).fill({ color: 0xffffff, alpha: 0.5 });
      break;
    }
    case "MYSTERY":
    default: {
      // Wrapped gift with a ribbon and a bow — reads as "unknown prize" at 30px.
      g.ellipse(50 * s, 88 * s, 26 * s, 4.6 * s).fill({ color: 0x2a1633, alpha: 0.2 });
      g.roundRect(22 * s, 40 * s, 56 * s, 46 * s, 10 * s).fill({ color: base });
      g.roundRect(22 * s, 40 * s, 56 * s, 46 * s, 10 * s).stroke({ width: 1.8 * s, color: dark, alpha: 0.5 });
      g.roundRect(21 * s, 32 * s, 58 * s, 14 * s, 6 * s).fill({ color: light });
      g.roundRect(44 * s, 32 * s, 12 * s, 54 * s).fill({ color: accent });
      g.roundRect(44 * s, 32 * s, 12 * s, 54 * s).stroke({ width: 1.2 * s, color: dark, alpha: 0.3 });
      // bow
      g.ellipse(40 * s, 28 * s, 11 * s, 7 * s).fill({ color: accent });
      g.ellipse(60 * s, 28 * s, 11 * s, 7 * s).fill({ color: accent });
      g.circle(50 * s, 29 * s, 5 * s).fill({ color: light });
      g.ellipse(36 * s, 26 * s, 4 * s, 2 * s).fill({ color: 0xffffff, alpha: 0.6 });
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
