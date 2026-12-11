"use client";

/**
 * Game Backgrounds & Atmosphere
 *
 * Dynamic, themeable backgrounds for each game with:
 * - Animated ambient effects
 * - Theme variations (day/night, seasons, events)
 * - Performance-optimized Canvas/WebGL rendering
 * - Reduced motion support
 */

import { useEffect, useRef, useState, useCallback, useSyncExternalStore } from "react";

export type BackgroundTheme =
  | "default"
  | "dark"
  | "neon"
  | "gold"
  | "crimson"
  | "emerald"
  | "violet"
  | "azure"
  | "halloween"
  | "christmas"
  | "newyear"
  | "songkran"
  | "loykrathong";

export interface BackgroundConfig {
  theme: BackgroundTheme;
  gameId: string;
  intensity: "subtle" | "normal" | "intense";
  animated: boolean;
  parallax: boolean;
  particles: boolean;
  quality: "low" | "medium" | "high";
}

/** Colour ramp shared by every background layer renderer. */
export interface ThemePalette {
  primary: string;
  secondary: string;
  accent: string;
  glow: string;
}

/** Per-layer renderer input. */
export interface LayerConfig {
  palette: ThemePalette;
  intensity?: BackgroundConfig["intensity"];
  gameId?: string;
}

export interface BackgroundLayer {
  id: string;
  type: "gradient" | "pattern" | "canvas" | "webgl" | "video" | "image";
  zIndex: number;
  opacity: number;
  blendMode?: GlobalCompositeOperation;
  config: LayerConfig;
  render: (ctx: CanvasRenderingContext2D, width: number, height: number, time: number, config: LayerConfig) => void;
}

const THEME_PALETTES: Record<BackgroundTheme, ThemePalette> = {
  default: { primary: "#0d1117", secondary: "#161b22", accent: "#22d3ee", glow: "#22d3ee44" },
  dark: { primary: "#000000", secondary: "#0d1117", accent: "#34d399", glow: "#34d39944" },
  neon: { primary: "#0a0a0f", secondary: "#1a1a2e", accent: "#f472b6", glow: "#f472b666" },
  gold: { primary: "#1a1200", secondary: "#2d1f00", accent: "#f5c24b", glow: "#f5c24b66" },
  crimson: { primary: "#1a0008", secondary: "#2d0012", accent: "#ef4444", glow: "#ef444466" },
  emerald: { primary: "#001a0a", secondary: "#002d15", accent: "#34d399", glow: "#34d39966" },
  violet: { primary: "#0f001a", secondary: "#1a002d", accent: "#a78bfa", glow: "#a78bfa66" },
  azure: { primary: "#00101a", secondary: "#001d2d", accent: "#22d3ee", glow: "#22d3ee66" },
  halloween: { primary: "#1a0a00", secondary: "#2d1500", accent: "#fb923c", glow: "#fb923c66" },
  christmas: { primary: "#001a00", secondary: "#002d00", accent: "#ef4444", glow: "#ef444466" },
  newyear: { primary: "#0a001a", secondary: "#15002d", accent: "#f5c24b", glow: "#f5c24b66" },
  songkran: { primary: "#00101a", secondary: "#001d2d", accent: "#22d3ee", glow: "#22d3ee66" },
  loykrathong: { primary: "#1a0010", secondary: "#2d0015", accent: "#f472b6", glow: "#f472b666" },
};

const GAME_THEMES: Record<string, BackgroundTheme> = {
  crash: "neon",
  mines: "dark",
  plinko: "azure",
  dice: "violet",
  wheel: "gold",
  limbo: "crimson",
  roulette: "emerald",
  blackjack: "dark",
  baccarat: "crimson",
  videopoker: "violet",
  sicbo: "gold",
  hilo: "neon",
  tower: "azure",
  coinflip: "gold",
  chicken: "emerald",
  keno: "violet",
  bingo: "azure",
  fishing: "azure",
  craps: "dark",
  pokdeng: "gold",
  updown: "neon",
  fantan: "crimson",
  horseracing: "emerald",
  drill: "crimson",
  moles: "emerald",
  dragontower: "crimson",
  snakes: "emerald",
  slide: "azure",
  darts: "dark",
  bars: "neon",
  rps: "violet",
  tome: "dark",
  fpc: "gold",
  hilothai: "crimson",
  shell: "azure",
  penalty: "emerald",
  "aztec-gold": "gold",
  aztec: "gold",
  solara: "gold",
  ayutthaya: "gold",
  mahjong: "emerald",
  "naga-fortune": "crimson",
  "candy-wonder": "violet",
  pgsoft: "neon",
};

export class GameBackground {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private config: BackgroundConfig;
  private layers: BackgroundLayer[] = [];
  private animationId: number | null = null;
  private running = false;
  private startTime = 0;
  private lastTime = 0;
  private reducedMotion = false;
  private pixelRatio = 1;

  constructor(canvas: HTMLCanvasElement, config: Partial<BackgroundConfig> = {}) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context not available");
    this.ctx = ctx;

    this.config = {
      theme: config.theme || GAME_THEMES[config.gameId || ""] || "default",
      gameId: config.gameId || "",
      intensity: config.intensity || "normal",
      animated: config.animated !== false,
      parallax: config.parallax !== false,
      particles: config.particles !== false,
      quality: config.quality || "high",
    };

    this.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.pixelRatio = window.devicePixelRatio || 1;

    this.initializeLayers();
    this.resize();
  }

  private initializeLayers(): void {
    const { theme, intensity, particles } = this.config;
    const palette = THEME_PALETTES[theme];

    // Layer 1: Base gradient
    this.layers.push({
      id: "base-gradient",
      type: "gradient",
      zIndex: 0,
      opacity: 1,
      config: { palette },
      render: this.renderBaseGradient.bind(this),
    });

    // Layer 2: Ambient pattern
    this.layers.push({
      id: "ambient-pattern",
      type: "pattern",
      zIndex: 1,
      opacity: 0.3,
      config: { palette, intensity },
      render: this.renderAmbientPattern.bind(this),
    });

    // Layer 3: Game-specific atmosphere
    if (this.config.gameId) {
      this.layers.push({
        id: `game-atmosphere-${this.config.gameId}`,
        type: "canvas",
        zIndex: 2,
        opacity: 0.5,
        config: { gameId: this.config.gameId, palette, intensity },
        render: this.renderGameAtmosphere.bind(this),
      });
    }

    // Layer 4: Particles (if enabled)
    if (particles && !this.reducedMotion) {
      this.layers.push({
        id: "ambient-particles",
        type: "canvas",
        zIndex: 3,
        opacity: 0.6,
        config: { palette, intensity },
        render: this.renderParticles.bind(this),
      });
    }

    // Layer 5: Vignette
    this.layers.push({
      id: "vignette",
      type: "gradient",
      zIndex: 10,
      opacity: 0.4,
      config: { palette },
      render: this.renderVignette.bind(this),
    });

    // Sort by zIndex
    this.layers.sort((a, b) => a.zIndex - b.zIndex);
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = rect.width * this.pixelRatio;
    this.canvas.height = rect.height * this.pixelRatio;
    this.canvas.style.width = `${rect.width}px`;
    this.canvas.style.height = `${rect.height}px`;
    this.ctx.scale(this.pixelRatio, this.pixelRatio);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.startTime = performance.now();
    this.lastTime = this.startTime;
    this.animate();
  }

  stop(): void {
    this.running = false;
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
  }

  setTheme(theme: BackgroundTheme): void {
    this.config.theme = theme;
    this.initializeLayers();
  }

  setIntensity(intensity: BackgroundConfig["intensity"]): void {
    this.config.intensity = intensity;
    this.initializeLayers();
  }

  setAnimated(animated: boolean): void {
    this.config.animated = animated;
  }

  private animate(): void {
    if (!this.running) return;

    const now = performance.now();
    const deltaTime = (now - this.lastTime) / 1000;
    this.lastTime = now;

    this.render(now - this.startTime);

    this.animationId = requestAnimationFrame(() => this.animate());
  }

  private render(time: number): void {
    const { width, height } = this.canvas;
    const ctx = this.ctx;

    // Clear
    ctx.clearRect(0, 0, width / this.pixelRatio, height / this.pixelRatio);

    // Render layers
    for (const layer of this.layers) {
      ctx.globalAlpha = layer.opacity;
      if (layer.blendMode) ctx.globalCompositeOperation = layer.blendMode;
      else ctx.globalCompositeOperation = "source-over";

      try {
        layer.render(ctx, width / this.pixelRatio, height / this.pixelRatio, time / 1000, layer.config);
      } catch (error) {
        console.error(`[Background] Layer ${layer.id} render error:`, error);
      }
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  // Layer renderers
  private renderBaseGradient(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, config: LayerConfig): void {
    const { palette } = config;
    const gradient = ctx.createRadialGradient(
      width * 0.5, height * 0.3, 0,
      width * 0.5, height * 0.3, Math.max(width, height) * 0.8
    );
    gradient.addColorStop(0, palette.primary);
    gradient.addColorStop(0.5, palette.secondary);
    gradient.addColorStop(1, palette.primary);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  private renderAmbientPattern(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, config: LayerConfig): void {
    const { palette, intensity = "normal" } = config;
    const scale = intensity === "intense" ? 0.5 : intensity === "subtle" ? 2 : 1;

    // Subtle grid pattern
    ctx.strokeStyle = palette.accent + "11";
    ctx.lineWidth = 0.5;

    const gridSize = 60 * scale;
    const offsetX = (time * 10 * scale) % gridSize;
    const offsetY = (time * 5 * scale) % gridSize;

    for (let x = -offsetX; x < width + gridSize; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    for (let y = -offsetY; y < height + gridSize; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Floating orbs
    for (let i = 0; i < 5; i++) {
      const x = (width * 0.2 + (i * width * 0.15) + Math.sin(time * 0.3 + i) * 50) % width;
      const y = (height * 0.3 + Math.cos(time * 0.2 + i * 1.5) * 80) % height;
      const radius = 80 + Math.sin(time * 0.5 + i) * 20;

      const orbGradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      orbGradient.addColorStop(0, palette.glow);
      orbGradient.addColorStop(1, "transparent");
      ctx.fillStyle = orbGradient;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderGameAtmosphere(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, config: LayerConfig): void {
    const { palette, intensity = "normal", gameId = "" } = config;

    switch (gameId) {
      case "crash":
        this.renderCrashAtmosphere(ctx, width, height, time, palette, intensity);
        break;
      case "plinko":
        this.renderPlinkoAtmosphere(ctx, width, height, time, palette, intensity);
        break;
      case "wheel":
        this.renderWheelAtmosphere(ctx, width, height, time, palette, intensity);
        break;
      case "slots":
      case "aztec":
      case "aztec-gold":
      case "solara":
      case "ayutthaya":
      case "mahjong":
      case "naga-fortune":
      case "candy-wonder":
        this.renderSlotsAtmosphere(ctx, width, height, time, palette, intensity, gameId);
        break;
      case "roulette":
        this.renderRouletteAtmosphere(ctx, width, height, time, palette, intensity);
        break;
      case "blackjack":
      case "baccarat":
      case "videopoker":
        this.renderCardAtmosphere(ctx, width, height, time, palette, intensity);
        break;
      case "fishing":
        this.renderFishingAtmosphere(ctx, width, height, time, palette, intensity);
        break;
      default:
        this.renderGenericAtmosphere(ctx, width, height, time, palette, intensity);
    }
  }

  private renderCrashAtmosphere(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, palette: ThemePalette, intensity: string): void {
    // Rising multiplier line
    const progress = (time * 0.1) % 1;
    const y = height - progress * height * 1.2;

    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 10]);
    ctx.lineDashOffset = -time * 50;

    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();

    ctx.setLineDash([]);

    // Glow at multiplier position
    const glowGradient = ctx.createRadialGradient(width * 0.5, y, 0, width * 0.5, y, 100);
    glowGradient.addColorStop(0, palette.glow);
    glowGradient.addColorStop(1, "transparent");
    ctx.fillStyle = glowGradient;
    ctx.beginPath();
    ctx.arc(width * 0.5, y, 100, 0, Math.PI * 2);
    ctx.fill();
  }

  private renderPlinkoAtmosphere(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, palette: ThemePalette, intensity: string): void {
    // Pegs background
    const rows = 12;
    const cols = 13;
    const spacingX = width / (cols + 1);
    const spacingY = height / (rows + 2);
    const startY = spacingY * 1.5;

    ctx.fillStyle = palette.accent + "22";

    for (let row = 0; row < rows; row++) {
      const colsInRow = row + 2;
      const startX = (width - (colsInRow - 1) * spacingX) / 2;

      for (let col = 0; col < colsInRow; col++) {
        const x = startX + col * spacingX;
        const y = startY + row * spacingY;
        const pulse = Math.sin(time * 2 + row * 0.5 + col * 0.3) * 0.5 + 0.5;
        const radius = 3 + pulse * 2;

        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private renderWheelAtmosphere(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, palette: ThemePalette, intensity: string): void {
    // Rotating wheel segments in background
    const centerX = width * 0.5;
    const centerY = height * 0.5;
    const radius = Math.min(width, height) * 0.35;
    const segments = 15;
    const segmentAngle = (Math.PI * 2) / segments;
    const rotation = time * 0.05;

    for (let i = 0; i < segments; i++) {
      const angle = i * segmentAngle + rotation;
      const isGreen = i === 14;
      const color = isGreen ? "#1d9e62" : i % 2 === 0 ? "#c2333f" : "#232838";

      ctx.fillStyle = color + "33";
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.arc(centerX, centerY, radius, angle, angle + segmentAngle);
      ctx.closePath();
      ctx.fill();
    }

    // Center glow
    const glowGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius * 0.5);
    glowGradient.addColorStop(0, palette.glow);
    glowGradient.addColorStop(1, "transparent");
    ctx.fillStyle = glowGradient;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  private renderSlotsAtmosphere(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, palette: ThemePalette, intensity: string, gameId: string): void {
    // Reel-like vertical strips
    const reels = 5;
    const stripWidth = width / (reels + 1);

    for (let i = 0; i < reels; i++) {
      const x = stripWidth * (i + 1) - stripWidth * 0.5;
      const gradient = ctx.createLinearGradient(x - stripWidth * 0.4, 0, x + stripWidth * 0.4, 0);
      gradient.addColorStop(0, "transparent");
      gradient.addColorStop(0.5, palette.accent + "11");
      gradient.addColorStop(1, "transparent");
      ctx.fillStyle = gradient;
      ctx.fillRect(x - stripWidth * 0.4, 0, stripWidth * 0.8, height);
    }

    // Floating symbols
    const symbols = ["◆", "♥", "♠", "♣", "♦", "★", "●", "■"];
    for (let i = 0; i < 8; i++) {
      const x = (width * 0.1 + i * width * 0.11 + Math.sin(time * 0.2 + i) * 30) % width;
      const y = (height * 0.2 + Math.cos(time * 0.15 + i * 1.2) * 100) % height;
      const symbol = symbols[i % symbols.length];
      const alpha = 0.1 + Math.sin(time + i) * 0.05;

      ctx.font = "24px serif";
      ctx.fillStyle = palette.accent + Math.floor(alpha * 255).toString(16).padStart(2, "0");
      ctx.textAlign = "center";
      ctx.fillText(symbol, x, y);
    }
  }

  private renderRouletteAtmosphere(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, palette: ThemePalette, intensity: string): void {
    // Roulette wheel numbers
    const numbers = [
      0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26
    ];
    const centerX = width * 0.5;
    const centerY = height * 0.5;
    const radius = Math.min(width, height) * 0.25;
    const rotation = time * 0.02;

    ctx.font = "12px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < numbers.length; i++) {
      const angle = (i / numbers.length) * Math.PI * 2 + rotation;
      const isZero = numbers[i] === 0;
      const isRed = [32, 19, 21, 25, 34, 27, 36, 30, 23, 5, 16, 1, 14, 9, 18, 7, 12, 3].includes(numbers[i]);
      const color = isZero ? "#1d9e62" : isRed ? "#c2333f" : "#232838";

      const x = centerX + Math.cos(angle) * radius;
      const y = centerY + Math.sin(angle) * radius;

      ctx.fillStyle = color + "33";
      ctx.fillText(numbers[i].toString(), x, y);
    }
  }

  private renderCardAtmosphere(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, palette: ThemePalette, intensity: string): void {
    // Floating cards
    const suits = ["♠", "♥", "♦", "♣"];
    const cards = 6;

    for (let i = 0; i < cards; i++) {
      const x = (width * 0.15 + i * width * 0.14 + Math.sin(time * 0.15 + i * 1.5) * 40) % width;
      const y = (height * 0.3 + Math.cos(time * 0.1 + i * 1.2) * 80) % height;
      const rotation = Math.sin(time * 0.2 + i) * 0.3;
      const suit = suits[i % suits.length];
      const alpha = 0.08 + Math.sin(time * 0.5 + i) * 0.03;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);

      // Card shape
      const w = 50, h = 70;
      ctx.fillStyle = "rgba(255,255,255,0.02)";
      ctx.fillRect(-w/2, -h/2, w, h);

      // Suit symbol
      ctx.font = "28px serif";
      ctx.fillStyle = (suit === "♥" || suit === "♦" ? "#ef4444" : "#232838") + Math.floor(alpha * 255).toString(16).padStart(2, "0");
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(suit, 0, 0);

      ctx.restore();
    }
  }

  private renderFishingAtmosphere(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, palette: ThemePalette, intensity: string): void {
    // Water waves
    const waves = 5;
    for (let w = 0; w < waves; w++) {
      const waveTime = time * 0.5 + w * 1.2;
      const amplitude = 20 + w * 5;
      const frequency = 0.01 + w * 0.002;
      const yOffset = height * 0.6 + w * 30;

      ctx.strokeStyle = palette.accent + "22";
      ctx.lineWidth = 1 + w * 0.5;
      ctx.beginPath();

      for (let x = 0; x <= width; x += 5) {
        const y = yOffset + Math.sin(x * frequency + waveTime) * amplitude;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Bubbles
    for (let i = 0; i < 10; i++) {
      const x = (width * 0.1 + i * width * 0.09 + Math.sin(time * 0.3 + i) * 20) % width;
      const y = (height - (time * 30 + i * 80) % (height * 1.2));
      const radius = 3 + Math.sin(time * 2 + i) * 2;

      ctx.fillStyle = palette.accent + "33";
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderGenericAtmosphere(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, palette: ThemePalette, intensity: string): void {
    // Generic floating particles
    for (let i = 0; i < 6; i++) {
      const x = (width * 0.15 + i * width * 0.15 + Math.sin(time * 0.2 + i) * 40) % width;
      const y = (height * 0.2 + Math.cos(time * 0.15 + i * 1.3) * 80) % height;
      const radius = 40 + Math.sin(time * 0.3 + i) * 15;

      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, palette.glow);
      gradient.addColorStop(1, "transparent");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, config: LayerConfig): void {
    const { palette, intensity = "normal" } = config;
    const count = intensity === "intense" ? 30 : intensity === "subtle" ? 10 : 20;

    for (let i = 0; i < count; i++) {
      // Deterministic pseudo-random based on time and index
      const seed = i * 1000 + time * 10;
      const x = ((seed * 16807) % 2147483647) / 2147483647 * width;
      const y = ((seed * 48271) % 2147483647) / 2147483647 * height;
      const life = (Math.sin(time * 0.5 + i) + 1) * 0.5;
      const radius = 1 + life * 3;
      const alpha = 0.1 + life * 0.2;

      ctx.fillStyle = palette.accent + Math.floor(alpha * 255).toString(16).padStart(2, "0");
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderVignette(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, config: LayerConfig): void {
    const { palette } = config;
    const gradient = ctx.createRadialGradient(
      width * 0.5, height * 0.5, 0,
      width * 0.5, height * 0.5, Math.max(width, height) * 0.7
    );
    gradient.addColorStop(0, "transparent");
    gradient.addColorStop(0.7, "transparent");
    gradient.addColorStop(1, palette.primary);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  destroy(): void {
    this.stop();
    this.layers = [];
  }
}

/**
 * React hook for game background
 */
export function useGameBackground(gameId: string, options: Partial<BackgroundConfig> = {}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backgroundRef = useRef<GameBackground | null>(null);
  const [theme, setTheme] = useState<BackgroundTheme>(GAME_THEMES[gameId] || "default");

  useEffect(() => {
    if (!canvasRef.current) return;

    const instance = new GameBackground(canvasRef.current, { gameId, ...options });
    backgroundRef.current = instance;

    if (options.animated !== false) {
      instance.start();
    }

    return () => {
      instance.destroy();
      backgroundRef.current = null;
    };
  }, [gameId, options.theme, options.intensity, options.animated, options.parallax, options.particles, options.quality]);

  const changeTheme = useCallback((newTheme: BackgroundTheme) => {
    backgroundRef.current?.setTheme(newTheme);
    setTheme(newTheme);
  }, []);

  const changeIntensity = useCallback((intensity: BackgroundConfig["intensity"]) => {
    backgroundRef.current?.setIntensity(intensity);
  }, []);

  const setAnimated = useCallback((animated: boolean) => {
    backgroundRef.current?.setAnimated(animated);
  }, []);

  /**
   * Imperative handle to the running background. Read it lazily (not during
   * render): it stays null until the canvas has mounted.
   */
  const getBackground = useCallback(() => backgroundRef.current, []);

  return {
    canvasRef,
    theme,
    changeTheme,
    changeIntensity,
    setAnimated,
    getBackground,
  };
}

/**
 * BackgroundCanvas component
 */
export interface BackgroundCanvasProps {
  gameId: string;
  className?: string;
  style?: React.CSSProperties;
  options?: Partial<BackgroundConfig>;
  children?: React.ReactNode;
}

export function BackgroundCanvas({ gameId, className = "", style = {}, options = {}, children }: BackgroundCanvasProps) {
  const { canvasRef, theme, changeTheme, changeIntensity, setAnimated } = useGameBackground(gameId, options);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", ...style }} className={className}>
      <canvas ref={canvasRef} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", zIndex: 0 }} />
      <div style={{ position: "relative", zIndex: 1 }}>{children}</div>
    </div>
  );
}

/**
 * Theme selector for user customization
 */
const THEME_STORAGE_KEY = "global_background_theme";
const THEME_CHANGE_EVENT = "pokbet:background-theme-change";

const AVAILABLE_THEMES: BackgroundTheme[] = [
  "default", "dark", "neon", "gold", "crimson", "emerald", "violet", "azure",
  "halloween", "christmas", "newyear", "songkran", "loykrathong",
];

function subscribeToTheme(callback: () => void): () => void {
  // `storage` covers other tabs; the custom event covers this tab.
  window.addEventListener("storage", callback);
  window.addEventListener(THEME_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(THEME_CHANGE_EVENT, callback);
  };
}

function readStoredTheme(): BackgroundTheme {
  const saved = localStorage.getItem(THEME_STORAGE_KEY) as BackgroundTheme | null;
  return saved && AVAILABLE_THEMES.includes(saved) ? saved : "default";
}

/** localStorage does not exist on the server, so SSR always renders the default. */
function readServerTheme(): BackgroundTheme {
  return "default";
}

export function useThemeSelector() {
  const currentTheme = useSyncExternalStore(subscribeToTheme, readStoredTheme, readServerTheme);
  const availableThemes = AVAILABLE_THEMES;

  const themeLabels: Record<BackgroundTheme, string> = {
    default: "Default",
    dark: "Dark",
    neon: "Neon",
    gold: "Gold",
    crimson: "Crimson",
    emerald: "Emerald",
    violet: "Violet",
    azure: "Azure",
    halloween: "Halloween",
    christmas: "Christmas",
    newyear: "New Year",
    songkran: "Songkran",
    loykrathong: "Loy Krathong",
  };

  const selectTheme = useCallback((theme: BackgroundTheme) => {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }, []);

  return { currentTheme, availableThemes, themeLabels, selectTheme };
}
