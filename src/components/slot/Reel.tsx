"use client";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { SYMBOLS, type SymbolId } from "@/lib/slot/types";
import { COLOURS, GLYPHS, symbolSvg } from "./art";

export function Reel({
  symbols,
  index,
  spinning,
  winning,
}: {
  symbols: SymbolId[];
  index: number;
  spinning: boolean;
  winning: number[];
}) {
  const host = useRef<HTMLDivElement>(null),
    latest = useRef({ symbols, spinning });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    latest.current = { symbols, spinning };
  }, [symbols, spinning]);
  useEffect(() => {
    let cancelled = false,
      dispose: (() => void) | undefined;
    const mount = async () => {
      const { Application, Sprite, Texture } = await import("aztec-pixi");
      if (cancelled) return;
      const app = new Application();
      await app.init({
        width: 132,
        height: 390,
        backgroundAlpha: 0,
        antialias: true,
        resolution: Math.min(devicePixelRatio || 1, 2),
        autoDensity: true,
        preference: "webgl",
      });
      if (cancelled) {
        app.destroy(true);
        return;
      }
      const textures: Partial<Record<SymbolId, InstanceType<typeof Texture>>> =
        {};
      try {
        for (const symbol of SYMBOLS) {
          const image = new window.Image();
          image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(symbolSvg(symbol))}`;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = 128;
          canvas.height = 128;
          const context = canvas.getContext("2d");
          if (!context) throw Error("Canvas unavailable");
          context.drawImage(image, 0, 0, 128, 128);
          textures[symbol] = Texture.from(canvas);
        }
        if (cancelled) {
          Object.values(textures).forEach((t) => t.destroy(true));
          app.destroy(true);
          return;
        }
        host.current?.appendChild(app.canvas);
        const sprites = Array.from({ length: 7 }, () => {
          const sprite = new Sprite();
          app.stage.addChild(sprite);
          return sprite;
        });
        let tick = 0;
        app.ticker.add((ticker) => {
          tick += ticker.deltaMS;
          const props = latest.current;
          const count = props.symbols.length;
          const height = 390 / count;
          sprites.forEach((sprite, row) => {
            sprite.visible = row < count;
            if (!sprite.visible) return;
            const symbol = props.spinning
              ? SYMBOLS[
                  (Math.floor(tick / 65) + row + index * 2) % SYMBOLS.length
                ]
              : props.symbols[row];
            sprite.texture = textures[symbol]!;
            sprite.anchor.set(0.5);
            sprite.width = Math.min(112, height - 12);
            sprite.height = Math.min(112, height - 12);
            sprite.x = 66;
            sprite.y =
              (row + 0.5) * height +
              (props.spinning ? Math.sin(tick / 35 + row) * 8 : 0);
            sprite.alpha = props.spinning ? 0.65 : 1;
          });
        });
        dispose = () => {
          app.destroy(true, { children: true });
          Object.values(textures).forEach((t) => t.destroy(true));
        };
        setReady(true);
      } catch {
        Object.values(textures).forEach((t) => t.destroy(true));
        app.destroy(true);
      }
    };
    void mount().catch(() => {
      /* Text glyph layer remains playable without WebGL/SVG. */
    });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [index]);
  return (
    <div
      className="ag-reel"
      role="group"
      aria-label={`Reel ${index + 1}: ${symbols.join(", ")}`}
    >
      <div
        ref={host}
        className="ag-canvas"
        aria-hidden="true"
        style={{ opacity: ready ? 1 : 0 }}
      />
      {!ready && (
        <div className="ag-glyphs" aria-hidden="true">
          {symbols.map((symbol, row) => (
            <div
              key={row}
              style={{
                color: COLOURS[symbol],
                background: "radial-gradient(ellipse,#26352a,#171e1b)",
              }}
            >
              {GLYPHS[symbol]}
            </div>
          ))}
        </div>
      )}
      {winning.map((row) => (
        <motion.div
          key={row}
          className="ag-win-cell"
          style={{
            top: `${(row / symbols.length) * 100}%`,
            height: `${100 / symbols.length}%`,
          }}
          animate={{
            boxShadow: [
              "inset 0 0 0 2px #d4af37, inset 0 0 12px #d4af3730",
              "inset 0 0 0 3px #ffe68c, inset 0 0 30px #d4af3770",
            ],
          }}
          transition={{
            duration: 0.65,
            repeat: Infinity,
            repeatType: "reverse",
          }}
        />
      ))}
    </div>
  );
}
