"use client";

/**
 * Enhanced Slot Games - Progressive Jackpots, Bonus Buy, Expanding Wilds
 *
 * Extensions for existing slot games to match bc.fun/rainbet.com features
 */

import { useEffect, useRef, useState, useCallback } from "react";
import * as React from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/providers";
import { useGameConfig } from "@/lib/use-game-config";
import { fmt, uid } from "@/lib/utils";
import { sfx } from "@/lib/sound";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { useWinCelebration } from "@/lib/win-animations";

export interface ProgressiveJackpot {
  id: string;
  gameId: string;
  name: string;
  seedAmount: number;
  currentAmount: number;
  contributionRate: number; // % of each bet
  minBet: number;
  maxBet: number;
  triggerCondition: "random" | "symbols" | "bonus" | "max_bet";
  triggerValue?: any;
  lastWinner?: {
    userId: string;
    username: string;
    amount: number;
    timestamp: number;
  };
  hitFrequency: number; // average hits per day
  averageWin: number;
}

export interface BonusBuyOption {
  id: string;
  name: string;
  description: string;
  costMultiplier: number; // x times base bet
  feature: "free_spins" | "bonus_game" | "expanding_wilds" | "multiplier" | "guaranteed_win";
  featureConfig: any;
  rtp: number; // RTP when buying bonus
  maxBuyIns: number; // per session
}

export interface ExpandingWildConfig {
  symbol: string;
  triggerChance: number; // per spin
  expansionDirection: "up" | "down" | "both" | "full_reel";
  maxExpansions: number;
  multiplier: number;
  animationDuration: number;
  soundEffect: string;
}

export interface ClusterPayConfig {
  minClusterSize: number;
  maxClusterSize: number;
  symbols: string[]; // symbols that can form clusters
  cascadeEnabled: boolean;
  maxCascades: number;
  multiplierPerCascade: number;
  wildSymbol: string;
  scatterSymbol: string;
}

/**
 * Progressive Jackpot Manager
 */
class ProgressiveJackpotManager {
  private jackpots = new Map<string, ProgressiveJackpot>();
  private subscribers = new Map<string, Set<(jackpot: ProgressiveJackpot) => void>>();
  private updateInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.initializeJackpots();
    this.startUpdates();
  }

  private initializeJackpots(): void {
    const jackpots: ProgressiveJackpot[] = [
      {
        id: "aztec-gold-grand",
        gameId: "aztec-gold",
        name: "Aztec Grand Jackpot",
        seedAmount: 10000,
        currentAmount: 15420,
        contributionRate: 2.5,
        minBet: 50,
        maxBet: 5000,
        triggerCondition: "symbols",
        triggerValue: { symbol: "scatter", count: 5 },
        hitFrequency: 0.5,
        averageWin: 12000,
      },
      {
        id: "aztec-gold-major",
        gameId: "aztec-gold",
        name: "Aztec Major Jackpot",
        seedAmount: 2000,
        currentAmount: 3150,
        contributionRate: 1.5,
        minBet: 20,
        maxBet: 2000,
        triggerCondition: "symbols",
        triggerValue: { symbol: "scatter", count: 4 },
        hitFrequency: 2,
        averageWin: 2500,
      },
      {
        id: "aztec-gold-minor",
        gameId: "aztec-gold",
        name: "Aztec Minor Jackpot",
        seedAmount: 500,
        currentAmount: 720,
        contributionRate: 1,
        minBet: 10,
        maxBet: 500,
        triggerCondition: "random",
        hitFrequency: 10,
        averageWin: 600,
      },
      {
        id: "solara-grand",
        gameId: "solara",
        name: "Solara Grand Jackpot",
        seedAmount: 15000,
        currentAmount: 22100,
        contributionRate: 3,
        minBet: 100,
        maxBet: 10000,
        triggerCondition: "bonus",
        triggerValue: { bonusType: "free_spins", retriggers: 3 },
        hitFrequency: 0.3,
        averageWin: 18000,
      },
      {
        id: "naga-fortune-grand",
        gameId: "naga-fortune",
        name: "Naga Fortune Grand",
        seedAmount: 20000,
        currentAmount: 35600,
        contributionRate: 2.5,
        minBet: 100,
        maxBet: 10000,
        triggerCondition: "symbols",
        triggerValue: { symbol: "dragon", count: 5, expanding: true },
        hitFrequency: 0.4,
        averageWin: 28000,
      },
      {
        id: "candy-wonder-grand",
        gameId: "candy-wonder",
        name: "Candy Wonder Grand",
        seedAmount: 8000,
        currentAmount: 12300,
        contributionRate: 2,
        minBet: 50,
        maxBet: 5000,
        triggerCondition: "random",
        hitFrequency: 0.8,
        averageWin: 10000,
      },
      {
        id: "ayutthaya-grand",
        gameId: "ayutthaya",
        name: "Ayutthaya Grand Jackpot",
        seedAmount: 12000,
        currentAmount: 18900,
        contributionRate: 2.5,
        minBet: 50,
        maxBet: 5000,
        triggerCondition: "symbols",
        triggerValue: { symbol: "elephant", count: 5 },
        hitFrequency: 0.5,
        averageWin: 15000,
      },
      {
        id: "mahjong-grand",
        gameId: "mahjong",
        name: "Mahjong Grand Jackpot",
        seedAmount: 10000,
        currentAmount: 14200,
        contributionRate: 2,
        minBet: 50,
        maxBet: 5000,
        triggerCondition: "bonus",
        triggerValue: { bonusType: "mahjong_bonus", tiles: "four_winds" },
        hitFrequency: 0.6,
        averageWin: 12000,
      },
      {
        id: "network-mega",
        gameId: "network",
        name: "Mega Network Jackpot",
        seedAmount: 100000,
        currentAmount: 245000,
        contributionRate: 1,
        minBet: 10,
        maxBet: 10000,
        triggerCondition: "random",
        hitFrequency: 0.05,
        averageWin: 200000,
      },
    ];

    jackpots.forEach((j) => this.jackpots.set(j.id, j));
  }

  private startUpdates(): void {
    // Simulate jackpot growth
    this.updateInterval = setInterval(() => {
      this.jackpots.forEach((jackpot) => {
        // Random growth based on contribution rate
        const growth = Math.random() * jackpot.contributionRate * 10;
        jackpot.currentAmount = Math.floor(jackpot.currentAmount + growth);
        this.notifySubscribers(jackpot.id, jackpot);
      });
    }, 5000);
  }

  getJackpot(id: string): ProgressiveJackpot | undefined {
    return this.jackpots.get(id);
  }

  getJackpotsForGame(gameId: string): ProgressiveJackpot[] {
    return Array.from(this.jackpots.values()).filter((j) => j.gameId === gameId || j.gameId === "network");
  }

  getAllJackpots(): ProgressiveJackpot[] {
    return Array.from(this.jackpots.values());
  }

  contribute(gameId: string, betAmount: number): void {
    const gameJackpots = this.getJackpotsForGame(gameId);
    gameJackpots.forEach((jackpot) => {
      if (betAmount >= jackpot.minBet && betAmount <= jackpot.maxBet) {
        const contribution = Math.floor(betAmount * (jackpot.contributionRate / 100));
        jackpot.currentAmount += contribution;
        this.notifySubscribers(jackpot.id, jackpot);
      }
    });
  }

  async triggerJackpot(jackpotId: string, winnerUserId: string, winnerUsername: string): Promise<number> {
    const jackpot = this.jackpots.get(jackpotId);
    if (!jackpot) return 0;

    const winAmount = jackpot.currentAmount;
    jackpot.lastWinner = {
      userId: winnerUserId,
      username: winnerUsername,
      amount: winAmount,
      timestamp: Date.now(),
    };

    // Reset to seed amount
    jackpot.currentAmount = jackpot.seedAmount;
    this.notifySubscribers(jackpotId, jackpot);

    // In production, credit the winner's account
    console.log(`[Jackpot] ${jackpot.name} won by ${winnerUsername}: ${winAmount} points`);

    return winAmount;
  }

  subscribe(jackpotId: string, callback: (jackpot: ProgressiveJackpot) => void): () => void {
    if (!this.subscribers.has(jackpotId)) {
      this.subscribers.set(jackpotId, new Set());
    }
    this.subscribers.get(jackpotId)!.add(callback);

    const jackpot = this.jackpots.get(jackpotId);
    if (jackpot) callback(jackpot);

    return () => this.subscribers.get(jackpotId)?.delete(callback);
  }

  private notifySubscribers(jackpotId: string, jackpot: ProgressiveJackpot): void {
    this.subscribers.get(jackpotId)?.forEach((cb) => cb(jackpot));
  }

  destroy(): void {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }
    this.subscribers.clear();
    this.jackpots.clear();
  }
}

export const progressiveJackpotManager = new ProgressiveJackpotManager();

/**
 * React hook for progressive jackpot
 */
export function useProgressiveJackpot(gameId: string) {
  const [jackpots, setJackpots] = useState<ProgressiveJackpot[]>([]);

  useEffect(() => {
    const gameJackpots = progressiveJackpotManager.getJackpotsForGame(gameId);
    setJackpots(gameJackpots);

    const unsubscribers = gameJackpots.map((j) =>
      progressiveJackpotManager.subscribe(j.id, (updated) => {
        setJackpots((prev) => prev.map((jp) => (jp.id === updated.id ? updated : jp)));
      })
    );

    return () => unsubscribers.forEach((unsub) => unsub());
  }, [gameId]);

  return jackpots;
}

/**
 * Progressive Jackpot Display Component
 */
export interface ProgressiveJackpotDisplayProps {
  gameId: string;
  className?: string;
  style?: React.CSSProperties;
  compact?: boolean;
  showContribution?: boolean;
}

export function ProgressiveJackpotDisplay({ gameId, className = "", style = {}, compact = false, showContribution = true }: ProgressiveJackpotDisplayProps) {
  const jackpots = useProgressiveJackpot(gameId);

  if (jackpots.length === 0) return null;

  const formatNumber = (num: number) => {
    if (num >= 1e6) return (num / 1e6).toFixed(2) + "M";
    if (num >= 1e3) return (num / 1e3).toFixed(1) + "K";
    return num.toLocaleString();
  };

  return (
    <div className={`progressive-jackpot-display ${className}`} style={{ display: "flex", gap: compact ? 8 : 12, flexWrap: "wrap", ...style }}>
      {jackpots.map((jackpot) => (
        <div
          key={jackpot.id}
          style={{
            flex: compact ? "0 0 auto" : 1,
            minWidth: compact ? 160 : 200,
            padding: compact ? 10 : 14,
            background: "linear-gradient(135deg, rgba(245,194,75,0.15), rgba(245,194,75,0.05))",
            border: "1px solid rgba(245,194,75,0.3)",
            borderRadius: 10,
            position: "relative",
            overflow: "hidden",
          }}
        >
          {/* Shine animation */}
          <div
            style={{
              position: "absolute",
              top: -50,
              left: -50,
              width: 100,
              height: 200,
              background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent)",
              transform: "rotate(-45deg)",
              animation: "jackpot-shine 3s infinite",
            }}
          />
          <style jsx>{`
            @keyframes jackpot-shine {
              0% { transform: translateX(-200px) rotate(-45deg); }
              100% { transform: translateX(400px) rotate(-45deg); }
            }
          `}</style>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: compact ? 10 : 11, fontWeight: 600, color: "#f5c24b", textTransform: "uppercase", letterSpacing: 0.5 }}>
              {jackpot.name.replace("Jackpot", "").trim()} JACKPOT
            </span>
            {jackpot.lastWinner && (
              <span style={{ fontSize: compact ? 9 : 10, color: "rgba(255,255,255,0.5)" }}>
                Last: {jackpot.lastWinner.username} • {formatTimeAgo(jackpot.lastWinner.timestamp)}
              </span>
            )}
          </div>

          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: compact ? 20 : 24, color: "#f5c24b", textShadow: "0 0 20px rgba(245,194,75,0.5)" }}>
            {formatNumber(jackpot.currentAmount)}
          </div>

          {showContribution && (
            <div style={{ marginTop: 6, fontSize: compact ? 9 : 10, color: "rgba(255,255,255,0.5)", display: "flex", gap: 12 }}>
              <span>+{jackpot.contributionRate}% per bet</span>
              <span>Min bet: {fmt(jackpot.minBet)}</span>
            </div>
          )}

          {/* Progress bar for hit frequency */}
          <div style={{ marginTop: 8, height: 4, background: "rgba(255,255,255,0.1)", borderRadius: 2, overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${Math.min(100, jackpot.hitFrequency * 20)}%`,
                background: "linear-gradient(90deg, #f5c24b, #ffd700)",
                borderRadius: 2,
                transition: "width 0.5s",
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function formatTimeAgo(timestamp: number): string {
  const diff = Date.now() - timestamp;
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return `${Math.floor(diff / 86400000)}d ago`;
}

/**
 * Bonus Buy Manager
 */
class BonusBuyManager {
  private options = new Map<string, BonusBuyOption[]>();
  private purchaseHistory = new Map<string, Map<string, number[]>>(); // gameId -> userId -> timestamps[]

  constructor() {
    this.initializeOptions();
  }

  private initializeOptions(): void {
    const options: Record<string, BonusBuyOption[]> = {
      solara: [
        {
          id: "solara-free-spins",
          name: "Free Spins",
          description: "Buy 8 free spins with ×2 starting multiplier",
          costMultiplier: 100,
          feature: "free_spins",
          featureConfig: { spins: 8, startingMultiplier: 2, retriggers: true },
          rtp: 0.965,
          maxBuyIns: 5,
        },
        {
          id: "solara-super-free-spins",
          name: "Super Free Spins",
          description: "Buy 12 free spins with ×4 starting multiplier",
          costMultiplier: 250,
          feature: "free_spins",
          featureConfig: { spins: 12, startingMultiplier: 4, retriggers: true },
          rtp: 0.97,
          maxBuyIns: 3,
        },
        {
          id: "solara-guaranteed-win",
          name: "Guaranteed Win",
          description: "Next spin guaranteed to win at least 10x bet",
          costMultiplier: 50,
          feature: "guaranteed_win",
          featureConfig: { minMultiplier: 10 },
          rtp: 0.95,
          maxBuyIns: 10,
        },
      ],
      "naga-fortune": [
        {
          id: "naga-expanding-wilds",
          name: "Expanding Wilds",
          description: "Next spin has guaranteed expanding dragon wilds",
          costMultiplier: 80,
          feature: "expanding_wilds",
          featureConfig: { wilds: 3, multiplier: 3 },
          rtp: 0.96,
          maxBuyIns: 5,
        },
        {
          id: "naga-dragon-bonus",
          name: "Dragon Bonus",
          description: "Enter the Dragon Bonus game with 3 picks",
          costMultiplier: 150,
          feature: "bonus_game",
          featureConfig: { picks: 3, maxMultiplier: 100 },
          rtp: 0.965,
          maxBuyIns: 3,
        },
      ],
      "candy-wonder": [
        {
          id: "candy-cluster-bonus",
          name: "Cluster Bonus",
          description: "Buy entry to cluster pays bonus with 5 cascades",
          costMultiplier: 120,
          feature: "bonus_game",
          featureConfig: { cascades: 5, multiplier: 2 },
          rtp: 0.96,
          maxBuyIns: 4,
        },
      ],
      "aztec-gold": [
        {
          id: "aztec-free-spins",
          name: "Free Spins",
          description: "Buy 10 free spins with rising multipliers",
          costMultiplier: 100,
          feature: "free_spins",
          featureConfig: { spins: 10, multiplier: [1, 2, 3, 5, 10] },
          rtp: 0.965,
          maxBuyIns: 5,
        },
        {
          id: "aztec-gold-bonus",
          name: "Gold Bonus",
          description: "Enter the Gold Bonus with 4 picks for jackpots",
          costMultiplier: 200,
          feature: "bonus_game",
          featureConfig: { picks: 4, jackpots: ["minor", "major", "grand"] },
          rtp: 0.97,
          maxBuyIns: 2,
        },
      ],
      ayutthaya: [
        {
          id: "ayutthaya-free-spins",
          name: "Free Spins",
          description: "Buy 8 free spins with sticky wilds",
          costMultiplier: 90,
          feature: "free_spins",
          featureConfig: { spins: 8, stickyWilds: true },
          rtp: 0.96,
          maxBuyIns: 5,
        },
      ],
      mahjong: [
        {
          id: "mahjong-bonus",
          name: "Mahjong Bonus",
          description: "Play the Mahjong tile matching bonus",
          costMultiplier: 150,
          feature: "bonus_game",
          featureConfig: { tiles: 14, matches: 7 },
          rtp: 0.965,
          maxBuyIns: 3,
        },
      ],
    };

    Object.entries(options).forEach(([gameId, opts]) => {
      this.options.set(gameId, opts);
    });
  }

  getOptions(gameId: string): BonusBuyOption[] {
    return this.options.get(gameId) || [];
  }

  canPurchase(gameId: string, optionId: string, userId: string): { allowed: boolean; reason?: string } {
    const options = this.getOptions(gameId);
    const option = options.find((o) => o.id === optionId);
    if (!option) return { allowed: false, reason: "Option not found" };

    const history = this.purchaseHistory.get(gameId)?.get(userId) || [];
    const optionHistory = history.filter((ts) => ts > Date.now() - 24 * 60 * 60 * 1000); // last 24h

    if (optionHistory.length >= option.maxBuyIns) {
      return { allowed: false, reason: `Max ${option.maxBuyIns} purchases per 24h reached` };
    }

    return { allowed: true };
  }

  recordPurchase(gameId: string, userId: string): void {
    if (!this.purchaseHistory.has(gameId)) {
      this.purchaseHistory.set(gameId, new Map());
    }
    const userHistory = this.purchaseHistory.get(gameId)!;
    if (!userHistory.has(userId)) {
      userHistory.set(userId, []);
    }
    userHistory.get(userId)!.push(Date.now());
  }

  getPurchaseCount(gameId: string, userId: string, optionId: string): number {
    const options = this.getOptions(gameId);
    const option = options.find((o) => o.id === optionId);
    if (!option) return 0;

    const history = this.purchaseHistory.get(gameId)?.get(userId) || [];
    return history.filter((ts) => ts > Date.now() - 24 * 60 * 60 * 1000).length;
  }
}

export const bonusBuyManager = new BonusBuyManager();

/**
 * React hook for bonus buy
 */
export function useBonusBuy(gameId: string, userId?: string) {
  const options = bonusBuyManager.getOptions(gameId);
  const [purchaseCounts, setPurchaseCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!userId) return;
    const counts: Record<string, number> = {};
    options.forEach((opt) => {
      counts[opt.id] = bonusBuyManager.getPurchaseCount(gameId, userId, opt.id);
    });
    setPurchaseCounts(counts);
  }, [gameId, userId, options]);

  const canPurchase = useCallback((optionId: string) => {
    if (!userId) return { allowed: false, reason: "Not logged in" };
    return bonusBuyManager.canPurchase(gameId, optionId, userId);
  }, [gameId, userId]);

  const purchase = useCallback(async (optionId: string, betAmount: number) => {
    if (!userId) throw new Error("Not logged in");

    const check = canPurchase(optionId);
    if (!check.allowed) throw new Error(check.reason);

    const option = options.find((o) => o.id === optionId);
    if (!option) throw new Error("Option not found");

    const cost = betAmount * option.costMultiplier;

    // In production, deduct from balance and trigger feature
    bonusBuyManager.recordPurchase(gameId, userId);
    setPurchaseCounts((prev) => ({ ...prev, [optionId]: (prev[optionId] || 0) + 1 }));

    return { option, cost, featureConfig: option.featureConfig };
  }, [gameId, userId, options, canPurchase]);

  return { options, purchaseCounts, canPurchase, purchase };
}

/**
 * Bonus Buy UI Component
 */
export interface BonusBuyButtonProps {
  gameId: string;
  betAmount: number;
  userId?: string;
  onPurchase?: (option: BonusBuyOption, cost: number) => void;
  className?: string;
  style?: React.CSSProperties;
}

export function BonusBuyButton({ gameId, betAmount, userId, onPurchase, className = "", style = {} }: BonusBuyButtonProps) {
  const { options, purchaseCounts, canPurchase, purchase } = useBonusBuy(gameId, userId);
  const [showModal, setShowModal] = useState(false);

  if (options.length === 0) return null;

  const formatNumber = (num: number) => {
    if (num >= 1e6) return (num / 1e6).toFixed(1) + "M";
    if (num >= 1e3) return (num / 1e3).toFixed(1) + "K";
    return num.toLocaleString();
  };

  const handlePurchase = async (option: BonusBuyOption) => {
    try {
      const result = await purchase(option.id, betAmount);
      onPurchase?.(result.option, result.cost);
      setShowModal(false);
    } catch (error: any) {
      alert(error.message);
    }
  };

  return (
    <>
      <button
        onClick={() => setShowModal(true)}
        className={`bonus-buy-trigger ${className}`}
        style={{
          padding: "8px 16px",
          background: "linear-gradient(135deg, #a78bfa, #f472b6)",
          border: "none",
          borderRadius: 8,
          color: "#0d1117",
          fontWeight: 700,
          fontSize: 13,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          gap: 6,
          ...style,
        }}
      >
        ⭐ Bonus Buy
      </button>

      {showModal && (
        <div className="bonus-buy-modal" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "#0d1117", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 16, padding: 24, maxWidth: 480, width: "100%", maxHeight: "80vh", overflow: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h3 style={{ fontSize: 18, fontWeight: 700 }}>Bonus Buy Options</h3>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.5)", fontSize: 24, cursor: "pointer" }}>✕</button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {options.map((option) => {
                const cost = betAmount * option.costMultiplier;
                const count = purchaseCounts[option.id] || 0;
                const check = canPurchase(option.id);

                return (
                  <button
                    key={option.id}
                    onClick={() => handlePurchase(option)}
                    disabled={!check.allowed}
                    style={{
                      padding: 16,
                      background: "rgba(255,255,255,0.03)",
                      border: `1px solid ${check.allowed ? "rgba(167,139,250,0.3)" : "rgba(255,255,255,0.05)"}`,
                      borderRadius: 12,
                      cursor: check.allowed ? "pointer" : "not-allowed",
                      opacity: check.allowed ? 1 : 0.5,
                      textAlign: "left",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14, color: "#a78bfa" }}>{option.name}</div>
                        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.6)", marginTop: 2 }}>{option.description}</div>
                        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginTop: 4 }}>
                          RTP: {(option.rtp * 100).toFixed(1)}% • {count}/{option.maxBuyIns} used today
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#f5c24b" }}>
                          {formatNumber(cost)}
                        </div>
                        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
                          {option.costMultiplier}x bet
                        </div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
                      <span>Feature: {option.feature.replace("_", " ")}</span>
                      <span>Max buys: {option.maxBuyIns}/day</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
