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

type WinTier = "small" | "medium" | "big" | "huge" | "jackpot";

interface WinAnimationConfig {
  tier: WinTier;
  multiplier: number;
  payout: number;
  stake: number;
  gameId: string;
  duration?: number;
  onComplete?: () => void;
}

interface WinAnimationState {
  active: boolean;
  tier: WinTier;
  phase: "intro" | "main" | "outro" | "complete";
  progress: number;
  elements: WinElement[];
}

interface WinElement {
  id: string;
  type: "text" | "particle" | "overlay" | "screen-shake" | "sound" | "haptic";
  props: any;
  startTime: number;
  duration: number;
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


