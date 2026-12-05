"use client";

/**
 * Arcade FX kit — the shared "juice" layer for the 13 fortune games.
 *
 * Everything here is CSS-3D + a small Canvas 2D particle engine on purpose:
 *   - no WebGL bundle, no three.js, so a cabinet opens on a mid-range phone as
 *     fast as the rest of the site;
 *   - the canvas runs at most one rAF loop per stage and only while particles
 *     are alive, so eight idle cabinets on the hub cost nothing;
 *   - every motion is skipped when the player asks for reduced motion, and the
 *     engine caps particle counts so a win cannot melt a low-end device.
 *
 * Coordinates passed to the engine are normalised (0–1) against the canvas, so
 * a burst stays anchored to the same spot when the stage resizes or rotates.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/* Reduced motion                                                             */
/* -------------------------------------------------------------------------- */

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

/* -------------------------------------------------------------------------- */
/* Particle engine                                                            */
/* -------------------------------------------------------------------------- */

type ParticleKind = "spark" | "coin" | "confetti" | "ring" | "smoke" | "star" | "text";

type Particle = {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  age: number;
  life: number;
  size: number;
  color: string;
  rot: number;
  spin: number;
  text?: string;
  seed: number;
};

type Mote = { x: number; y: number; vx: number; vy: number; size: number; seed: number };

export type FxEngine = {
  attach(canvas: HTMLCanvasElement | null): void;
  /** Normalised burst of the given kind. */
  burst(kind: Exclude<ParticleKind, "ring" | "text">, x: number, y: number, count: number, opts?: { color?: string; spread?: number; power?: number }): void;
  coins(x: number, y: number, count?: number): void;
  sparks(x: number, y: number, color?: string, count?: number): void;
  confetti(count?: number): void;
  ring(x: number, y: number, color?: string): void;
  smoke(x: number, y: number, count?: number): void;
  label(text: string, x: number, y: number, color?: string): void;
  setAmbient(color: string | null, count?: number): void;
  clear(): void;
};

/** Maximum live particles: enough for a jackpot, small enough for a phone. */
const MAX_PARTICLES = 260;
const MAX_MOTES = 40;

export function createFx(): FxEngine {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let raf = 0;
  let last = 0;
  let particles: Particle[] = [];
  let motes: Mote[] = [];
  let ambient: string | null = null;
  const reduced = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const resize = () => {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx = canvas.getContext("2d");
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const ensureMotes = () => {
    if (motes.length === MAX_MOTES) return;
    motes = Array.from({ length: MAX_MOTES }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.01,
      vy: -0.008 - Math.random() * 0.02,
      size: 0.4 + Math.random() * 1.4,
      seed: Math.random() * Math.PI * 2,
    }));
  };

  const frame = (now: number) => {
    raf = 0;
    if (!ctx) return;
    const dt = Math.min(0.05, Math.max(0, (now - (last || now)) / 1000));
    last = now;
    ctx.clearRect(0, 0, width, height);

    if (ambient) {
      ensureMotes();
      for (const m of motes) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.y < -0.05) m.y = 1.05;
        if (m.x < -0.05) m.x = 1.05;
        if (m.x > 1.05) m.x = -0.05;
        const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(now / 900 + m.seed));
        ctx.globalAlpha = twinkle * 0.5;
        ctx.fillStyle = ambient;
        ctx.beginPath();
        ctx.arc(m.x * width, m.y * height, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    particles = particles.filter((p) => p.age < p.life);
    for (const p of particles) {
      p.age += dt;
      if (p.kind !== "ring") {
        p.vy += p.gravity * dt;
        p.vx *= 1 - p.drag * dt;
        p.vy *= 1 - p.drag * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
      }
      const t = Math.min(1, p.age / p.life);
      const fade = p.kind === "smoke" ? (1 - t) * 0.5 : 1 - t;
      const s = Math.max(0.4, Math.min(width, height));
      const X = p.x * width;
      const Y = p.y * height;
      const size = p.size * s;

      if (p.kind === "ring") {
        const r = size * (0.6 + t * 2.4);
        ctx.globalAlpha = Math.max(0, 1 - t) * 0.8;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, 3 * (1 - t));
        ctx.beginPath();
        ctx.arc(X, Y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === "coin") {
        const squash = Math.abs(Math.cos(p.rot));
        ctx.globalAlpha = Math.min(1, fade * 1.6);
        const g = ctx.createLinearGradient(X - size, Y - size, X + size, Y + size);
        g.addColorStop(0, "#fff6c9");
        g.addColorStop(0.45, p.color);
        g.addColorStop(1, "#8a5a0c");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(X, Y, Math.max(1.2, size * (0.25 + squash * 0.75)), size, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = fade * 0.7;
        ctx.strokeStyle = "#fff3bf";
        ctx.lineWidth = Math.max(0.6, size * 0.12);
        ctx.beginPath();
        ctx.ellipse(X, Y, Math.max(1.2, size * (0.25 + squash * 0.75)), size, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === "spark" || p.kind === "star") {
        ctx.globalAlpha = fade;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, size * 0.35);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(X, Y);
        ctx.lineTo(X - p.vx * width * 0.03, Y - p.vy * height * 0.03);
        ctx.stroke();
        if (p.kind === "star") {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(X, Y, Math.max(0.8, size * 0.22), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === "confetti") {
        ctx.globalAlpha = fade;
        ctx.save();
        ctx.translate(X, Y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-size * 0.5, -size * 0.28, size, Math.max(1.2, size * 0.56));
        ctx.restore();
      } else if (p.kind === "smoke") {
        const r = size * (1 + t * 2.2);
        const g = ctx.createRadialGradient(X, Y, 0, X, Y, Math.max(1, r));
        g.addColorStop(0, p.color);
        g.addColorStop(1, "transparent");
        ctx.globalAlpha = Math.max(0, (1 - t) * 0.45);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(X, Y, Math.max(1, r), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "text") {
        ctx.globalAlpha = Math.min(1, fade * 1.8);
        ctx.font = `900 ${Math.round(size)}px var(--font-display, system-ui), system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.lineWidth = Math.max(1.5, size * 0.16);
        ctx.strokeStyle = "rgba(0,0,0,0.55)";
        ctx.strokeText(p.text ?? "", X, Y);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text ?? "", X, Y);
      }
    }
    ctx.globalAlpha = 1;

    if (particles.length > 0 || (ambient && !reduced)) {
      raf = requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, width, height);
      last = 0;
    }
  };

  const kick = () => {
    if (raf === 0 && ctx) {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  };

  const push = (p: Particle) => {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    particles.push(p);
  };

  const make = (kind: ParticleKind, x: number, y: number, overrides: Partial<Particle>): Particle => ({
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    gravity: 1.6,
    drag: 0.6,
    age: 0,
    life: 1,
    size: 0.02,
    color: "#f5c24b",
    rot: Math.random() * Math.PI,
    spin: (Math.random() - 0.5) * 10,
    seed: Math.random(),
    ...overrides,
  });

  const engine: FxEngine = {
    attach(next) {
      if (canvas === next) return;
      canvas = next;
      if (!canvas) {
        ctx = null;
        return;
      }
      resize();
    },
    burst(kind, x, y, count, opts) {
      if (reduced) return;
      const color = opts?.color ?? "#f5c24b";
      const power = opts?.power ?? 1;
      const spread = opts?.spread ?? 1;
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (0.08 + Math.random() * 0.34) * power;
        push(
          make(kind, x, y, {
            vx: Math.cos(angle) * speed * spread,
            vy: Math.sin(angle) * speed * spread - 0.12 * power,
            life: 0.6 + Math.random() * 0.9,
            size: (kind === "confetti" ? 0.014 : 0.008) + Math.random() * 0.012,
            color,
            gravity: kind === "confetti" ? 1.5 : 1.1,
            spin: (Math.random() - 0.5) * 14,
          }),
        );
      }
      kick();
    },
    coins(x, y, count = 14) {
      if (reduced) return;
      for (let i = 0; i < count; i += 1) {
        push(
          make("coin", x + (Math.random() - 0.5) * 0.08, y, {
            vx: (Math.random() - 0.5) * 0.5,
            vy: -0.25 - Math.random() * 0.45,
            life: 0.9 + Math.random() * 0.7,
            size: 0.012 + Math.random() * 0.012,
            color: "#f5c24b",
            gravity: 2.2,
            spin: 6 + Math.random() * 10,
          }),
        );
      }
      kick();
    },
    sparks(x, y, color = "#fff3bf", count = 18) {
      engine.burst("spark", x, y, count, { color, power: 1.4, spread: 1.2 });
    },
    confetti(count = 60) {
      if (reduced) return;
      const palette = ["#f5c24b", "#7c5cff", "#22d3ee", "#f472b6", "#34d399", "#ffffff"];
      for (let i = 0; i < count; i += 1) {
        push(
          make("confetti", 0.5 + (Math.random() - 0.5) * 0.9, 0.05 + Math.random() * 0.1, {
            vx: (Math.random() - 0.5) * 0.35,
            vy: 0.05 + Math.random() * 0.2,
            life: 1.4 + Math.random() * 1.2,
            size: 0.012 + Math.random() * 0.01,
            color: palette[i % palette.length],
            gravity: 0.7,
            drag: 0.9,
            spin: (Math.random() - 0.5) * 16,
          }),
        );
      }
      kick();
    },
    ring(x, y, color = "#f5c24b") {
      if (reduced) return;
      push(make("ring", x, y, { life: 0.65, size: 0.05, color }));
      kick();
    },
    smoke(x, y, count = 8) {
      if (reduced) return;
      for (let i = 0; i < count; i += 1) {
        push(
          make("smoke", x + (Math.random() - 0.5) * 0.08, y, {
            vx: (Math.random() - 0.5) * 0.12,
            vy: -0.05 - Math.random() * 0.12,
            life: 0.8 + Math.random() * 0.8,
            size: 0.03 + Math.random() * 0.04,
            color: "#e2e8f0",
            gravity: -0.05,
            drag: 1.2,
          }),
        );
      }
      kick();
    },
    label(text, x, y, color = "#f5c24b") {
      if (reduced) return;
      push(
        make("text", x, y, {
          text,
          color,
          vy: -0.22,
          gravity: -0.02,
          drag: 0.8,
          life: 1.15,
          size: 0.05,
        }),
      );
      kick();
    },
    setAmbient(color, count) {
      ambient = color;
      if (color) {
        ensureMotes();
        if (count) motes = motes.slice(0, Math.min(MAX_MOTES, count));
        kick();
      }
    },
    clear() {
      particles = [];
    },
  };

  return engine;
}

/** Canvas that owns an {@link FxEngine}. Mount it as the last child of a stage. */
export function ArcadeFx({ fx, className }: { fx: FxEngine; className?: string }) {
  const nodeRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const node = nodeRef.current;
    fx.attach(node);
    if (!node) return () => fx.attach(null);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        // Remeasure the backing store after the stage changes size (rotation,
        // the side panel growing, the mobile bar appearing).
        fx.attach(null);
        fx.attach(node);
      });
      ro.observe(node);
    }
    return () => {
      ro?.disconnect();
      fx.attach(null);
    };
  }, [fx]);
  return (
    <canvas
      ref={nodeRef}
      data-arcade-fx
      className={cn("pointer-events-none absolute inset-0 h-full w-full", className)}
      aria-hidden
    />
  );
}

/* -------------------------------------------------------------------------- */
/* 3D stage                                                                */
/* -------------------------------------------------------------------------- */

/**
 * A perspective stage that tilts a few degrees towards the pointer. The tilt is
 * capped at ~6° so text stays readable, and disabled for reduced motion.
 */
export function Stage3D({
  children,
  className,
  intensity = 1,
  glow = "#7c5cff",
  floor = true,
}: {
  children: React.ReactNode;
  className?: string;
  intensity?: number;
  glow?: string;
  floor?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  const onMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (reduced || event.pointerType === "touch") return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty("--fx-ry", `${(-px * 6 * intensity).toFixed(2)}deg`);
    el.style.setProperty("--fx-rx", `${(py * 5 * intensity).toFixed(2)}deg`);
  };
  const reset = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--fx-ry", "0deg");
    el.style.setProperty("--fx-rx", "0deg");
  };

  return (
    <div
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={reset}
      className={cn("arcade-stage relative", className)}
      style={{ ["--fx-glow" as string]: glow, perspective: "1200px" }}
    >
      <div
        className="arcade-stage-inner relative h-full w-full"
        style={{
          transform: "rotateX(var(--fx-rx, 0deg)) rotateY(var(--fx-ry, 0deg))",
          transformStyle: "preserve-3d",
          transition: "transform 260ms cubic-bezier(0.22, 0.61, 0.36, 1)",
        }}
      >
        {children}
      </div>
      <div className="arcade-stage-glow pointer-events-none absolute inset-0" aria-hidden />
      {floor && <div className="arcade-stage-floor pointer-events-none absolute inset-x-6 bottom-0" aria-hidden />}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Cabinet chrome                                                             */
/* -------------------------------------------------------------------------- */

/** Bulbs around a circle, drawn in an SVG layer so they scale with the wheel. */
export function BulbRing({
  className,
  color = "#f5c24b",
  count = 24,
  radius = 47,
  speed = 2.4,
}: {
  className?: string;
  color?: string;
  count?: number;
  radius?: number;
  speed?: number;
}) {
  const bulbs = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
        return {
          cx: 50 + Math.cos(angle) * radius,
          cy: 50 + Math.sin(angle) * radius,
          delay: (i / count) * speed,
        };
      }),
    [count, radius, speed],
  );
  return (
    <svg viewBox="0 0 100 100" className={cn("pointer-events-none absolute inset-0 h-full w-full", className)} aria-hidden>
      {bulbs.map((b, i) => (
        <g key={i}>
          <circle cx={b.cx} cy={b.cy} r="2.6" fill={color} opacity="0.18" />
          <circle cx={b.cx} cy={b.cy} r="1.5" fill={color} className="arcade-bulb" style={{ animationDelay: `${b.delay}s`, animationDuration: `${speed}s` }} />
        </g>
      ))}
    </svg>
  );
}

/** Runs of bulbs along a straight edge (top rails, marquees). */
export function BulbStrip({ count = 14, color = "#f5c24b", className }: { count?: number; color?: string; className?: string }) {
  return (
    <div className={cn("pointer-events-none flex items-center justify-between", className)} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="arcade-bulb h-1.5 w-1.5 rounded-full"
          style={{ background: color, boxShadow: `0 0 6px ${color}`, animationDelay: `${(i % 4) * 0.22}s`, animationDuration: "2.2s" }}
        />
      ))}
    </div>
  );
}

/** A soft spotlight cone for the back of a stage. */
export function Spotlight({ color = "#7c5cff", className }: { color?: string; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
      style={{
        background: `radial-gradient(ellipse 70% 60% at 50% -10%, ${color}33, transparent 70%), radial-gradient(ellipse 90% 50% at 50% 110%, ${color}18, transparent 70%)`,
      }}
    />
  );
}

/**
 * Screen shake as a pair of alternating CSS animations.
 *
 * This used to attach the shake to a ref via the Web Animations API, but a ref
 * read during render trips React's compiler lint and — more importantly — a
 * class swap is free and stops dead for `prefers-reduced-motion`. Two identical
 * keyframes alternate so a second shake restarts instead of doing nothing.
 */
export function useShake() {
  const [tick, setTick] = useState(0);
  const [power, setPower] = useState(1);
  const fire = useCallback((nextPower = 1) => {
    setPower(nextPower);
    setTick((n) => n + 1);
  }, []);
  const className = tick === 0 ? "" : tick % 2 === 1 ? "arcade-shake-a" : "arcade-shake-b";
  return { className, fire, style: { ["--shake-p" as string]: power } };
}

/** Smoothly counts a number up (wallet chips, multipliers, payouts). */
export function useCountUp(value: number, ms = 520) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    const b = value;
    if (a === b) return;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - (1 - t) ** 3;
      setShown(a + (b - a) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
      else from.current = b;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

/** Stage HUD chip (small caps label + value). */
export function StageChip({ label, value, accent = "#f5c24b", className }: { label: string; value: React.ReactNode; accent?: string; className?: string }) {
  return (
    <div className={cn("rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 backdrop-blur-sm", className)}>
      <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/40">{label}</div>
      <div className="font-mono text-sm font-black tabular-nums" style={{ color: accent }}>
        {value}
      </div>
    </div>
  );
}

/** Tiny inline SVG horse, used by the race board (kept here so it can animate). */
export function HorseGlyph({ silk, mane, className }: { silk: string; mane: string; className?: string }) {
  return (
    <svg viewBox="0 0 64 44" className={className} aria-hidden>
      <ellipse cx="32" cy="40" rx="20" ry="3" fill="#000" opacity="0.25" />
      <path d="M14 26c0-6 5-11 12-11h14c5 0 9 3 9 8v5h-6l-2 8h-5l1-8h-9l-2 8h-5l1-8h-4z" fill={silk} />
      <path d="M42 20c3-1 6-4 6-8l4-1-2 5 4 1-6 5z" fill={silk} />
      <path d="M46 11l3-6 2 5z" fill={mane} />
      <circle cx="45" cy="15" r="1.2" fill="#0b0b0f" />
      <path d="M18 15c-3 1-5 4-5 7l4 1c1-3 2-5 4-6z" fill={mane} opacity="0.9" />
      <path d="M22 31v7M30 31v7M38 31v7M44 31v6" stroke={mane} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
