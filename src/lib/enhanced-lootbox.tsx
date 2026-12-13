"use client";

/**
 * Enhanced Lootbox & Pack System
 *
 * Cinematic lootbox opening animations, animated card reveals with foil effects,
 * Trade-up contract visualizer with odds preview
 */

import { useEffect, useRef, useState, useCallback } from "react";
import * as React from "react";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { animations, haptics } from "@/lib/game-framework";
import { fmt, uid } from "@/lib/utils";
import { sfx } from "@/lib/sound";

/**
 * Lootbox Opening Animation
 */
export type LootboxRarity = "common" | "uncommon" | "rare" | "epic" | "legendary" | "mythic";

export interface LootboxItem {
  id: string;
  name: string;
  description: string;
  rarity: LootboxRarity;
  image: string;
  value: number; // points value
  type: "skin" | "card" | "currency" | "boost" | "ticket";
  metadata?: any;
}

export interface Lootbox {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: "points" | "coins";
  items: LootboxItem[];
  probabilities: Record<LootboxRarity, number>;
  guaranteedRarity?: LootboxRarity;
  guaranteedAt?: number; // every N opens
  animation: "standard" | "premium" | "cinematic";
  theme: "default" | "gold" | "dark" | "neon" | "crimson" | "emerald";
}

export interface LootboxOpenResult {
  item: LootboxItem;
  isGuaranteed: boolean;
  openNumber: number;
  timestamp: number;
}

const RARITY_COLORS: Record<LootboxRarity, { primary: string; glow: string; text: string }> = {
  common: { primary: "#6b7280", glow: "#9ca3af", text: "#d1d5db" },
  uncommon: { primary: "#34d399", glow: "#6ee7b7", text: "#a7f3d0" },
  rare: { primary: "#22d3ee", glow: "#67e8f9", text: "#bae6fd" },
  epic: { primary: "#a78bfa", glow: "#c4b5fd", text: "#ddd6fe" },
  legendary: { primary: "#f5c24b", glow: "#fde68a", text: "#fef3c7" },
  mythic: { primary: "#f472b6", glow: "#fbcfe8", text: "#fce7f3" },
};

const RARITY_ORDER: LootboxRarity[] = ["common", "uncommon", "rare", "epic", "legendary", "mythic"];

export function useLootboxAnimation() {
  const [phase, setPhase] = useState<"idle" | "shaking" | "opening" | "revealing" | "celebrating" | "complete">("idle");
  const [result, setResult] = useState<LootboxOpenResult | null>(null);
  const [shakeIntensity, setShakeIntensity] = useState(0);
  const { trigger: triggerParticles } = useFullscreenParticles();
  const animationRef = useRef<number | null>(null);

  const open = useCallback(async (lootbox: Lootbox, openNumber: number): Promise<LootboxOpenResult> => {
    // Determine result based on probabilities
    const item = rollItem(lootbox);
    const isGuaranteed = Boolean(lootbox.guaranteedAt && openNumber % lootbox.guaranteedAt === 0);

    const openResult: LootboxOpenResult = {
      item,
      isGuaranteed,
      openNumber,
      timestamp: Date.now(),
    };

    // Animation sequence
    setPhase("shaking");
    setShakeIntensity(1);
    await sleep(800);

    setPhase("opening");
    setShakeIntensity(0);
    await sleep(600);

    setPhase("revealing");
    setResult(openResult);
    triggerRarityParticles(item.rarity);
    haptics[item.rarity === "legendary" || item.rarity === "mythic" ? "success" : "medium"]();
    sfx[item.rarity === "legendary" || item.rarity === "mythic" ? "win" : "cashout"]();
    await sleep(1500);

    if (item.rarity === "legendary" || item.rarity === "mythic") {
      setPhase("celebrating");
      triggerParticles("jackpot", window.innerWidth / 2, window.innerHeight / 2);
      haptics.success();
      await sleep(2000);
    }

    setPhase("complete");
    await sleep(500);

    setPhase("idle");
    setResult(null);

    return openResult;
  }, [triggerParticles]);

  const triggerRarityParticles = (rarity: LootboxRarity) => {
    const colors = RARITY_COLORS[rarity];
    triggerParticles("bigWin", window.innerWidth / 2, window.innerHeight / 2);
  };

  const cancel = useCallback(() => {
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    setPhase("idle");
    setResult(null);
    setShakeIntensity(0);
  }, []);

  return { phase, result, shakeIntensity, open, cancel };
}

function rollItem(lootbox: Lootbox): LootboxItem {
  const rand = Math.random();
  let cumulative = 0;

  for (const rarity of RARITY_ORDER) {
    cumulative += lootbox.probabilities[rarity] || 0;
    if (rand < cumulative) {
      const itemsOfRarity = lootbox.items.filter((i) => i.rarity === rarity);
      return itemsOfRarity[Math.floor(Math.random() * itemsOfRarity.length)];
    }
  }

  // Fallback
  return lootbox.items[0];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Lootbox Opening Component
 */
export interface LootboxOpeningProps {
  lootbox: Lootbox;
  onOpen: () => Promise<void>;
  onClose: () => void;
  balance: number;
  className?: string;
  style?: React.CSSProperties;
}

export function LootboxOpening({ lootbox, onOpen, onClose, balance, className = "", style = {} }: LootboxOpeningProps) {
  const { phase, result, shakeIntensity, open, cancel } = useLootboxAnimation();
  const [opening, setOpening] = useState(false);

  const handleOpen = async () => {
    if (opening || balance < lootbox.price) return;
    setOpening(true);
    try {
      await open(lootbox, 1); // In production, track open count
      await onOpen();
    } finally {
      setOpening(false);
    }
  };

  const formatNumber = (num: number) => {
    if (num >= 1e6) return (num / 1e6).toFixed(1) + "M";
    if (num >= 1e3) return (num / 1e3).toFixed(1) + "K";
    return num.toLocaleString();
  };

  return (
    <div className={`lootbox-opening ${className}`} style={{ position: "relative", width: "100%", maxWidth: 500, ...style }}>
      {/* Background */}
      <div style={{ position: "absolute", inset: -20, background: `radial-gradient(ellipse at center, ${RARITY_COLORS[lootbox.items[0]?.rarity || "common"].glow}22, transparent 70%)`, borderRadius: 24, zIndex: -1, opacity: phase === "celebrating" ? 1 : 0.3, transition: "opacity 0.5s" }} />

      {/* Lootbox */}
      <div
        style={{
          transform: `translateX(${shakeIntensity * (Math.random() - 0.5) * 20}px)`,
          transition: "transform 0.05s",
          animation: phase === "shaking" ? "shake 0.1s infinite" : "none",
        }}
      >
        <div
          style={{
            width: 200,
            height: 240,
            margin: "0 auto",
            background: `linear-gradient(180deg, ${RARITY_COLORS[lootbox.items[0]?.rarity || "common"].primary}22, ${RARITY_COLORS[lootbox.items[0]?.rarity || "common"].primary}05)`,
            border: `2px solid ${RARITY_COLORS[lootbox.items[0]?.rarity || "common"].primary}44`,
            borderRadius: 16,
            position: "relative",
            overflow: "hidden",
            cursor: opening ? "default" : "pointer",
            animation: phase === "opening" ? "box-open 0.6s ease-out forwards" : "none",
          }}
          onClick={handleOpen}
        >
          {/* Lid */}
          <div
            style={{
              position: "absolute",
              top: -10,
              left: 0,
              right: 0,
              height: 30,
              background: `linear-gradient(180deg, ${RARITY_COLORS[lootbox.items[0]?.rarity || "common"].primary}44, ${RARITY_COLORS[lootbox.items[0]?.rarity || "common"].primary}22)`,
              borderRadius: "16px 16px 0 0",
              transformOrigin: "bottom center",
              animation: phase === "opening" ? "lid-open 0.6s ease-out forwards" : "none",
            }}
          >
            <div style={{ position: "absolute", bottom: -4, left: "50%", transform: "translateX(-50%)", width: 40, height: 8, background: "rgba(0,0,0,0.3)", borderRadius: 4 }} />
          </div>

          {/* Box body */}
          <div style={{ position: "absolute", top: 20, left: 0, right: 0, bottom: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 20 }}>
            <div style={{ fontSize: 60, animation: phase === "revealing" ? "item-pop 0.5s ease-out" : "none" }}>
              {phase === "revealing" && result ? getRarityEmoji(result.item.rarity) : "🎁"}
            </div>
            <div style={{ marginTop: 12, fontWeight: 700, fontSize: 16, color: "white" }}>{lootbox.name}</div>
            <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginTop: 4 }}>{lootbox.description}</div>
          </div>

          {/* Glow effect */}
          {phase === "revealing" && result && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: `radial-gradient(ellipse at center, ${RARITY_COLORS[result.item.rarity].glow}44, transparent 70%)`,
                animation: "glow-pulse 1s ease-in-out infinite",
                pointerEvents: "none",
              }}
            />
          )}

          <style jsx>{`
            @keyframes shake {
              0%, 100% { transform: translateX(-2px); }
              25% { transform: translateX(2px); }
              75% { transform: translateX(-2px); }
            }
            @keyframes box-open {
              0% { transform: scale(1); }
              50% { transform: scale(1.05); }
              100% { transform: scale(1); }
            }
            @keyframes lid-open {
              0% { transform: rotateX(0deg); }
              100% { transform: rotateX(-120deg); }
            }
            @keyframes item-pop {
              0% { transform: scale(0) rotate(-180deg); opacity: 0; }
              50% { transform: scale(1.3) rotate(0deg); }
              100% { transform: scale(1) rotate(0deg); opacity: 1; }
            }
            @keyframes glow-pulse {
              0%, 100% { opacity: 0.5; }
              50% { opacity: 1; }
            }
          `}</style>
        </div>
      </div>

      {/* Result reveal */}
      {phase === "revealing" && result && (
        <div style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", zIndex: 1000, background: "rgba(0,0,0,0.9)" }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 80, marginBottom: 16 }}>{getRarityEmoji(result.item.rarity)}</div>
            <div style={{ fontSize: 14, color: RARITY_COLORS[result.item.rarity].text, textTransform: "uppercase", letterSpacing: 2, marginBottom: 8 }}>
              {result.item.rarity.toUpperCase()}
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, color: RARITY_COLORS[result.item.rarity].primary, marginBottom: 8 }}>
              {result.item.name}
            </div>
            <div style={{ fontSize: 14, color: "rgba(255,255,255,0.6)", marginBottom: 24 }}>
              {result.item.description}
            </div>
            <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 20, color: "#f5c24b" }}>
              +{formatNumber(result.item.value)} pts
            </div>
            {result.isGuaranteed && (
              <div style={{ marginTop: 16, padding: "8px 16px", background: "rgba(245,194,75,0.2)", border: "1px solid rgba(245,194,75,0.5)", borderRadius: 20, display: "inline-block", fontSize: 12, color: "#f5c24b" }}>
                GUARANTEED DROP
              </div>
            )}
          </div>
        </div>
      )}

      {/* Info panel */}
      <div style={{ marginTop: 24, padding: 16, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h3 style={{ fontSize: 14, fontWeight: 600 }}>Drop Rates</h3>
          <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 16, color: "#f5c24b" }}>{formatNumber(lootbox.price)} pts</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
          {RARITY_ORDER.map((rarity) => (
            <div key={rarity} style={{ display: "flex", alignItems: "center", gap: 6, padding: 8, background: "rgba(255,255,255,0.02)", borderRadius: 8 }}>
              <span style={{ width: 10, height: 10, borderRadius: "50%", background: RARITY_COLORS[rarity].primary }} />
              <span style={{ fontSize: 11, color: RARITY_COLORS[rarity].text, fontWeight: 600, textTransform: "capitalize" }}>{rarity}</span>
              <span style={{ marginLeft: "auto", fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
                {(lootbox.probabilities[rarity] * 100).toFixed(1)}%
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Close button */}
      <button onClick={onClose} style={{ marginTop: 16, width: "100%", padding: "12px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "rgba(255,255,255,0.7)", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
        Close
      </button>
    </div>
  );
}

function getRarityEmoji(rarity: LootboxRarity): string {
  const emojis: Record<LootboxRarity, string> = {
    common: "📦",
    uncommon: "🎁",
    rare: "💎",
    epic: "✨",
    legendary: "🏆",
    mythic: "🌟",
  };
  return emojis[rarity];
}

/**
 * Pack Opening - Animated Card Reveal with Foil Effects
 */
export interface PackCard {
  id: string;
  name: string;
  rarity: LootboxRarity;
  image: string;
  foil: boolean;
  holographic: boolean;
  value: number;
  stats?: Record<string, number>;
}

export interface Pack {
  id: string;
  name: string;
  price: number;
  cards: PackCard[];
  guaranteedRarity?: LootboxRarity;
}

export function usePackOpening() {
  const [phase, setPhase] = useState<"idle" | "shuffling" | "revealing" | "complete">("idle");
  const [revealedCards, setRevealedCards] = useState<PackCard[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const { trigger: triggerParticles } = useFullscreenParticles();

  const openPack = useCallback(async (pack: Pack): Promise<PackCard[]> => {
    setPhase("shuffling");
    setRevealedCards([]);
    setCurrentIndex(0);
    await sleep(1000);

    setPhase("revealing");

    // Reveal cards one by one
    for (let i = 0; i < pack.cards.length; i++) {
      setCurrentIndex(i);
      const card = pack.cards[i];
      setRevealedCards((prev) => [...prev, card]);

      if (card.foil || card.holographic || card.rarity === "legendary" || card.rarity === "mythic") {
        triggerParticles("bigWin", window.innerWidth / 2, window.innerHeight / 2);
        haptics.success();
        sfx.win(true);
      } else {
        haptics.light();
        sfx.cashout();
      }

      await sleep(800);
    }

    setPhase("complete");
    await sleep(500);

    return pack.cards;
  }, [triggerParticles]);

  const reset = useCallback(() => {
    setPhase("idle");
    setRevealedCards([]);
    setCurrentIndex(0);
  }, []);

  return { phase, revealedCards, currentIndex, openPack, reset };
}

/**
 * Pack Opening Component
 */
export interface PackOpeningProps {
  pack: Pack;
  onOpen: () => Promise<void>;
  onClose: () => void;
  balance: number;
  className?: string;
  style?: React.CSSProperties;
}

export function PackOpening({ pack, onOpen, onClose, balance, className = "", style = {} }: PackOpeningProps) {
  const { phase, revealedCards, currentIndex, openPack, reset } = usePackOpening();
  const [opening, setOpening] = useState(false);

  const handleOpen = async () => {
    if (opening || balance < pack.price) return;
    setOpening(true);
    try {
      await openPack(pack);
      await onOpen();
    } finally {
      setOpening(false);
    }
  };

  const formatNumber = (num: number) => {
    if (num >= 1e6) return (num / 1e6).toFixed(1) + "M";
    if (num >= 1e3) return (num / 1e3).toFixed(1) + "K";
    return num.toLocaleString();
  };

  return (
    <div className={`pack-opening ${className}`} style={{ position: "relative", width: "100%", maxWidth: 600, ...style }}>
      {/* Pack */}
      {phase === "idle" || phase === "shuffling" ? (
        <div
          style={{
            transform: phase === "shuffling" ? `rotate(${Math.sin(Date.now() / 50) * 5}deg)` : "none",
            transition: "transform 0.05s",
          }}
        >
          <div
            style={{
              width: 180,
              height: 260,
              margin: "0 auto",
              background: `linear-gradient(180deg, #1a1a2e, #16213e)`,
              border: "2px solid rgba(167,139,250,0.3)",
              borderRadius: 12,
              position: "relative",
              overflow: "hidden",
              cursor: opening ? "default" : "pointer",
              animation: phase === "shuffling" ? "pack-shake 0.1s infinite" : "none",
            }}
            onClick={handleOpen}
          >
            {/* Foil wrapper effect */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.1), transparent)`,
                animation: "foil-shine 3s infinite",
              }}
            />

            {/* Pack art */}
            <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 20 }}>
              <div style={{ fontSize: 60, marginBottom: 12 }}>📦</div>
              <div style={{ fontWeight: 700, fontSize: 18, color: "white" }}>{pack.name}</div>
              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginTop: 4 }}>{pack.cards.length} Cards</div>
            </div>

            <style jsx>{`
              @keyframes pack-shake {
                0%, 100% { transform: rotate(-2deg); }
                50% { transform: rotate(2deg); }
              }
              @keyframes foil-shine {
                0% { transform: translateX(-100%); }
                100% { transform: translateX(100%); }
              }
            `}</style>
          </div>
        </div>
      ) : (
        <>
          {/* Revealed cards */}
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 16, marginBottom: 24 }}>
            {revealedCards.map((card, index) => (
              <PackCardComponent
                key={card.id}
                card={card}
                index={index}
                currentIndex={currentIndex}
                isCurrent={index === currentIndex}
                phase={phase}
              />
            ))}
          </div>

          {/* Summary */}
          {phase === "complete" && (
            <div style={{ padding: 16, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 12, textAlign: "center" }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Pack Opened!</h3>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
                {revealedCards.map((card) => (
                  <span key={card.id} style={{ padding: "4px 10px", background: RARITY_COLORS[card.rarity].primary + "22", border: `1px solid ${RARITY_COLORS[card.rarity].primary}44`, borderRadius: 12, fontSize: 11, color: RARITY_COLORS[card.rarity].text, fontWeight: 600 }}>
                    {card.name} ({formatNumber(card.value)})
                  </span>
                ))}
              </div>
              <div style={{ marginTop: 16, fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#f5c24b" }}>
                Total Value: {formatNumber(revealedCards.reduce((sum, c) => sum + c.value, 0))} pts
              </div>
            </div>
          )}
        </>
      )}

      {/* Price */}
      <div style={{ marginTop: 16, padding: 12, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 8, textAlign: "center" }}>
        <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#f5c24b" }}>{formatNumber(pack.price)} pts</span>
        <span style={{ marginLeft: 8, color: "rgba(255,255,255,0.5)" }}>per pack</span>
      </div>

      {/* Close */}
      <button onClick={onClose} style={{ marginTop: 16, width: "100%", padding: "12px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "rgba(255,255,255,0.7)", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
        Close
      </button>
    </div>
  );
}

interface PackCardComponentProps {
  card: PackCard;
  index: number;
  currentIndex: number;
  isCurrent: boolean;
  phase: string;
}

function PackCardComponent({ card, index, currentIndex, isCurrent, phase }: PackCardComponentProps) {
  const colors = RARITY_COLORS[card.rarity];

  return (
    <div
      style={{
        width: 140,
        height: 200,
        perspective: 1000,
        animation: isCurrent && phase === "revealing" ? "card-flip 0.8s ease-out forwards" : "none",
        opacity: index < currentIndex || phase === "complete" ? 1 : 0,
        transform: index < currentIndex || phase === "complete" ? "rotateY(0deg)" : "rotateY(90deg)",
        transition: "opacity 0.3s, transform 0.3s",
      }}
    >
      <div style={{ width: "100%", height: "100%", position: "relative", transformStyle: "preserve-3d", transition: "transform 0.6s" }}>
        {/* Card front */}
        <div style={{ position: "absolute", width: "100%", height: "100%", backfaceVisibility: "hidden", borderRadius: 12, background: `linear-gradient(180deg, ${colors.primary}22, ${colors.primary}05)`, border: `2px solid ${colors.primary}44`, overflow: "hidden", display: "flex", flexDirection: "column" }}>
          {/* Foil/Holographic effect */}
          {card.foil && (
            <div style={{ position: "absolute", inset: 0, background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent)`, animation: "foil-move 4s infinite" }} />
          )}
          {card.holographic && (
            <div style={{ position: "absolute", inset: 0, background: `conic-gradient(from 0deg, ${colors.primary}, ${colors.glow}, ${colors.primary})`, opacity: 0.1, animation: "holo-rotate 8s linear infinite" }} />
          )}

          <div style={{ padding: 12, display: "flex", flexDirection: "column", height: "100%" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <span style={{ fontSize: 10, color: colors.text, background: colors.primary + "44", padding: "2px 6px", borderRadius: 4, fontWeight: 600, textTransform: "uppercase" }}>
                {card.rarity}
              </span>
              {card.foil && <span style={{ fontSize: 10, color: "#f5c24b" }}>✨ FOIL</span>}
              {card.holographic && <span style={{ fontSize: 10, color: "#a78bfa" }}>🌈 HOLO</span>}
            </div>

            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", marginTop: "auto" }}>
              <div style={{ fontSize: 48 }}>{getRarityEmoji(card.rarity)}</div>
            </div>

            <div style={{ marginTop: "auto", paddingTop: 12, borderTop: `1px solid ${colors.primary}22` }}>
              <div style={{ fontWeight: 700, fontSize: 13, color: "white", marginBottom: 4 }}>{card.name}</div>
              <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 14, color: "#f5c24b" }}>
                {formatNumber(card.value)} pts
              </div>
            </div>
          </div>
        </div>

        {/* Card back */}
        <div style={{ position: "absolute", width: "100%", height: "100%", backfaceVisibility: "hidden", borderRadius: 12, background: "linear-gradient(180deg, #0f0f1a, #1a1a2e)", border: "2px solid rgba(167,139,250,0.3)", display: "flex", alignItems: "center", justifyContent: "center", transform: "rotateY(180deg)" }}>
          <div style={{ fontSize: 32 }}>🎴</div>
        </div>
      </div>

      <style jsx>{`
        @keyframes card-flip {
          0% { transform: rotateY(90deg); opacity: 0; }
          50% { transform: rotateY(0deg); opacity: 1; }
          100% { transform: rotateY(0deg); opacity: 1; }
        }
        @keyframes foil-move {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
        @keyframes holo-rotate {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

function formatNumber(num: number): string {
  if (num >= 1e6) return (num / 1e6).toFixed(1) + "M";
  if (num >= 1e3) return (num / 1e3).toFixed(1) + "K";
  return num.toLocaleString();
}

/**
 * Trade-up Contract Visualizer
 */
export interface TradeUpItem {
  id: string;
  name: string;
  rarity: LootboxRarity;
  image: string;
  value: number;
  float: number; // 0-1 wear
}

export interface TradeUpContract {
  inputItems: TradeUpItem[];
  outputPool: TradeUpItem[];
  cost: number;
  guaranteedRarity: LootboxRarity;
}

export function useTradeUpVisualizer() {
  const [contract, setContract] = useState<TradeUpContract | null>(null);
  const [animating, setAnimating] = useState(false);
  const [result, setResult] = useState<TradeUpItem | null>(null);
  const { trigger: triggerParticles } = useFullscreenParticles();

  const createContract = useCallback((inputItems: TradeUpItem[], outputPool: TradeUpItem[], cost: number) => {
    const rarities = inputItems.map((i) => i.rarity);
    const highestRarity = rarities.reduce((a, b) => RARITY_ORDER.indexOf(a) > RARITY_ORDER.indexOf(b) ? a : b);
    const nextRarityIndex = Math.min(RARITY_ORDER.indexOf(highestRarity) + 1, RARITY_ORDER.length - 1);
    const guaranteedRarity = RARITY_ORDER[nextRarityIndex];

    setContract({
      inputItems,
      outputPool: outputPool.filter((o) => o.rarity === guaranteedRarity),
      cost,
      guaranteedRarity,
    });
  }, []);

  const executeTradeUp = useCallback(async (): Promise<TradeUpItem | null> => {
    if (!contract) return null;

    setAnimating(true);
    await sleep(1500);

    // Roll from output pool
    const output = contract.outputPool[Math.floor(Math.random() * contract.outputPool.length)];
    setResult(output);

    if (output.rarity === "legendary" || output.rarity === "mythic") {
      triggerParticles("jackpot", window.innerWidth / 2, window.innerHeight / 2);
      haptics.success();
      sfx.win(true);
    } else {
      triggerParticles("bigWin", window.innerWidth / 2, window.innerHeight / 2);
      haptics.success();
      sfx.cashout();
    }

    await sleep(2000);
    setAnimating(false);

    return output;
  }, [contract, triggerParticles]);

  const reset = useCallback(() => {
    setContract(null);
    setResult(null);
    setAnimating(false);
  }, []);

  return { contract, animating, result, createContract, executeTradeUp, reset };
}

/**
 * Trade-up Visualizer Component
 */
export interface TradeUpVisualizerProps {
  contract: TradeUpContract | null;
  animating: boolean;
  result: TradeUpItem | null;
  onExecute: () => Promise<void>;
  onClose: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export function TradeUpVisualizer({ contract, animating, result, onExecute, onClose, className = "", style = {} }: TradeUpVisualizerProps) {
  if (!contract) return null;

  const formatNumber = (num: number) => {
    if (num >= 1e6) return (num / 1e6).toFixed(1) + "M";
    if (num >= 1e3) return (num / 1e3).toFixed(1) + "K";
    return num.toLocaleString();
  };

  const inputValue = contract.inputItems.reduce((sum, i) => sum + i.value, 0);
  const outputValues = contract.outputPool.map((o) => o.value);
  const minOutput = Math.min(...outputValues);
  const maxOutput = Math.max(...outputValues);
  const avgOutput = outputValues.reduce((a, b) => a + b, 0) / outputValues.length;
  const ev = avgOutput - contract.cost;
  const profitChance = contract.outputPool.filter((o) => o.value > contract.cost).length / contract.outputPool.length * 100;

  return (
    <div className={`tradeup-visualizer ${className}`} style={{ width: "100%", maxWidth: 600, ...style }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h3 style={{ fontSize: 16, fontWeight: 700 }}>Trade-Up Contract</h3>
        <span style={{ fontSize: 11, color: RARITY_COLORS[contract.guaranteedRarity].text, background: RARITY_COLORS[contract.guaranteedRarity].primary + "22", padding: "2px 8px", borderRadius: 4, fontWeight: 600, textTransform: "uppercase" }}>
          Guaranteed: {contract.guaranteedRarity}
        </span>
      </div>

      {/* Input items */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginBottom: 8 }}>INPUT ({contract.inputItems.length} items)</div>
        <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 8 }}>
          {contract.inputItems.map((item) => (
            <div key={item.id} style={{ flexShrink: 0, width: 80, textAlign: "center" }}>
              <div style={{ width: 60, height: 60, margin: "0 auto 4px", borderRadius: 8, background: `linear-gradient(180deg, ${RARITY_COLORS[item.rarity].primary}22, ${RARITY_COLORS[item.rarity].primary}05)`, border: `1px solid ${RARITY_COLORS[item.rarity].primary}44`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24 }}>
                {getRarityEmoji(item.rarity)}
              </div>
              <div style={{ fontSize: 10, fontWeight: 600, color: RARITY_COLORS[item.rarity].text }}>{item.name}</div>
              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>{formatNumber(item.value)}</div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", marginTop: 4, textAlign: "right" }}>
          Total Value: {formatNumber(inputValue)} pts
        </div>
      </div>

      {/* Arrow */}
      <div style={{ textAlign: "center", marginBottom: 16, animation: animating ? "pulse 1s infinite" : "none" }}>
        <div style={{ fontSize: 24, color: "#a78bfa" }}>⬇</div>
        <div style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", marginTop: 4 }}>TRADE UP</div>
      </div>

      {/* Output pool */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginBottom: 8 }}>POSSIBLE OUTPUTS ({contract.outputPool.length} items)</div>
        <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 8 }}>
          {contract.outputPool.map((item) => (
            <div key={item.id} style={{ flexShrink: 0, width: 80, textAlign: "center", opacity: result?.id === item.id ? 1 : 0.6, transform: result?.id === item.id ? "scale(1.1)" : "none", transition: "all 0.3s" }}>
              <div style={{ width: 60, height: 60, margin: "0 auto 4px", borderRadius: 8, background: `linear-gradient(180deg, ${RARITY_COLORS[item.rarity].primary}22, ${RARITY_COLORS[item.rarity].primary}05)`, border: `1px solid ${RARITY_COLORS[item.rarity].primary}44`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24 }}>
                {getRarityEmoji(item.rarity)}
              </div>
              <div style={{ fontSize: 10, fontWeight: 600, color: RARITY_COLORS[item.rarity].text }}>{item.name}</div>
              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>{formatNumber(item.value)}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 16, padding: 12, background: "rgba(255,255,255,0.02)", borderRadius: 8 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 16, color: ev >= 0 ? "#34d399" : "#ef4444" }}>
            {ev >= 0 ? "+" : ""}{formatNumber(ev)}
          </div>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Expected Value</div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 16, color: "#f5c24b" }}>{profitChance.toFixed(1)}%</div>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Profit Chance</div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 16, color: "#22d3ee" }}>{formatNumber(minOutput)} - {formatNumber(maxOutput)}</div>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Output Range</div>
        </div>
      </div>

      {/* Result reveal */}
      {result && (
        <div style={{ textAlign: "center", padding: 16, background: `rgba(${RARITY_COLORS[result.rarity].primary}22)`, border: `1px solid ${RARITY_COLORS[result.rarity].primary}44`, borderRadius: 12, marginBottom: 16, animation: "result-reveal 0.5s ease-out" }}>
          <div style={{ fontSize: 48, marginBottom: 8 }}>{getRarityEmoji(result.rarity)}</div>
          <div style={{ fontSize: 14, color: RARITY_COLORS[result.rarity].text, textTransform: "uppercase", letterSpacing: 2, marginBottom: 4 }}>
            {result.rarity.toUpperCase()}
          </div>
          <div style={{ fontWeight: 700, fontSize: 18, color: RARITY_COLORS[result.rarity].primary, marginBottom: 4 }}>
            {result.name}
          </div>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 16, color: "#f5c24b" }}>
            {formatNumber(result.value)} pts
          </div>
        </div>
      )}

      {/* Execute button */}
      <button
        onClick={onExecute}
        disabled={animating || !!result}
        style={{
          width: "100%",
          padding: "14px",
          background: animating || result ? "rgba(255,255,255,0.05)" : "linear-gradient(135deg, #a78bfa, #f472b6)",
          border: "none",
          borderRadius: 10,
          color: animating || result ? "rgba(255,255,255,0.5)" : "#0d1117",
          fontWeight: 700,
          fontSize: 14,
          cursor: animating || result ? "not-allowed" : "pointer",
        }}
      >
        {animating ? "PROCESSING..." : result ? "TRADE COMPLETE" : `EXECUTE TRADE (${formatNumber(contract.cost)} pts)`}
      </button>

      <button onClick={onClose} style={{ marginTop: 12, width: "100%", padding: "12px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "rgba(255,255,255,0.7)", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
        Close
      </button>

      <style jsx>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        @keyframes result-reveal {
          0% { transform: scale(0.9); opacity: 0; }
          50% { transform: scale(1.05); }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
}
