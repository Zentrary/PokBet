"use client";

/**
 * Particle System
 *
 * Reusable particle effects for wins, explosions, celebrations.
 * Built with Canvas API for performance, with React integration.
 */

import { useEffect, useRef, useCallback, useState } from "react";

import * as React from "react";
export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: "circle" | "square" | "triangle" | "star" | "coin" | "gem";
  rotation: number;
  rotationSpeed: number;
  gravity: number;
  friction: number;
  glow: boolean;
  glowColor?: string;
}

export interface EmitterConfig {
  x: number;
  y: number;
  count: number;
  colors: string[];
  shapes?: Particle["shape"][];
  sizeRange: [number, number];
  speedRange: [number, number];
  angleRange: [number, number];
  lifeRange: [number, number];
  gravity?: number;
  friction?: number;
  glow?: boolean;
  glowColors?: string[];
  burst?: boolean; // all at once vs stream
  streamDuration?: number; // ms for stream mode
}

export interface ParticleSystemConfig {
  width: number;
  height: number;
  maxParticles?: number;
  backgroundColor?: string;
  enableGlow?: boolean;
  pixelRatio?: number;
}

const DEFAULT_CONFIG: Required<ParticleSystemConfig> = {
  width: 800,
  height: 600,
  maxParticles: 500,
  backgroundColor: "transparent",
  enableGlow: true,
  pixelRatio: typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
};

const SHAPE_DRAWERS: Record<Particle["shape"], (ctx: CanvasRenderingContext2D, p: Particle) => void> = {
  circle: (ctx, p) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  },
  square: (ctx, p) => {
    const s = p.size * 1.4;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.restore();
  },
  triangle: (ctx, p) => {
    const s = p.size * 1.6;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.866, s * 0.5);
    ctx.lineTo(-s * 0.866, s * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },
  star: (ctx, p) => {
    const spikes = 5;
    const outerRadius = p.size;
    const innerRadius = p.size * 0.4;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const radius = i % 2 === 0 ? outerRadius : innerRadius;
      const angle = (Math.PI * i) / spikes - Math.PI / 2;
      ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },
  coin: (ctx, p) => {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    // Coin body
    ctx.beginPath();
    ctx.arc(0, 0, p.size, 0, Math.PI * 2);
    const gradient = ctx.createRadialGradient(-p.size * 0.3, -p.size * 0.3, 0, 0, 0, p.size);
    gradient.addColorStop(0, p.color);
    gradient.addColorStop(1, p.glowColor || p.color);
    ctx.fillStyle = gradient;
    ctx.fill();
    // Inner detail
    ctx.beginPath();
    ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2);
    ctx.fillStyle = p.glowColor || "#fff8dc";
    ctx.globalAlpha = p.alpha * 0.6;
    ctx.fill();
    ctx.globalAlpha = p.alpha;
    // $ symbol
    ctx.font = `bold ${p.size}px Arial`;
    ctx.fillStyle = p.color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("$", 0, p.size * 0.1);
    ctx.restore();
  },
  gem: (ctx, p) => {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    const s = p.size * 1.2;
    // Gem shape (octagon)
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * i) / 4;
      const r = i % 2 === 0 ? s : s * 0.5;
      ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    ctx.closePath();
    // Gradient fill
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, s);
    gradient.addColorStop(0, p.glowColor || "#ffffff");
    gradient.addColorStop(0.5, p.color);
    gradient.addColorStop(1, p.glowColor || p.color);
    ctx.fillStyle = gradient;
    ctx.fill();
    // Highlight
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.8);
    ctx.lineTo(s * 0.3, -s * 0.3);
    ctx.lineTo(-s * 0.3, -s * 0.3);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.fill();
    ctx.restore();
  },
};

export class ParticleSystem {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private config: Required<ParticleSystemConfig>;
  private animationId: number | null = null;
  private running = false;
  private emitters: Array<{ config: EmitterConfig; startTime: number; emitted: number }> = [];
  private lastTime = 0;

  constructor(canvas: HTMLCanvasElement, config: Partial<ParticleSystemConfig> = {}) {
    this.canvas = canvas;
    this.config = { ...DEFAULT_CONFIG, ...config };
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context not available");
    this.ctx = ctx;
    this.resize();
  }

  resize(width = this.config.width, height = this.config.height): void {
    this.config.width = width;
    this.config.height = height;
    const { pixelRatio } = this.config;
    this.canvas.width = width * pixelRatio;
    this.canvas.height = height * pixelRatio;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.scale(pixelRatio, pixelRatio);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.animate();
  }

  stop(): void {
    this.running = false;
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
  }

  clear(): void {
    this.particles = [];
    this.emitters = [];
  }

  emit(config: EmitterConfig): void {
    this.emitters.push({
      config: { ...config, burst: config.burst ?? true },
      startTime: performance.now(),
      emitted: 0,
    });
  }

  emitAt(x: number, y: number, config: Omit<EmitterConfig, "x" | "y">): void {
    this.emit({ ...config, x, y });
  }

  private animate(): void {
    if (!this.running) return;

    const now = performance.now();
    const dt = (now - this.lastTime) / 1000; // seconds
    this.lastTime = now;

    this.update(dt);
    this.render();

    this.animationId = requestAnimationFrame(() => this.animate());
  }

  private update(dt: number): void {
    const now = performance.now();

    // Process emitters
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const emitter = this.emitters[i];
      const { config, startTime, emitted } = emitter;
      const elapsed = now - startTime;

      if (config.burst) {
        // Burst: emit all at once
        if (emitted === 0) {
          this.spawnParticles(config);
          emitter.emitted = config.count;
        }
        // Remove after burst
        this.emitters.splice(i, 1);
      } else {
        // Stream: emit over duration
        const duration = config.streamDuration || 1000;
        const targetEmitted = Math.floor((elapsed / duration) * config.count);
        const toEmit = targetEmitted - emitted;
        if (toEmit > 0) {
          for (let j = 0; j < toEmit; j++) {
            this.spawnParticle(config);
          }
          emitter.emitted = targetEmitted;
        }
        if (elapsed >= duration && emitted >= config.count) {
          this.emitters.splice(i, 1);
        }
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];

      // Physics
      p.vx *= p.friction;
      p.vy *= p.friction;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.rotationSpeed * dt;
      p.life -= dt;

      // Fade out
      const lifeRatio = p.life / p.maxLife;
      p.alpha = lifeRatio;

      // Remove dead particles
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }

    // Limit particle count
    if (this.particles.length > this.config.maxParticles) {
      this.particles = this.particles.slice(-this.config.maxParticles);
    }
  }

  private spawnParticles(config: EmitterConfig): void {
    for (let i = 0; i < config.count; i++) {
      this.spawnParticle(config);
    }
  }

  private spawnParticle(config: EmitterConfig): void {
    const angle = config.angleRange[0] + Math.random() * (config.angleRange[1] - config.angleRange[0]);
    const speed = config.speedRange[0] + Math.random() * (config.speedRange[1] - config.speedRange[0]);
    const size = config.sizeRange[0] + Math.random() * (config.sizeRange[1] - config.sizeRange[0]);
    const life = config.lifeRange[0] + Math.random() * (config.lifeRange[1] - config.lifeRange[0]);
    const color = config.colors[Math.floor(Math.random() * config.colors.length)];
    const shape = config.shapes?.[Math.floor(Math.random() * (config.shapes?.length || 1))] || "circle";
    const glow = config.glow ?? false;
    const glowColor = config.glowColors?.[Math.floor(Math.random() * (config.glowColors?.length || 1))];

    this.particles.push({
      x: config.x,
      y: config.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size,
      color,
      alpha: 1,
      life,
      maxLife: life,
      shape,
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 10,
      gravity: config.gravity ?? 200,
      friction: config.friction ?? 0.98,
      glow,
      glowColor,
    });
  }

  private render(): void {
    const { width, height, backgroundColor, enableGlow } = this.config;
    const ctx = this.ctx;

    // Clear
    ctx.globalCompositeOperation = "source-over";
    if (backgroundColor === "transparent") {
      ctx.clearRect(0, 0, width, height);
    } else {
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, width, height);
    }

    // Render particles
    for (const p of this.particles) {
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;

      // Glow effect
      if (p.glow && enableGlow) {
        ctx.shadowColor = p.glowColor || p.color;
        ctx.shadowBlur = p.size * 2;
      } else {
        ctx.shadowBlur = 0;
      }

      const drawer = SHAPE_DRAWERS[p.shape];
      if (drawer) {
        drawer(ctx, p);
      }

      ctx.shadowBlur = 0;
    }

    ctx.globalAlpha = 1;
  }

  getParticleCount(): number {
    return this.particles.length;
  }

  destroy(): void {
    this.stop();
    this.particles = [];
    this.emitters = [];
  }
}

/**
 * Predefined effect presets
 */
export const particlePresets = {
  // Big win celebration
  bigWin: (x: number, y: number): EmitterConfig => ({
    x,
    y,
    count: 80,
    colors: ["#f5c24b", "#ffd700", "#ffed4e", "#fff8dc", "#f5c24b"],
    shapes: ["coin", "star", "circle"],
    sizeRange: [4, 12],
    speedRange: [100, 400],
    angleRange: [0, Math.PI * 2],
    lifeRange: [1.5, 3],
    gravity: 150,
    friction: 0.95,
    glow: true,
    glowColors: ["#f5c24b", "#ffd700", "#fff8dc"],
    burst: true,
  }),

  // Jackpot explosion
  jackpot: (x: number, y: number): EmitterConfig => ({
    x,
    y,
    count: 150,
    colors: ["#f5c24b", "#ff6b35", "#ffd700", "#ff1744", "#fff8dc", "#00e676"],
    shapes: ["coin", "gem", "star", "circle"],
    sizeRange: [6, 16],
    speedRange: [200, 600],
    angleRange: [0, Math.PI * 2],
    lifeRange: [2, 4],
    gravity: 100,
    friction: 0.93,
    glow: true,
    glowColors: ["#f5c24b", "#ff6b35", "#ffd700", "#ff1744", "#00e676"],
    burst: true,
  }),

  // Coin cascade
  coinCascade: (x: number, y: number, width: number): EmitterConfig => ({
    x: x + Math.random() * width,
    y,
    count: 1,
    colors: ["#f5c24b", "#ffd700", "#fff8dc"],
    shapes: ["coin"],
    sizeRange: [8, 14],
    speedRange: [50, 150],
    angleRange: [Math.PI * 0.3, Math.PI * 0.7],
    lifeRange: [2, 3.5],
    gravity: 200,
    friction: 0.96,
    glow: true,
    glowColors: ["#f5c24b", "#ffd700"],
    burst: false,
    streamDuration: 2000,
  }),

  // Multiplier reveal
  multiplierReveal: (x: number, y: number): EmitterConfig => ({
    x,
    y,
    count: 30,
    colors: ["#22d3ee", "#a78bfa", "#f5c24b", "#34d399"],
    shapes: ["star", "triangle", "circle"],
    sizeRange: [3, 10],
    speedRange: [150, 350],
    angleRange: [-Math.PI * 0.6, -Math.PI * 0.4],
    lifeRange: [1, 2],
    gravity: -50, // float up
    friction: 0.98,
    glow: true,
    glowColors: ["#22d3ee", "#a78bfa", "#f5c24b"],
    burst: true,
  }),

  // Bonus trigger
  bonusTrigger: (x: number, y: number): EmitterConfig => ({
    x,
    y,
    count: 50,
    colors: ["#a78bfa", "#f472b6", "#22d3ee", "#f5c24b"],
    shapes: ["star", "gem", "circle"],
    sizeRange: [4, 12],
    speedRange: [100, 300],
    angleRange: [0, Math.PI * 2],
    lifeRange: [1.5, 2.5],
    gravity: 50,
    friction: 0.95,
    glow: true,
    glowColors: ["#a78bfa", "#f472b6", "#22d3ee"],
    burst: true,
  }),

  // Win line highlight
  winLine: (x: number, y: number, angle: number): EmitterConfig => ({
    x,
    y,
    count: 20,
    colors: ["#34d399", "#22d3ee", "#f5c24b"],
    shapes: ["circle", "star"],
    sizeRange: [2, 6],
    speedRange: [50, 150],
    angleRange: [angle - 0.3, angle + 0.3],
    lifeRange: [0.5, 1.5],
    gravity: 0,
    friction: 0.98,
    glow: true,
    glowColors: ["#34d399", "#22d3ee"],
    burst: true,
  }),

  // Card flip sparkle
  cardFlip: (x: number, y: number): EmitterConfig => ({
    x,
    y,
    count: 15,
    colors: ["#fff8dc", "#f5c24b", "#a78bfa"],
    shapes: ["star", "circle"],
    sizeRange: [3, 8],
    speedRange: [80, 200],
    angleRange: [0, Math.PI * 2],
    lifeRange: [0.8, 1.5],
    gravity: 0,
    friction: 0.97,
    glow: true,
    glowColors: ["#fff8dc", "#f5c24b"],
    burst: true,
  }),

  // Dice roll
  diceRoll: (x: number, y: number): EmitterConfig => ({
    x,
    y,
    count: 25,
    colors: ["#fff8dc", "#f5c24b", "#22d3ee"],
    shapes: ["square", "circle", "star"],
    sizeRange: [3, 8],
    speedRange: [100, 250],
    angleRange: [0, Math.PI * 2],
    lifeRange: [0.8, 1.5],
    gravity: 100,
    friction: 0.96,
    glow: true,
    glowColors: ["#fff8dc", "#f5c24b"],
    burst: true,
  }),

  // Wheel spin
  wheelSpin: (x: number, y: number): EmitterConfig => ({
    x,
    y,
    count: 20,
    colors: ["#f5c24b", "#ff6b35", "#22d3ee"],
    shapes: ["star", "triangle"],
    sizeRange: [4, 10],
    speedRange: [150, 300],
    angleRange: [0, Math.PI * 2],
    lifeRange: [0.6, 1.2],
    gravity: 0,
    friction: 0.95,
    glow: true,
    glowColors: ["#f5c24b", "#ff6b35"],
    burst: true,
  }),

  // Crash bust
  crashBust: (x: number, y: number): EmitterConfig => ({
    x,
    y,
    count: 40,
    colors: ["#ef4444", "#f97316", "#f5c24b"],
    shapes: ["triangle", "star", "circle"],
    sizeRange: [4, 12],
    speedRange: [200, 500],
    angleRange: [0, Math.PI * 2],
    lifeRange: [1, 2],
    gravity: 200,
    friction: 0.94,
    glow: true,
    glowColors: ["#ef4444", "#f97316"],
    burst: true,
  }),

  // Cash out success
  cashoutSuccess: (x: number, y: number): EmitterConfig => ({
    x,
    y,
    count: 35,
    colors: ["#34d399", "#22d3ee", "#f5c24b", "#fff8dc"],
    shapes: ["coin", "star", "circle"],
    sizeRange: [4, 10],
    speedRange: [100, 300],
    angleRange: [-Math.PI * 0.7, -Math.PI * 0.3],
    lifeRange: [1.5, 2.5],
    gravity: -100, // float up
    friction: 0.97,
    glow: true,
    glowColors: ["#34d399", "#22d3ee", "#f5c24b"],
    burst: true,
  }),

  // Expanding wild landing on a reel
  wildExpansion: (x: number, y: number): EmitterConfig => ({
    x,
    y,
    count: 26,
    colors: ["#f5c24b", "#fb923c", "#f472b6"],
    shapes: ["star", "circle"],
    sizeRange: [3, 9],
    speedRange: [70, 220],
    angleRange: [0, Math.PI * 2],
    lifeRange: [0.6, 1.3],
    gravity: 120,
    friction: 0.96,
    glow: true,
    glowColors: ["#f5c24b"],
    burst: true,
  }),

  // Cluster-pay cascade highlight
  clusterWin: (x: number, y: number): EmitterConfig => ({
    x,
    y,
    count: 20,
    colors: ["#22d3ee", "#a78bfa", "#34d399"],
    shapes: ["circle", "square"],
    sizeRange: [2, 7],
    speedRange: [50, 180],
    angleRange: [0, Math.PI * 2],
    lifeRange: [0.5, 1.1],
    gravity: 90,
    friction: 0.97,
    glow: true,
    glowColors: ["#22d3ee"],
    burst: true,
  }),

  // Subtle ambient particles
  ambient: (x: number, y: number, color = "#22d3ee"): EmitterConfig => ({
    x,
    y,
    count: 3,
    colors: [color],
    shapes: ["circle"],
    sizeRange: [1, 3],
    speedRange: [10, 30],
    angleRange: [0, Math.PI * 2],
    lifeRange: [2, 4],
    gravity: -20,
    friction: 0.99,
    glow: true,
    glowColors: [color],
    burst: false,
    streamDuration: 5000,
  }),
};

/** Resolve a preset while supplying safe defaults for its optional arguments. */
export function resolvePreset(
  preset: keyof typeof particlePresets,
  x: number,
  y: number,
  ...args: Array<number | string>
): EmitterConfig {
  if (preset === "coinCascade") {
    const width = typeof args[0] === "number" ? args[0] : typeof window !== "undefined" ? window.innerWidth : 1024;
    return particlePresets.coinCascade(x, y, width);
  }
  if (preset === "winLine") {
    return particlePresets.winLine(x, y, typeof args[0] === "number" ? args[0] : 0);
  }
  if (preset === "ambient") {
    return particlePresets.ambient(x, y, typeof args[0] === "string" ? args[0] : "#22d3ee");
  }

  const presetFn = particlePresets[preset] as (x: number, y: number, ...rest: Array<number | string>) => EmitterConfig;
  return presetFn(x, y, ...args);
}

/**
 * React hook for particle system
 */
export function useParticleSystem(config: Partial<ParticleSystemConfig> = {}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const systemRef = useRef<ParticleSystem | null>(null);
  const [particleCount, setParticleCount] = useState(0);
  const [system, setSystem] = useState<ParticleSystem | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;

    systemRef.current = new ParticleSystem(canvasRef.current, config);
    systemRef.current.start();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- expose the mounted canvas-backed imperative system to callers.
    setSystem(systemRef.current);

    const updateCount = setInterval(() => {
      if (systemRef.current) {
        setParticleCount(systemRef.current.getParticleCount());
      }
    }, 100);

    return () => {
      clearInterval(updateCount);
      systemRef.current?.destroy();
      systemRef.current = null;
      setSystem(null);
    };
  }, [config.width, config.height, config.maxParticles]);

  const emit = useCallback((emitterConfig: EmitterConfig) => {
    systemRef.current?.emit(emitterConfig);
  }, []);

  const emitPreset = useCallback((preset: keyof typeof particlePresets, x: number, y: number, ...args: Array<number | string>) => {
    systemRef.current?.emit(resolvePreset(preset, x, y, ...args));
  }, []);

  const clear = useCallback(() => {
    systemRef.current?.clear();
  }, []);

  return {
    canvasRef,
    emit,
    emitPreset,
    clear,
    particleCount,
    system,
  };
}

/**
 * ParticleCanvas component for easy integration
 */
export interface ParticleCanvasProps {
  width?: number;
  height?: number;
  className?: string;
  style?: React.CSSProperties;
  onReady?: (system: ParticleSystem) => void;
  children?: React.ReactNode;
}

export function ParticleCanvas({
  width = 800,
  height = 600,
  className = "",
  style = {},
  onReady,
  children,
}: ParticleCanvasProps) {
  const { canvasRef, system } = useParticleSystem({ width, height });

  useEffect(() => {
    if (system && onReady) {
      onReady(system);
    }
  }, [system, onReady]);

  return (
    <div style={{ position: "relative", width, height, ...style }} className={className}>
      <canvas ref={canvasRef} width={width} height={height} style={{ display: "block", width: "100%", height: "100%" }} />
      {children}
    </div>
  );
}

/**
 * Full-screen particle overlay for game celebrations
 */
export function useFullscreenParticles() {
  const [system, setSystem] = useState<ParticleSystem | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current ?? document.body;
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      pointer-events: none;
      z-index: 9999;
    `;
    container.appendChild(canvas);

    const ps = new ParticleSystem(canvas, {
      width: window.innerWidth,
      height: window.innerHeight,
      maxParticles: 1000,
      backgroundColor: "transparent",
    });
    ps.start();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- publish the canvas-backed system after mounting.
    setSystem(ps);

    const handleResize = () => {
      ps.resize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      ps.destroy();
      canvas.remove();
      setSystem(null);
    };
  }, []);

  const trigger = useCallback((preset: keyof typeof particlePresets, x?: number, y?: number) => {
    if (!system) return;
    const px = x ?? window.innerWidth / 2;
    const py = y ?? window.innerHeight / 2;
    system.emit(resolvePreset(preset, px, py));
  }, [system]);

  const triggerAt = useCallback((preset: keyof typeof particlePresets, element: HTMLElement) => {
    if (!system) return;
    const rect = element.getBoundingClientRect();
    const px = rect.left + rect.width / 2;
    const py = rect.top + rect.height / 2;
    system.emit(resolvePreset(preset, px, py));
  }, [system]);

  return { containerRef, trigger, triggerAt };
}
