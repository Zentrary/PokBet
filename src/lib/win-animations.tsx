"use client";

/**
 * Advanced Win Animations
 *
 * Cascading coins, screen shake, multiplier reveals, and other
 * celebration effects for big wins.
 */

import { useEffect, useRef, useCallback, useState } from "react";
import * as React from "react";
import { animations, haptics } from "@/lib/game-framework";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";

export type WinTier = "small" | "medium" | "big" | "huge" | "jackpot";

export interface WinAnimationConfig {
  tier: WinTier;
  multiplier: number;
  payout: number;
  stake: number;
  gameId: string;
  duration?: number;
  onComplete?: () => void;
}

export interface WinAnimationState {
  active: boolean;
  tier: WinTier;
  phase: "intro" | "main" | "outro" | "complete";
  progress: number;
  elements: WinElement[];
}

export interface WinElement {
  id: string;
  type: "text" | "particle" | "overlay" | "screen-shake" | "sound" | "haptic";
  props: any;
  startTime: number;
  duration: number;
}

/**
 * Determine win tier from multiplier
 */
export function getWinTier(multiplier: number): WinTier {
  if (multiplier >= 1000) return "jackpot";
  if (multiplier >= 100) return "huge";
  if (multiplier >= 20) return "big";
  if (multiplier >= 5) return "medium";
  return "small";
}

/**
 * Get animation config for tier
 */
export function getWinAnimationConfig(tier: WinTier, multiplier: number, payout: number, stake: number, gameId: string): WinAnimationConfig {
  const baseDuration = {
    small: 1500,
    medium: 2500,
    big: 4000,
    huge: 6000,
    jackpot: 10000,
  }[tier];

  return {
    tier,
    multiplier,
    payout,
    stake,
    gameId,
    duration: baseDuration,
  };
}

/**
 * Win celebration component
 */
export function useWinCelebration() {
  const [state, setState] = useState<WinAnimationState>({
    active: false,
    tier: "small",
    phase: "intro",
    progress: 0,
    elements: [],
  });
  const animationRef = useRef<number | null>(null);
  const startTimeRef = useRef(0);
  const configRef = useRef<WinAnimationConfig | null>(null);
  const { trigger: triggerParticles } = useFullscreenParticles();

  const celebrate = useCallback((config: WinAnimationConfig) => {
    configRef.current = config;
    startTimeRef.current = performance.now();

    const elements = createWinElements(config);
    setState({
      active: true,
      tier: config.tier,
      phase: "intro",
      progress: 0,
      elements,
    });

    // Trigger haptics
    triggerHaptics(config.tier);

    // Trigger particles
    triggerParticlesForTier(config.tier);

    // Start animation loop
    animate(config);
  }, [triggerParticles]);

  const animate = useCallback((config: WinAnimationConfig) => {
    const duration = config.duration || 3000;
    const start = startTimeRef.current;

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);

      let phase: WinAnimationState["phase"] = "intro";
      if (progress < 0.15) phase = "intro";
      else if (progress < 0.8) phase = "main";
      else if (progress < 0.95) phase = "outro";
      else phase = "complete";

      setState((s) => ({ ...s, progress, phase }));

      if (progress < 1) {
        animationRef.current = requestAnimationFrame(tick);
      } else {
        setState((s) => ({ ...s, active: false, phase: "complete" }));
        config.onComplete?.();
      }
    };

    animationRef.current = requestAnimationFrame(tick);
  }, []);

  const cancel = useCallback(() => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
    setState((s) => ({ ...s, active: false, phase: "complete" }));
  }, []);

  useEffect(() => {
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, []);

  return { state, celebrate, cancel };
}

/**
 * Create win animation elements based on tier
 */
function createWinElements(config: WinAnimationConfig): WinElement[] {
  const { tier, multiplier, payout, stake, gameId } = config;
  const elements: WinElement[] = [];
  const now = performance.now();
  const duration = tier === "jackpot" ? 5000 : tier === "huge" ? 4000 : tier === "big" ? 3000 : 2000;

  // Screen shake for big+ wins
  if (tier === "big" || tier === "huge" || tier === "jackpot") {
    elements.push({
      id: "screen-shake",
      type: "screen-shake",
      props: { intensity: tier === "jackpot" ? 20 : tier === "huge" ? 15 : 10, duration: 500 },
      startTime: now,
      duration: 500,
    });
  }

  // Sound
  elements.push({
    id: "win-sound",
    type: "sound",
    props: { sound: tier === "jackpot" ? "jackpot" : tier === "huge" ? "bonus" : "win" },
    startTime: now,
    duration: 100,
  });

  // Main multiplier text
  elements.push({
    id: "multiplier-text",
    type: "text",
    props: {
      text: `×${multiplier.toFixed(multiplier >= 100 ? 0 : 2)}`,
      size: tier === "jackpot" ? 120 : tier === "huge" ? 90 : tier === "big" ? 72 : 56,
      color: getTierColor(tier),
      glow: tier !== "small",
      animation: "scale-in",
    },
    startTime: now + 100,
    duration: duration * 0.7,
  });

  // Payout text
  elements.push({
    id: "payout-text",
    type: "text",
    props: {
      text: `+${formatNumber(payout)}`,
      size: tier === "jackpot" ? 60 : tier === "huge" ? 48 : 36,
      color: "#34d399",
      glow: true,
      animation: "slide-up-fade",
    },
    startTime: now + 300,
    duration: duration * 0.6,
  });

  // Stake reference
  if (tier !== "small") {
    elements.push({
      id: "stake-text",
      type: "text",
      props: {
        text: `${tier === "jackpot" ? "JACKPOT!" : tier === "huge" ? "MEGA WIN!" : "BIG WIN!"}`,
        size: tier === "jackpot" ? 48 : 36,
        color: getTierColor(tier),
        glow: true,
        animation: "pulse",
      },
      startTime: now + 200,
      duration: duration * 0.8,
    });
  }

  // Confetti/particles overlay
  elements.push({
    id: "particles",
    type: "particle",
    props: { preset: getParticlePreset(tier) },
    startTime: now + 200,
    duration: duration * 0.5,
  });

  // Coin cascade for medium+
  if (tier !== "small") {
    elements.push({
      id: "coin-cascade",
      type: "particle",
      props: { preset: "coinCascade", width: window.innerWidth },
      startTime: now + 500,
      duration: duration * 0.4,
    });
  }

  return elements;
}

/**
 * Trigger haptics based on tier
 */
function triggerHaptics(tier: WinTier): void {
  switch (tier) {
    case "small":
      haptics.light();
      break;
    case "medium":
      haptics.medium();
      break;
    case "big":
      haptics.heavy();
      break;
    case "huge":
      haptics.success();
      break;
    case "jackpot":
      haptics.success();
      setTimeout(() => haptics.heavy(), 200);
      setTimeout(() => haptics.success(), 400);
      break;
  }
}

/**
 * Trigger particles for tier
 */
function triggerParticlesForTier(tier: WinTier): void {
  const centerX = window.innerWidth / 2;
  const centerY = window.innerHeight / 2;

  switch (tier) {
    case "small":
      // Just a few sparkles
      break;
    case "medium":
      particlePresets.bigWin(centerX, centerY);
      break;
    case "big":
      particlePresets.bigWin(centerX, centerY);
      setTimeout(() => particlePresets.multiplierReveal(centerX, centerY - 100), 300);
      break;
    case "huge":
      particlePresets.jackpot(centerX, centerY);
      setTimeout(() => particlePresets.multiplierReveal(centerX, centerY - 100), 300);
      setTimeout(() => particlePresets.coinCascade(centerX, centerY, window.innerWidth), 500);
      break;
    case "jackpot":
      particlePresets.jackpot(centerX, centerY);
      setTimeout(() => particlePresets.jackpot(centerX - 100, centerY), 200);
      setTimeout(() => particlePresets.jackpot(centerX + 100, centerY), 400);
      setTimeout(() => particlePresets.multiplierReveal(centerX, centerY - 150), 500);
      setTimeout(() => particlePresets.coinCascade(centerX, centerY, window.innerWidth), 800);
      break;
  }
}

/**
 * Get particle preset for tier
 */
function getParticlePreset(tier: WinTier): keyof typeof particlePresets {
  switch (tier) {
    case "small":
      return "ambient";
    case "medium":
      return "bigWin";
    case "big":
      return "bigWin";
    case "huge":
      return "jackpot";
    case "jackpot":
      return "jackpot";
  }
}

/**
 * Get color for tier
 */
function getTierColor(tier: WinTier): string {
  switch (tier) {
    case "small":
      return "#34d399";
    case "medium":
      return "#22d3ee";
    case "big":
      return "#f5c24b";
    case "huge":
      return "#f472b6";
    case "jackpot":
      return "#f5c24b";
  }
}

/**
 * Format number for display
 */
function formatNumber(num: number): string {
  if (num >= 1e9) return (num / 1e9).toFixed(1) + "B";
  if (num >= 1e6) return (num / 1e6).toFixed(1) + "M";
  if (num >= 1e3) return (num / 1e3).toFixed(1) + "K";
  return num.toLocaleString();
}

/**
 * Multiplier reveal animation component
 */
export interface MultiplierRevealProps {
  multiplier: number;
  onComplete?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export function MultiplierReveal({ multiplier, onComplete, className = "", style = {} }: MultiplierRevealProps) {
  const elementRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [value, setValue] = useState(0);

  useEffect(() => {
    setVisible(true);
    const duration = 1500;
    const start = performance.now();

    const animate = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = multiplier * eased;
      setValue(current);

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        setValue(multiplier);
        setTimeout(() => {
          setVisible(false);
          onComplete?.();
        }, 1000);
      }
    };

    requestAnimationFrame(animate);
  }, [multiplier, onComplete]);

  if (!visible) return null;

  const tier = getWinTier(multiplier);
  const color = getTierColor(tier);

  return (
    <div
      ref={elementRef}
      className={`multiplier-reveal ${className}`}
      style={{
        position: "fixed",
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        zIndex: 9999,
        pointerEvents: "none",
        ...style,
      }}
    >
      <div
        className="multiplier-reveal__inner"
        style={{
          fontSize: tier === "jackpot" ? "120px" : tier === "huge" ? "90px" : tier === "big" ? "72px" : "56px",
          fontWeight: 900,
          fontFamily: "var(--font-display, monospace)",
          color,
          textShadow: `0 0 40px ${color}, 0 0 80px ${color}`,
          animation: "multiplier-pop 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275)",
        }}
      >
        ×{value.toFixed(multiplier >= 100 ? 0 : 2)}
      </div>
      <style jsx>{`
        @keyframes multiplier-pop {
          0% { transform: scale(0.1); opacity: 0; }
          50% { transform: scale(1.15); }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
}

/**
 * Cascading coins animation
 */
export interface CascadingCoinsProps {
  count?: number;
  duration?: number;
  color?: string;
  onComplete?: () => void;
}

export function CascadingCoins({ count = 50, duration = 3000, color = "#f5c24b", onComplete }: CascadingCoinsProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const coins: HTMLDivElement[] = [];
    const startTime = performance.now();

    const createCoin = (delay: number) => {
      setTimeout(() => {
        const coin = document.createElement("div");
        const size = 12 + Math.random() * 16;
        const startX = Math.random() * window.innerWidth;
        const endX = startX + (Math.random() - 0.5) * 200;
        const endY = window.innerHeight + 100;
        const rotation = Math.random() * 720;
        const fallDuration = 2000 + Math.random() * 2000;

        coin.style.cssText = `
          position: fixed;
          width: ${size}px;
          height: ${size}px;
          border-radius: 50%;
          background: radial-gradient(circle at 30% 30%, ${color}, ${color}dd);
          left: ${startX}px;
          top: -50px;
          pointer-events: none;
          z-index: 9998;
          box-shadow: 0 0 12px ${color};
          transform: rotate(0deg);
        `;

        containerRef.current!.appendChild(coin);
        coins.push(coin);

        const coinStart = performance.now();
        const animateCoin = (now: number) => {
          const elapsed = now - coinStart;
          const progress = Math.min(elapsed / fallDuration, 1);
          const eased = progress * progress; // ease in

          const x = startX + (endX - startX) * eased;
          const y = -50 + (endY + 50) * eased;
          const rot = rotation * eased;

          coin.style.transform = `translate(${x - startX}px, ${y + 50}px) rotate(${rot}deg)`;
          coin.style.opacity = String(1 - progress * 0.5);

          if (progress < 1) {
            requestAnimationFrame(animateCoin);
          } else {
            coin.remove();
            const idx = coins.indexOf(coin);
            if (idx > -1) coins.splice(idx, 1);
          }
        };

        requestAnimationFrame(animateCoin);
      }, delay);
    };

    // Stagger coin creation
    for (let i = 0; i < count; i++) {
      createCoin((i / count) * duration * 0.5);
    }

    // Cleanup
    const cleanup = setTimeout(() => {
      coins.forEach((c) => c.remove());
      onComplete?.();
    }, duration + 1000);

    return () => {
      clearTimeout(cleanup);
      coins.forEach((c) => c.remove());
    };
  }, [count, duration, color, onComplete]);

  return <div ref={containerRef} style={{ position: "fixed", top: 0, left: 0, width: "100vw", height: "100vh", pointerEvents: "none", zIndex: 9997 }} />;
}

/**
 * Screen shake effect
 */
export function useScreenShake() {
  const shakeRef = useRef<{ intensity: number; duration: number; start: number } | null>(null);

  const shake = useCallback((intensity = 10, duration = 300) => {
    shakeRef.current = { intensity, duration, start: performance.now() };
  }, []);

  useEffect(() => {
    const applyShake = () => {
      if (shakeRef.current) {
        const { intensity, duration, start } = shakeRef.current;
        const elapsed = performance.now() - start;
        const progress = Math.min(elapsed / duration, 1);
        const easing = 1 - Math.pow(1 - progress, 3);
        const currentIntensity = intensity * (1 - easing);
        const x = (Math.random() - 0.5) * currentIntensity * 2;
        const y = (Math.random() - 0.5) * currentIntensity * 2;

        document.body.style.transform = `translate(${x}px, ${y}px)`;

        if (progress < 1) {
          requestAnimationFrame(applyShake);
        } else {
          document.body.style.transform = "";
          shakeRef.current = null;
        }
      }
    };

    // Check for shake on each frame
    const checkShake = () => {
      if (shakeRef.current) {
        applyShake();
      }
      requestAnimationFrame(checkShake);
    };

    requestAnimationFrame(checkShake);
  }, []);

  return { shake };
}

/**
 * Win celebration overlay component
 */
export interface WinCelebrationOverlayProps {
  tier: WinTier;
  multiplier: number;
  payout: number;
  stake: number;
  onComplete?: () => void;
  children?: React.ReactNode;
}

export function WinCelebrationOverlay({ tier, multiplier, payout, stake, onComplete, children }: WinCelebrationOverlayProps) {
  const [phase, setPhase] = useState<"intro" | "main" | "outro">("intro");
  const [showMultiplier, setShowMultiplier] = useState(false);
  const [showPayout, setShowPayout] = useState(false);
  const [showTitle, setShowTitle] = useState(false);

  useEffect(() => {
    // Phase 1: Intro (0-500ms)
    setShowTitle(true);
    triggerHaptics(tier);
    triggerParticlesForTier(tier);

    setTimeout(() => {
      setPhase("main");
      setShowMultiplier(true);
    }, 300);

    setTimeout(() => {
      setShowPayout(true);
    }, 600);

    // Phase 2: Main (500ms - duration)
    const duration = tier === "jackpot" ? 8000 : tier === "huge" ? 5000 : tier === "big" ? 3500 : 2000;
    setTimeout(() => {
      setPhase("outro");
    }, duration);

    // Phase 3: Outro
    setTimeout(() => {
      onComplete?.();
    }, duration + 500);
  }, [tier, multiplier, payout, stake, onComplete]);

  const titleText = tier === "jackpot" ? "JACKPOT!" : tier === "huge" ? "MEGA WIN!" : tier === "big" ? "BIG WIN!" : "WIN!";
  const titleColor = getTierColor(tier);

  return (
    <div
      className={`win-celebration-overlay win-celebration-overlay--${tier} win-celebration-overlay--${phase}`}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        zIndex: 9999,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "24px",
      }}
    >
      {/* Background glow */}
      <div
        className="win-celebration-overlay__bg"
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(ellipse at center, ${titleColor}22 0%, transparent 70%)`,
          opacity: phase === "main" ? 1 : phase === "intro" ? 0.5 : 0,
          transition: "opacity 0.5s ease",
        }}
      />

      {/* Title */}
      <div
        className="win-celebration-overlay__title"
        style={{
          fontSize: tier === "jackpot" ? "64px" : tier === "huge" ? "48px" : "36px",
          fontWeight: 900,
          fontFamily: "var(--font-display, monospace)",
          color: titleColor,
          textShadow: `0 0 30px ${titleColor}, 0 0 60px ${titleColor}`,
          textAlign: "center",
          animation: showTitle ? "title-in 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275)" : "none",
          opacity: showTitle ? 1 : 0,
        }}
      >
        {titleText}
      </div>

      {/* Multiplier */}
      <div
        className="win-celebration-overlay__multiplier"
        style={{
          fontSize: tier === "jackpot" ? "120px" : tier === "huge" ? "96px" : tier === "big" ? "80px" : "64px",
          fontWeight: 900,
          fontFamily: "var(--font-display, monospace)",
          color: titleColor,
          textShadow: `0 0 40px ${titleColor}, 0 0 80px ${titleColor}`,
          animation: showMultiplier ? "multiplier-in 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275)" : "none",
          opacity: showMultiplier ? 1 : 0,
        }}
      >
        ×{multiplier.toFixed(multiplier >= 100 ? 0 : 2)}
      </div>

      {/* Payout */}
      <div
        className="win-celebration-overlay__payout"
        style={{
          fontSize: tier === "jackpot" ? "48px" : tier === "huge" ? "40px" : "32px",
          fontWeight: 700,
          fontFamily: "var(--font-display, monospace)",
          color: "#34d399",
          textShadow: "0 0 20px #34d399, 0 0 40px #34d399",
          animation: showPayout ? "payout-in 0.5s ease-out 0.3s both" : "none",
          opacity: showPayout ? 1 : 0,
        }}
      >
        +{formatNumber(payout)}
      </div>

      {/* Stake reference */}
      <div
        className="win-celebration-overlay__stake"
        style={{
          fontSize: "16px",
          color: "rgba(255,255,255,0.6)",
          textAlign: "center",
        }}
      >
        {tier !== "small" && `Stake: ${formatNumber(stake)}`}
      </div>

      {children}

      <style jsx>{`
        @keyframes title-in {
          0% { transform: scale(0.5) translateY(40px); opacity: 0; }
          60% { transform: scale(1.1); }
          100% { transform: scale(1) translateY(0); opacity: 1; }
        }
        @keyframes multiplier-in {
          0% { transform: scale(0.1); opacity: 0; }
          50% { transform: scale(1.2); }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes payout-in {
          0% { transform: translateY(20px); opacity: 0; }
          100% { transform: translateY(0); opacity: 1; }
        }
      `}</style>
    </div>
  );
}
