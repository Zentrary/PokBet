"use client";

/**
 * Seasonal particle layer.
 *
 * Mounted once by the app shell and driven by the operator's `site_theme` setting, so every visitor
 * sees the same decoration and nobody can switch it off locally. The whole thing is one canvas:
 *
 *  - DPR capped at 1.5 and particle counts scaled to the viewport, so an iPad stays at 60fps;
 *  - the loop stops when the tab is hidden and when `prefers-reduced-motion` is set (those users get
 *    the static colour accents only);
 *  - `pointer-events: none`, `aria-hidden`, and no layout impact.
 */

import { useEffect, useRef } from "react";
import { useSiteTheme, type SiteTheme } from "@/lib/site-theme";

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vr: number;
  life: number;
  maxLife: number;
  hue: "white" | "gold" | "red" | "green" | "violet" | "orange" | "cyan" | "pink";
  kind: "flake" | "confetti" | "ember" | "drop" | "bat" | "spark";
  sway: number;
  phase: number;
};

const PALETTE: Record<Particle["hue"], string> = {
  white: "255,255,255",
  gold: "255,209,102",
  red: "255,90,95",
  green: "51,255,136",
  violet: "167,139,250",
  orange: "255,140,66",
  cyan: "89,215,255",
  pink: "255,145,190",
};

export function SeasonalFx() {
  const { theme, effects } = useSiteTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!effects || theme === "default") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let raf = 0;
    let last = 0;
    let running = true;
    const particles: Particle[] = [];

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnFlake = (initial = false): Particle => ({
      x: Math.random() * width,
      y: initial ? Math.random() * height : -12,
      vx: (Math.random() - 0.5) * 0.35,
      vy: 0.35 + Math.random() * 0.85,
      size: 1.2 + Math.random() * 2.6,
      rot: 0,
      vr: 0,
      life: 0,
      maxLife: Infinity,
      hue: "white",
      kind: "flake",
      sway: 0.4 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
    });

    const spawnConfetti = (initial = false): Particle => {
      const hues: Particle["hue"][] = ["gold", "white", "violet", "green"];
      return {
        x: Math.random() * width,
        y: initial ? Math.random() * height : -14,
        vx: (Math.random() - 0.5) * 0.8,
        vy: 0.7 + Math.random() * 1.4,
        size: 3 + Math.random() * 4,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.12,
        life: 0,
        maxLife: Infinity,
        hue: hues[(Math.random() * hues.length) | 0],
        kind: "confetti",
        sway: 0.6 + Math.random(),
        phase: Math.random() * Math.PI * 2,
      };
    };

    const spawnEmber = (): Particle => ({
      x: Math.random() * width,
      y: height + 10,
      vx: (Math.random() - 0.5) * 0.4,
      vy: -(0.25 + Math.random() * 0.6),
      size: 1 + Math.random() * 2.2,
      rot: 0,
      vr: 0,
      life: 0,
      maxLife: 260 + Math.random() * 240,
      hue: Math.random() > 0.35 ? "orange" : "gold",
      kind: "ember",
      sway: 0.5 + Math.random(),
      phase: Math.random() * Math.PI * 2,
    });

    const spawnDrop = (initial = false): Particle => ({
      x: Math.random() * width,
      y: initial ? Math.random() * height : -10,
      vx: 0.35 + Math.random() * 0.5,
      vy: 2.4 + Math.random() * 2.6,
      size: 1.4 + Math.random() * 2,
      rot: 0,
      vr: 0,
      life: 0,
      maxLife: Infinity,
      hue: Math.random() > 0.8 ? "pink" : "cyan",
      kind: Math.random() > 0.9 ? "spark" : "drop",
      sway: 0,
      phase: 0,
    });

    const spawnBat = (): Particle => ({
      x: Math.random() * width,
      y: height * (0.15 + Math.random() * 0.6),
      vx: (Math.random() > 0.5 ? 1 : -1) * (0.4 + Math.random() * 0.7),
      vy: (Math.random() - 0.5) * 0.25,
      size: 7 + Math.random() * 7,
      rot: 0,
      vr: 0,
      life: 0,
      maxLife: Infinity,
      hue: "violet",
      kind: "bat",
      sway: 0.9,
      phase: Math.random() * Math.PI * 2,
    });

    const area = () => (width * height) / 1000;

    const seed = (target: SiteTheme) => {
      particles.length = 0;
      const base = Math.round(area());
      if (target === "christmas") {
        const count = Math.min(160, Math.round(base * 0.11));
        for (let i = 0; i < count; i += 1) particles.push(spawnFlake(true));
      } else if (target === "newyear") {
        const count = Math.min(170, Math.round(base * 0.12));
        for (let i = 0; i < count; i += 1) particles.push(spawnConfetti(true));
      } else if (target === "halloween") {
        const count = Math.min(60, Math.round(base * 0.05));
        for (let i = 0; i < count; i += 1) particles.push(spawnEmber());
        for (let i = 0; i < 9; i += 1) particles.push(spawnBat());
      } else if (target === "songkran") {
        const count = Math.min(150, Math.round(base * 0.1));
        for (let i = 0; i < count; i += 1) particles.push(spawnDrop(true));
      }
    };

    const burst = (cx: number, cy: number) => {
      const count = 26 + Math.round(Math.random() * 18);
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.2;
        const speed = 0.8 + Math.random() * 2.4;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 1.2 + Math.random() * 1.8,
          rot: 0,
          vr: 0,
          life: 0,
          maxLife: 60 + Math.random() * 40,
          hue: Math.random() > 0.5 ? "gold" : Math.random() > 0.5 ? "white" : "red",
          kind: "ember",
          sway: 0,
          phase: 0,
        });
      }
    };

    const draw = (p: Particle) => {
      const rgb = PALETTE[p.hue];
      if (p.kind === "bat") {
        const flap = Math.sin(p.phase * 3) * 0.5 + 0.55;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(p.vx > 0 ? 1 : -1, 1);
        ctx.fillStyle = `rgba(18,10,28,${0.55})`;
        ctx.beginPath();
        // body
        ctx.ellipse(0, 0, p.size * 0.22, p.size * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        // wings
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(dir * p.size * 0.7, -p.size * flap, dir * p.size * 1.25, p.size * 0.12);
          ctx.quadraticCurveTo(dir * p.size * 0.62, p.size * 0.28, 0, p.size * 0.14);
          ctx.fill();
        }
        ctx.restore();
        return;
      }

      if (p.kind === "confetti") {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = `rgba(${rgb},0.9)`;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
        return;
      }

      if (p.kind === "drop") {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.strokeStyle = `rgba(${rgb},0.55)`;
        ctx.lineWidth = p.size * 0.7;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-p.vx * 2.4, -p.vy * 2.4);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (p.kind === "spark") {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.fillStyle = `rgba(${rgb},0.8)`;
        for (let i = 0; i < 5; i += 1) {
          const a = (Math.PI * 2 * i) / 5 - Math.PI / 2;
          ctx.beginPath();
          ctx.ellipse(Math.cos(a) * p.size * 1.2, Math.sin(a) * p.size * 1.2, p.size * 0.7, p.size * 0.45, a, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        return;
      }

      const fade = p.maxLife === Infinity ? 0.85 : Math.max(0, 1 - p.life / p.maxLife);
      const glow = p.kind === "ember";
      ctx.beginPath();
      ctx.fillStyle = `rgba(${rgb},${(glow ? 0.95 : 0.75) * fade})`;
      if (glow) {
        ctx.shadowColor = `rgba(${rgb},0.9)`;
        ctx.shadowBlur = 8;
      }
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    };

    const step = (dt: number) => {
      const t = performance.now() / 1000;
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.life += 1;
        if (p.kind === "flake") {
          p.x += (p.vx + Math.sin(t * p.sway + p.phase) * 0.35) * dt;
          p.y += p.vy * dt * 1.6;
        } else if (p.kind === "confetti") {
          p.x += (p.vx + Math.sin(t * p.sway + p.phase) * 0.5) * dt;
          p.y += p.vy * dt * 1.5;
          p.rot += p.vr * dt;
        } else if (p.kind === "ember") {
          p.x += (p.vx + Math.sin(t * p.sway + p.phase) * 0.3) * dt;
          p.y += p.vy * dt;
          p.vy *= 0.998;
        } else if (p.kind === "bat") {
          p.x += p.vx * dt;
          p.y += Math.sin(t * 1.2 + p.phase) * 0.35 * dt;
        } else if (p.kind === "drop" || p.kind === "spark") {
          p.x += p.vx * dt * 1.4;
          p.y += p.vy * dt * 1.4;
          p.phase += 0.05;
        }

        const gone =
          p.y > height + 30 ||
          p.y < -40 ||
          p.x < -60 ||
          p.x > width + 60 ||
          (p.maxLife !== Infinity && p.life > p.maxLife);
        if (gone) {
          particles.splice(i, 1);
          continue;
        }
        draw(p);
      }

      // keep the population topped up
      if (theme === "christmas" && particles.length < Math.min(150, Math.round(area() * 0.11))) {
        particles.push(spawnFlake());
      } else if (theme === "newyear" && particles.length < Math.min(160, Math.round(area() * 0.12))) {
        particles.push(spawnConfetti());
      } else if (theme === "halloween") {
        if (particles.length < 70) particles.push(spawnEmber());
        if (Math.random() < 0.004) particles.push(spawnBat());
      } else if (theme === "songkran" && particles.length < Math.min(140, Math.round(area() * 0.1))) {
        particles.push(spawnDrop());
      }

      // new-year fireworks
      if (theme === "newyear" && Math.random() < 0.006) {
        burst(width * (0.15 + Math.random() * 0.7), height * (0.12 + Math.random() * 0.35));
      }
      if (theme === "halloween" && Math.random() < 0.01) {
        particles.push(spawnBat());
      }
    };

    const frame = (now: number) => {
      if (!running) return;
      const dt = last ? Math.min(3, (now - last) / 16.67) : 1;
      last = now;
      ctx.clearRect(0, 0, width, height);
      step(dt);
      raf = window.requestAnimationFrame(frame);
    };

    resize();
    seed(theme);
    raf = window.requestAnimationFrame(frame);

    const onResize = () => {
      resize();
      seed(theme);
    };
    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        window.cancelAnimationFrame(raf);
      } else if (!running) {
        running = true;
        last = 0;
        raf = window.requestAnimationFrame(frame);
      }
    };

    window.addEventListener("resize", onResize, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      running = false;
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      ctx.clearRect(0, 0, width, height);
    };
  }, [theme, effects]);

  if (!effects || theme === "default") return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-season-fx={theme}
      className="pointer-events-none fixed inset-0 z-[55] h-full w-full select-none"
    />
  );
}
