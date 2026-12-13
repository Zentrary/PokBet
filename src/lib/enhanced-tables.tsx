"use client";

/**
 * Enhanced Casino Table Games
 *
 * Full Craps layout, Sic Bo triple animation, Poker variants, Dragon Tiger side bets
 */

import { useEffect, useRef, useState, useCallback } from "react";
import * as React from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/providers";
import { fmt, uid } from "@/lib/utils";
import { sfx } from "@/lib/sound";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { animations, haptics } from "@/lib/game-framework";

/**
 * CRAPS - Complete table layout with all bets
 */
export type CrapsBetType =
  | "pass_line"
  | "dont_pass"
  | "come"
  | "dont_come"
  | "odds_pass"
  | "odds_dont_pass"
  | "odds_come"
  | "odds_dont_come"
  | "place_4" | "place_5" | "place_6" | "place_8" | "place_9" | "place_10"
  | "buy_4" | "buy_5" | "buy_6" | "buy_8" | "buy_9" | "buy_10"
  | "lay_4" | "lay_5" | "lay_6" | "lay_8" | "lay_9" | "lay_10"
  | "field"
  | "big_6" | "big_8"
  | "hard_4" | "hard_6" | "hard_8" | "hard_10"
  | "any_7"
  | "any_craps"
  | "craps_2" | "craps_3" | "craps_12"
  | "eleven"
  | "horn"
  | "world";

export interface CrapsBet {
  type: CrapsBetType;
  amount: number;
  odds?: number; // for odds bets
  working: boolean;
}

export interface CrapsGameState {
  phase: "come_out" | "point";
  point: number | null;
  shooter: string;
  roll: number | null;
  dice: [number, number];
  bets: CrapsBet[];
  balance: number;
  lastWin: number;
  round: number;
}

const CRAPS_BET_CONFIG: Record<CrapsBetType, { name: string; payout: string; houseEdge: number; minBet: number; maxBet: number; oneRoll: boolean }> = {
  pass_line: { name: "Pass Line", payout: "1:1", houseEdge: 1.41, minBet: 10, maxBet: 10000, oneRoll: false },
  dont_pass: { name: "Don't Pass", payout: "1:1", houseEdge: 1.36, minBet: 10, maxBet: 10000, oneRoll: false },
  come: { name: "Come", payout: "1:1", houseEdge: 1.41, minBet: 10, maxBet: 10000, oneRoll: false },
  dont_come: { name: "Don't Come", payout: "1:1", houseEdge: 1.36, minBet: 10, maxBet: 10000, oneRoll: false },
  odds_pass: { name: "Pass Odds", payout: "True Odds", houseEdge: 0, minBet: 0, maxBet: 50000, oneRoll: false },
  odds_dont_pass: { name: "Don't Pass Odds", payout: "True Odds", houseEdge: 0, minBet: 0, maxBet: 50000, oneRoll: false },
  odds_come: { name: "Come Odds", payout: "True Odds", houseEdge: 0, minBet: 0, maxBet: 50000, oneRoll: false },
  odds_dont_come: { name: "Don't Come Odds", payout: "True Odds", houseEdge: 0, minBet: 0, maxBet: 50000, oneRoll: false },
  place_4: { name: "Place 4", payout: "9:5", houseEdge: 6.67, minBet: 10, maxBet: 10000, oneRoll: false },
  place_5: { name: "Place 5", payout: "7:5", houseEdge: 4.00, minBet: 10, maxBet: 10000, oneRoll: false },
  place_6: { name: "Place 6", payout: "7:6", houseEdge: 1.52, minBet: 10, maxBet: 10000, oneRoll: false },
  place_8: { name: "Place 8", payout: "7:6", houseEdge: 1.52, minBet: 10, maxBet: 10000, oneRoll: false },
  place_9: { name: "Place 9", payout: "7:5", houseEdge: 4.00, minBet: 10, maxBet: 10000, oneRoll: false },
  place_10: { name: "Place 10", payout: "9:5", houseEdge: 6.67, minBet: 10, maxBet: 10000, oneRoll: false },
  buy_4: { name: "Buy 4", payout: "2:1 (5% vig)", houseEdge: 4.76, minBet: 20, maxBet: 10000, oneRoll: false },
  buy_5: { name: "Buy 5", payout: "3:2 (5% vig)", houseEdge: 4.76, minBet: 20, maxBet: 10000, oneRoll: false },
  buy_6: { name: "Buy 6", payout: "6:5 (5% vig)", houseEdge: 4.76, minBet: 20, maxBet: 10000, oneRoll: false },
  buy_8: { name: "Buy 8", payout: "6:5 (5% vig)", houseEdge: 4.76, minBet: 20, maxBet: 10000, oneRoll: false },
  buy_9: { name: "Buy 9", payout: "3:2 (5% vig)", houseEdge: 4.76, minBet: 20, maxBet: 10000, oneRoll: false },
  buy_10: { name: "Buy 10", payout: "2:1 (5% vig)", houseEdge: 4.76, minBet: 20, maxBet: 10000, oneRoll: false },
  lay_4: { name: "Lay 4", payout: "1:2 (5% vig)", houseEdge: 2.44, minBet: 40, maxBet: 20000, oneRoll: false },
  lay_5: { name: "Lay 5", payout: "2:3 (5% vig)", houseEdge: 3.23, minBet: 30, maxBet: 15000, oneRoll: false },
  lay_6: { name: "Lay 6", payout: "5:6 (5% vig)", houseEdge: 4.00, minBet: 24, maxBet: 12000, oneRoll: false },
  lay_8: { name: "Lay 8", payout: "5:6 (5% vig)", houseEdge: 4.00, minBet: 24, maxBet: 12000, oneRoll: false },
  lay_9: { name: "Lay 9", payout: "2:3 (5% vig)", houseEdge: 3.23, minBet: 30, maxBet: 15000, oneRoll: false },
  lay_10: { name: "Lay 10", payout: "1:2 (5% vig)", houseEdge: 2.44, minBet: 40, maxBet: 20000, oneRoll: false },
  field: { name: "Field", payout: "1:1 (2:1 on 2, 3:1 on 12)", houseEdge: 5.56, minBet: 10, maxBet: 10000, oneRoll: true },
  big_6: { name: "Big 6", payout: "1:1", houseEdge: 9.09, minBet: 10, maxBet: 10000, oneRoll: false },
  big_8: { name: "Big 8", payout: "1:1", houseEdge: 9.09, minBet: 10, maxBet: 10000, oneRoll: false },
  hard_4: { name: "Hard 4", payout: "7:1", houseEdge: 11.11, minBet: 10, maxBet: 10000, oneRoll: false },
  hard_6: { name: "Hard 6", payout: "9:1", houseEdge: 9.09, minBet: 10, maxBet: 10000, oneRoll: false },
  hard_8: { name: "Hard 8", payout: "9:1", houseEdge: 9.09, minBet: 10, maxBet: 10000, oneRoll: false },
  hard_10: { name: "Hard 10", payout: "7:1", houseEdge: 11.11, minBet: 10, maxBet: 10000, oneRoll: false },
  any_7: { name: "Any 7", payout: "4:1", houseEdge: 16.67, minBet: 10, maxBet: 10000, oneRoll: true },
  any_craps: { name: "Any Craps", payout: "7:1", houseEdge: 11.11, minBet: 10, maxBet: 10000, oneRoll: true },
  craps_2: { name: "Craps 2", payout: "30:1", houseEdge: 13.89, minBet: 10, maxBet: 10000, oneRoll: true },
  craps_3: { name: "Craps 3", payout: "15:1", houseEdge: 11.11, minBet: 10, maxBet: 10000, oneRoll: true },
  craps_12: { name: "Craps 12", payout: "30:1", houseEdge: 13.89, minBet: 10, maxBet: 10000, oneRoll: true },
  eleven: { name: "Eleven (Yo)", payout: "15:1", houseEdge: 11.11, minBet: 10, maxBet: 10000, oneRoll: true },
  horn: { name: "Horn", payout: "30:1 (2,12) / 15:1 (3,11)", houseEdge: 12.5, minBet: 40, maxBet: 40000, oneRoll: true },
  world: { name: "World/Whirl", payout: "26:5 (2,12) / 11:5 (3,11) / 0:1 (7)", houseEdge: 13.33, minBet: 50, maxBet: 50000, oneRoll: true },
};

export function useCrapsGame(initialBalance = 10000) {
  const [state, setState] = useState<CrapsGameState>({
    phase: "come_out",
    point: null,
    shooter: "You",
    roll: null,
    dice: [1, 1],
    bets: [],
    balance: initialBalance,
    lastWin: 0,
    round: 0,
  });
  const [hoveredBet, setHoveredBet] = useState<CrapsBetType | null>(null);
  const { trigger: triggerParticles } = useFullscreenParticles();

  const rollDice = useCallback(() => {
    const die1 = Math.floor(Math.random() * 6) + 1;
    const die2 = Math.floor(Math.random() * 6) + 1;
    const roll = die1 + die2;

    setState((prev) => {
      const newState = { ...prev, roll, dice: [die1, die2] as [number, number] };

      // Determine outcome
      let win = 0;
      const newBets = [...prev.bets];

      if (prev.phase === "come_out") {
        // Come out roll
        if (roll === 7 || roll === 11) {
          // Pass line wins, Don't pass loses
          newState.phase = "come_out";
          newState.point = null;
        } else if (roll === 2 || roll === 3 || roll === 12) {
          // Craps - Pass loses, Don't pass wins (12 pushes)
          newState.phase = "come_out";
          newState.point = null;
        } else {
          // Point established
          newState.phase = "point";
          newState.point = roll;
        }
      } else {
        // Point phase
        if (roll === prev.point) {
          // Point made - Pass wins, Don't pass loses
          newState.phase = "come_out";
          newState.point = null;
        } else if (roll === 7) {
          // Seven out - Pass loses, Don't pass wins
          newState.phase = "come_out";
          newState.point = null;
        }
      }

      // Resolve bets
      newBets.forEach((bet) => {
        const config = CRAPS_BET_CONFIG[bet.type];
        let betWin = 0;

        // Simplified bet resolution - in production would be more complete
        if (bet.type === "pass_line") {
          if (prev.phase === "come_out") {
            if (roll === 7 || roll === 11) betWin = bet.amount;
            else if (roll === 2 || roll === 3 || roll === 12) betWin = -bet.amount;
          } else {
            if (roll === prev.point) betWin = bet.amount;
            else if (roll === 7) betWin = -bet.amount;
          }
        } else if (bet.type === "field") {
          if ([2, 3, 4, 9, 10, 11].includes(roll)) betWin = bet.amount;
          else if (roll === 12) betWin = bet.amount * 2; // 2:1 on 12
          else if (roll === 2) betWin = bet.amount * 2; // 2:1 on 2 (some tables 3:1)
          else betWin = -bet.amount;
        }

        win += betWin;
      });

      newState.balance += win;
      newState.lastWin = win;
      newState.round += 1;
      newState.bets = newBets.filter((b) => !CRAPS_BET_CONFIG[b.type].oneRoll); // Keep non-one-roll bets

      // Trigger effects
      if (win > 0) {
        triggerParticles("bigWin", window.innerWidth / 2, window.innerHeight / 2);
        haptics.success();
        sfx.cashout();
      } else if (win < 0) {
        haptics.error();
        sfx.boom();
      }

      return newState;
    });
  }, [triggerParticles]);

  const placeBet = useCallback((type: CrapsBetType, amount: number) => {
    setState((prev) => {
      if (prev.balance < amount) return prev;
      const config = CRAPS_BET_CONFIG[type];
      if (amount < config.minBet || amount > config.maxBet) return prev;

      const existing = prev.bets.find((b) => b.type === type);
      if (existing) {
        // Add to existing bet
        return {
          ...prev,
          balance: prev.balance - amount,
          bets: prev.bets.map((b) => (b.type === type ? { ...b, amount: b.amount + amount } : b)),
        };
      }

      return {
        ...prev,
        balance: prev.balance - amount,
        bets: [...prev.bets, { type, amount, working: true }],
      };
    });
  }, []);

  const removeBet = useCallback((type: CrapsBetType) => {
    setState((prev) => {
      const bet = prev.bets.find((b) => b.type === type);
      if (!bet) return prev;
      return {
        ...prev,
        balance: prev.balance + bet.amount,
        bets: prev.bets.filter((b) => b.type !== type),
      };
    });
  }, []);

  const clearAllBets = useCallback(() => {
    setState((prev) => ({
      ...prev,
      balance: prev.balance + prev.bets.reduce((sum, b) => sum + b.amount, 0),
      bets: [],
    }));
  }, []);

  return { state, rollDice, placeBet, removeBet, clearAllBets, hoveredBet, setHoveredBet };
}

/**
 * Craps Table UI Component
 */
export interface CrapsTableProps {
  state: CrapsGameState;
  onPlaceBet: (type: CrapsBetType, amount: number) => void;
  onRemoveBet: (type: CrapsBetType) => void;
  onRoll: () => void;
  onClear: () => void;
  hoveredBet: CrapsBetType | null;
  setHoveredBet: (type: CrapsBetType | null) => void;
  className?: string;
  style?: React.CSSProperties;
}

export function CrapsTable({ state, onPlaceBet, onRemoveBet, onRoll, onClear, hoveredBet, setHoveredBet, className = "", style = {} }: CrapsTableProps) {
  const betAmounts: Partial<Record<CrapsBetType, number>> = {};
  state.bets.forEach((b) => { betAmounts[b.type] = b.amount; });

  const betTypes = Object.keys(CRAPS_BET_CONFIG) as CrapsBetType[];

  return (
    <div className={`craps-table ${className}`} style={{ background: "#0a3d1a", borderRadius: 16, padding: 20, color: "white", ...style }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, paddingBottom: 12, borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>CRAPS</h2>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.6)" }}>
            {state.phase === "come_out" ? "COME OUT ROLL" : `POINT: ${state.point}`}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.6)" }}>Balance</div>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#f5c24b" }}>{fmt(state.balance)}</div>
        </div>
      </div>

      {/* Dice */}
      <div style={{ display: "flex", justifyContent: "center", gap: 16, marginBottom: 20 }}>
        {state.dice.map((die, i) => (
          <div key={i} style={{ width: 60, height: 60, background: "white", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, fontWeight: 700, color: "#0d1117", boxShadow: "0 4px 12px rgba(0,0,0,0.3)" }}>
            {die}
          </div>
        ))}
      </div>

      {/* Betting Layout */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {/* Left Column - Pass/Don't Pass */}
        <div style={{ gridColumn: "span 1" }}>
          <BetArea
            label="PASS LINE"
            amount={betAmounts.pass_line || 0}
            onPlace={(amt) => onPlaceBet("pass_line", amt)}
            onRemove={() => onRemoveBet("pass_line")}
            hovered={hoveredBet === "pass_line"}
            onHover={() => setHoveredBet("pass_line")}
            onLeave={() => setHoveredBet(null)}
            payout="1:1"
            active={state.phase === "come_out"}
          />
          <BetArea
            label="DON'T PASS"
            amount={betAmounts.dont_pass || 0}
            onPlace={(amt) => onPlaceBet("dont_pass", amt)}
            onRemove={() => onRemoveBet("dont_pass")}
            hovered={hoveredBet === "dont_pass"}
            onHover={() => setHoveredBet("dont_pass")}
            onLeave={() => setHoveredBet(null)}
            payout="1:1"
            active={state.phase === "come_out"}
          />
        </div>

        {/* Center - Numbers */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
          {[4, 5, 6, 8, 9, 10].map((num) => (
            <NumberBetArea
              key={num}
              number={num}
              placeAmount={betAmounts[`place_${num}` as CrapsBetType] || 0}
              buyAmount={betAmounts[`buy_${num}` as CrapsBetType] || 0}
              layAmount={betAmounts[`lay_${num}` as CrapsBetType] || 0}
              onPlacePlace={(amt) => onPlaceBet(`place_${num}` as CrapsBetType, amt)}
              onPlaceBuy={(amt) => onPlaceBet(`buy_${num}` as CrapsBetType, amt)}
              onPlaceLay={(amt) => onPlaceBet(`lay_${num}` as CrapsBetType, amt)}
              onRemovePlace={() => onRemoveBet(`place_${num}` as CrapsBetType)}
              onRemoveBuy={() => onRemoveBet(`buy_${num}` as CrapsBetType)}
              onRemoveLay={() => onRemoveBet(`lay_${num}` as CrapsBetType)}
              point={state.point === num}
            />
          ))}
        </div>

        {/* Right Column - Props */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <BetArea
            label="FIELD"
            amount={betAmounts.field || 0}
            onPlace={(amt) => onPlaceBet("field", amt)}
            onRemove={() => onRemoveBet("field")}
            hovered={hoveredBet === "field"}
            onHover={() => setHoveredBet("field")}
            onLeave={() => setHoveredBet(null)}
            payout="1:1 (2:1 on 2,12)"
            oneRoll
          />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 }}>
            <BetArea label="HARD 4" amount={betAmounts.hard_4 || 0} onPlace={(amt) => onPlaceBet("hard_4", amt)} onRemove={() => onRemoveBet("hard_4")} payout="7:1" />
            <BetArea label="HARD 10" amount={betAmounts.hard_10 || 0} onPlace={(amt) => onPlaceBet("hard_10", amt)} onRemove={() => onRemoveBet("hard_10")} payout="7:1" />
            <BetArea label="HARD 6" amount={betAmounts.hard_6 || 0} onPlace={(amt) => onPlaceBet("hard_6", amt)} onRemove={() => onRemoveBet("hard_6")} payout="9:1" />
            <BetArea label="HARD 8" amount={betAmounts.hard_8 || 0} onPlace={(amt) => onPlaceBet("hard_8", amt)} onRemove={() => onRemoveBet("hard_8")} payout="9:1" />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            <BetArea label="ANY 7" amount={betAmounts.any_7 || 0} onPlace={(amt) => onPlaceBet("any_7", amt)} onRemove={() => onRemoveBet("any_7")} payout="4:1" oneRoll />
            <BetArea label="ANY CRAPS" amount={betAmounts.any_craps || 0} onPlace={(amt) => onPlaceBet("any_craps", amt)} onRemove={() => onRemoveBet("any_craps")} payout="7:1" oneRoll />
            <BetArea label="ELEVEN" amount={betAmounts.eleven || 0} onPlace={(amt) => onPlaceBet("eleven", amt)} onRemove={() => onRemoveBet("eleven")} payout="15:1" oneRoll />
          </div>
        </div>
      </div>

      {/* Controls */}
      <div style={{ display: "flex", gap: 12, marginTop: 20, paddingTop: 16, borderTop: "1px solid rgba(255,255,255,0.1)" }}>
        <button onClick={onRoll} style={{ flex: 2, padding: "16px", background: "linear-gradient(135deg, #22d3ee, #a78bfa)", border: "none", borderRadius: 12, color: "#0d1117", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>
          ROLL DICE
        </button>
        <button onClick={onClear} style={{ flex: 1, padding: "16px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, color: "rgba(255,255,255,0.7)", fontWeight: 600, fontSize: 14, cursor: "pointer" }}>
          CLEAR BETS
        </button>
      </div>
    </div>
  );
}

interface BetAreaProps {
  label: string;
  amount: number;
  onPlace: (amount: number) => void;
  onRemove: () => void;
  hovered?: boolean;
  onHover?: () => void;
  onLeave?: () => void;
  payout: string;
  active?: boolean;
  oneRoll?: boolean;
}

function BetArea({ label, amount, onPlace, onRemove, hovered = false, onHover, onLeave, payout, active, oneRoll }: BetAreaProps) {
  const [input, setInput] = useState("");

  return (
    <div
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
      style={{
        padding: 12,
        background: hovered ? "rgba(34,211,238,0.1)" : active ? "rgba(52,211,153,0.1)" : "rgba(255,255,255,0.02)",
        border: `1px solid ${hovered ? "rgba(34,211,238,0.3)" : active ? "rgba(52,211,153,0.3)" : "rgba(255,255,255,0.05)"}`,
        borderRadius: 8,
        cursor: "pointer",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <span style={{ fontWeight: 600, fontSize: 12, color: oneRoll ? "#f472b6" : "white" }}>{label}</span>
        {oneRoll && <span style={{ fontSize: 10, color: "#f472b6", background: "rgba(244,114,182,0.2)", padding: "1px 4px", borderRadius: 3 }}>ONE ROLL</span>}
      </div>
      {amount > 0 ? (
        <div style={{ display: "flex", gap: 4, marginBottom: 8 }}>
          <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 16, color: "#f5c24b", flex: 1 }}>{fmt(amount)}</span>
          <button onClick={onRemove} style={{ padding: "4px 8px", background: "rgba(239,68,68,0.2)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 4, color: "#ef4444", fontSize: 10, cursor: "pointer" }}>REMOVE</button>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 4 }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && input && onPlace(Number(input))}
            placeholder="Bet amount"
            style={{ flex: 1, padding: "6px 8px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 4, color: "white", fontSize: 12 }}
          />
          <button onClick={() => input && onPlace(Number(input))} style={{ padding: "6px 12px", background: "linear-gradient(135deg, #22d3ee, #a78bfa)", border: "none", borderRadius: 4, color: "#0d1117", fontWeight: 600, fontSize: 12, cursor: "pointer" }}>PLACE</button>
        </div>
      )}
      <div style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>Pays {payout}</div>
    </div>
  );
}

interface NumberBetAreaProps {
  number: number;
  placeAmount: number;
  buyAmount: number;
  layAmount: number;
  onPlacePlace: (amount: number) => void;
  onPlaceBuy: (amount: number) => void;
  onPlaceLay: (amount: number) => void;
  onRemovePlace: () => void;
  onRemoveBuy: () => void;
  onRemoveLay: () => void;
  point: boolean;
}

function NumberBetArea({ number, placeAmount, buyAmount, layAmount, onPlacePlace, onPlaceBuy, onPlaceLay, onRemovePlace, onRemoveBuy, onRemoveLay, point }: NumberBetAreaProps) {
  const [placeInput, setPlaceInput] = useState("");
  const [buyInput, setBuyInput] = useState("");
  const [layInput, setLayInput] = useState("");

  const placePayouts: Record<number, string> = { 4: "9:5", 5: "7:5", 6: "7:6", 8: "7:6", 9: "7:5", 10: "9:5" };

  return (
    <div style={{ padding: 8, background: point ? "rgba(245,194,75,0.15)" : "rgba(255,255,255,0.02)", border: `1px solid ${point ? "rgba(245,194,75,0.5)" : "rgba(255,255,255,0.05)"}`, borderRadius: 8, textAlign: "center" }}>
      <div style={{ fontSize: 24, fontWeight: 700, color: point ? "#f5c24b" : "white", marginBottom: 8 }}>{number}</div>
      {point && <div style={{ fontSize: 10, color: "#f5c24b", marginBottom: 8 }}>● POINT</div>}

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {/* Place */}
        <div style={{ display: "flex", gap: 4, fontSize: 11 }}>
          <span style={{ color: "rgba(255,255,255,0.5)", width: 40 }}>PLACE</span>
          {placeAmount > 0 ? (
            <>
              <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, color: "#f5c24b", flex: 1 }}>{fmt(placeAmount)}</span>
              <button onClick={onRemovePlace} aria-label="clear place" style={{ padding: "2px 6px", background: "rgba(239,68,68,0.2)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 3, color: "#ef4444", fontSize: 10, cursor: "pointer" }}>×</button>
            </>
          ) : (
            <>
              <input value={placeInput} onChange={(e) => setPlaceInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && placeInput && onPlacePlace(Number(placeInput))} placeholder="Bet" style={{ flex: 1, padding: "4px 6px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 3, color: "white", fontSize: 11 }} />
              <button onClick={() => placeInput && onPlacePlace(Number(placeInput))} style={{ padding: "4px 8px", background: "#34d399", border: "none", borderRadius: 3, color: "#0d1117", fontSize: 10, fontWeight: 600, cursor: "pointer" }}>PLACE</button>
            </>
          )}
          <span style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>Pays {placePayouts[number]}</span>
        </div>

        {/* Buy */}
        <div style={{ display: "flex", gap: 4, fontSize: 11 }}>
          <span style={{ color: "rgba(255,255,255,0.5)", width: 40 }}>BUY</span>
          {buyAmount > 0 ? (
            <>
              <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, color: "#f5c24b", flex: 1 }}>{fmt(buyAmount)}</span>
              <button onClick={onRemoveBuy} aria-label="clear buy" style={{ padding: "2px 6px", background: "rgba(239,68,68,0.2)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 3, color: "#ef4444", fontSize: 10, cursor: "pointer" }}>×</button>
            </>
          ) : (
            <>
              <input value={buyInput} onChange={(e) => setBuyInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && buyInput && onPlaceBuy(Number(buyInput))} placeholder="Bet" style={{ flex: 1, padding: "4px 6px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 3, color: "white", fontSize: 11 }} />
              <button onClick={() => buyInput && onPlaceBuy(Number(buyInput))} style={{ padding: "4px 8px", background: "#a78bfa", border: "none", borderRadius: 3, color: "#0d1117", fontSize: 10, fontWeight: 600, cursor: "pointer" }}>BUY</button>
            </>
          )}
          <span style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>True Odds (5% vig)</span>
        </div>

        {/* Lay */}
        <div style={{ display: "flex", gap: 4, fontSize: 11 }}>
          <span style={{ color: "rgba(255,255,255,0.5)", width: 40 }}>LAY</span>
          {layAmount > 0 ? (
            <>
              <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, color: "#f5c24b", flex: 1 }}>{fmt(layAmount)}</span>
              <button onClick={onRemoveLay} aria-label="clear lay" style={{ padding: "2px 6px", background: "rgba(239,68,68,0.2)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 3, color: "#ef4444", fontSize: 10, cursor: "pointer" }}>×</button>
            </>
          ) : (
            <>
              <input value={layInput} onChange={(e) => setLayInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && layInput && onPlaceLay(Number(layInput))} placeholder="Bet" style={{ flex: 1, padding: "4px 6px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 3, color: "white", fontSize: 11 }} />
              <button onClick={() => layInput && onPlaceLay(Number(layInput))} style={{ padding: "4px 8px", background: "#f472b6", border: "none", borderRadius: 3, color: "#0d1117", fontSize: 10, fontWeight: 600, cursor: "pointer" }}>LAY</button>
            </>
          )}
          <span style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>True Odds (5% vig)</span>
        </div>
      </div>
    </div>
  );
}

/**
 * SIC BO - Enhanced with triple animation
 */
export type SicBoBetType =
  | "small" | "big"
  | "odd" | "even"
  | "specific_triple_1" | "specific_triple_2" | "specific_triple_3" | "specific_triple_4" | "specific_triple_5" | "specific_triple_6"
  | "any_triple"
  | "total_4" | "total_5" | "total_6" | "total_7" | "total_8" | "total_9" | "total_10" | "total_11" | "total_12" | "total_13" | "total_14" | "total_15" | "total_16" | "total_17"
  | "double_1" | "double_2" | "double_3" | "double_4" | "double_5" | "double_6"
  | "combination_1_2" | "combination_1_3" | "combination_1_4" | "combination_1_5" | "combination_1_6"
  | "combination_2_3" | "combination_2_4" | "combination_2_5" | "combination_2_6"
  | "combination_3_4" | "combination_3_5" | "combination_3_6"
  | "combination_4_5" | "combination_4_6"
  | "combination_5_6"
  | "single_1" | "single_2" | "single_3" | "single_4" | "single_5" | "single_6";

export interface SicBoBet {
  type: SicBoBetType;
  amount: number;
}

export interface SicBoState {
  dice: [number, number, number];
  bets: SicBoBet[];
  balance: number;
  lastWin: number;
  rolling: boolean;
  tripleAnimation: boolean;
}

const SIC_BO_PAYOUTS: Record<SicBoBetType, { name: string; payout: number; probability: number }> = {
  small: { name: "Small (4-10)", payout: 1, probability: 0.4861 },
  big: { name: "Big (11-17)", payout: 1, probability: 0.4861 },
  odd: { name: "Odd", payout: 1, probability: 0.4861 },
  even: { name: "Even", payout: 1, probability: 0.4861 },
  specific_triple_1: { name: "Triple 1", payout: 180, probability: 0.0046 },
  specific_triple_2: { name: "Triple 2", payout: 180, probability: 0.0046 },
  specific_triple_3: { name: "Triple 3", payout: 180, probability: 0.0046 },
  specific_triple_4: { name: "Triple 4", payout: 180, probability: 0.0046 },
  specific_triple_5: { name: "Triple 5", payout: 180, probability: 0.0046 },
  specific_triple_6: { name: "Triple 6", payout: 180, probability: 0.0046 },
  any_triple: { name: "Any Triple", payout: 30, probability: 0.0278 },
  total_4: { name: "Total 4", payout: 60, probability: 0.0139 },
  total_5: { name: "Total 5", payout: 30, probability: 0.0278 },
  total_6: { name: "Total 6", payout: 17, probability: 0.0463 },
  total_7: { name: "Total 7", payout: 12, probability: 0.0694 },
  total_8: { name: "Total 8", payout: 8, probability: 0.0972 },
  total_9: { name: "Total 9", payout: 6, probability: 0.1157 },
  total_10: { name: "Total 10", payout: 6, probability: 0.125 },
  total_11: { name: "Total 11", payout: 6, probability: 0.125 },
  total_12: { name: "Total 12", payout: 6, probability: 0.1157 },
  total_13: { name: "Total 13", payout: 8, probability: 0.0972 },
  total_14: { name: "Total 14", payout: 12, probability: 0.0694 },
  total_15: { name: "Total 15", payout: 17, probability: 0.0463 },
  total_16: { name: "Total 16", payout: 30, probability: 0.0278 },
  total_17: { name: "Total 17", payout: 60, probability: 0.0139 },
  double_1: { name: "Double 1", payout: 10, probability: 0.0741 },
  double_2: { name: "Double 2", payout: 10, probability: 0.0741 },
  double_3: { name: "Double 3", payout: 10, probability: 0.0741 },
  double_4: { name: "Double 4", payout: 10, probability: 0.0741 },
  double_5: { name: "Double 5", payout: 10, probability: 0.0741 },
  double_6: { name: "Double 6", payout: 10, probability: 0.0741 },
  combination_1_2: { name: "1 & 2", payout: 5, probability: 0.1389 },
  combination_1_3: { name: "1 & 3", payout: 5, probability: 0.1389 },
  combination_1_4: { name: "1 & 4", payout: 5, probability: 0.1389 },
  combination_1_5: { name: "1 & 5", payout: 5, probability: 0.1389 },
  combination_1_6: { name: "1 & 6", payout: 5, probability: 0.1389 },
  combination_2_3: { name: "2 & 3", payout: 5, probability: 0.1389 },
  combination_2_4: { name: "2 & 4", payout: 5, probability: 0.1389 },
  combination_2_5: { name: "2 & 5", payout: 5, probability: 0.1389 },
  combination_2_6: { name: "2 & 6", payout: 5, probability: 0.1389 },
  combination_3_4: { name: "3 & 4", payout: 5, probability: 0.1389 },
  combination_3_5: { name: "3 & 5", payout: 5, probability: 0.1389 },
  combination_3_6: { name: "3 & 6", payout: 5, probability: 0.1389 },
  combination_4_5: { name: "4 & 5", payout: 5, probability: 0.1389 },
  combination_4_6: { name: "4 & 6", payout: 5, probability: 0.1389 },
  combination_5_6: { name: "5 & 6", payout: 5, probability: 0.1389 },
  single_1: { name: "Single 1", payout: 1, probability: 0.3472 },
  single_2: { name: "Single 2", payout: 1, probability: 0.3472 },
  single_3: { name: "Single 3", payout: 1, probability: 0.3472 },
  single_4: { name: "Single 4", payout: 1, probability: 0.3472 },
  single_5: { name: "Single 5", payout: 1, probability: 0.3472 },
  single_6: { name: "Single 6", payout: 1, probability: 0.3472 },
};

export function useSicBoGame(initialBalance = 10000) {
  const [state, setState] = useState<SicBoState>({
    dice: [1, 1, 1],
    bets: [],
    balance: initialBalance,
    lastWin: 0,
    rolling: false,
    tripleAnimation: false,
  });
  const { trigger: triggerParticles } = useFullscreenParticles();

  const roll = useCallback(() => {
    setState((prev) => ({ ...prev, rolling: true, tripleAnimation: false }));

    // Simulate dice roll animation
    setTimeout(() => {
      const dice: [number, number, number] = [
        Math.floor(Math.random() * 6) + 1,
        Math.floor(Math.random() * 6) + 1,
        Math.floor(Math.random() * 6) + 1,
      ];

      const isTriple = dice[0] === dice[1] && dice[1] === dice[2];
      const isDouble = dice[0] === dice[1] || dice[1] === dice[2] || dice[0] === dice[2];
      const total = dice[0] + dice[1] + dice[2];

      // Calculate wins
      let win = 0;
      state.bets.forEach((bet) => {
        const config = SIC_BO_PAYOUTS[bet.type];
        let betWin = 0;

        // Check win conditions
        if (bet.type === "small" && total >= 4 && total <= 10 && !isTriple) betWin = bet.amount * config.payout;
        else if (bet.type === "big" && total >= 11 && total <= 17 && !isTriple) betWin = bet.amount * config.payout;
        else if (bet.type === "odd" && total % 2 === 1 && !isTriple) betWin = bet.amount * config.payout;
        else if (bet.type === "even" && total % 2 === 0 && !isTriple) betWin = bet.amount * config.payout;
        else if (bet.type.startsWith("specific_triple_") && isTriple && dice[0] === parseInt(bet.type.split("_")[2])) betWin = bet.amount * config.payout;
        else if (bet.type === "any_triple" && isTriple) betWin = bet.amount * config.payout;
        else if (bet.type.startsWith("total_") && total === parseInt(bet.type.split("_")[1])) betWin = bet.amount * config.payout;
        else if (bet.type.startsWith("double_") && isDouble && (dice[0] === parseInt(bet.type.split("_")[1]) || dice[1] === parseInt(bet.type.split("_")[1]) || dice[2] === parseInt(bet.type.split("_")[1]))) betWin = bet.amount * config.payout;
        else if (bet.type.startsWith("combination_")) {
          const [_, a, b] = bet.type.split("_").map(Number);
          if (dice.includes(a) && dice.includes(b)) betWin = bet.amount * config.payout;
        }
        else if (bet.type.startsWith("single_")) {
          const num = parseInt(bet.type.split("_")[1]);
          const count = dice.filter((d) => d === num).length;
          if (count > 0) betWin = bet.amount * config.payout * count;
        }

        win += betWin;
      });

      setState((prev) => ({
        ...prev,
        dice,
        balance: prev.balance + win,
        lastWin: win,
        rolling: false,
        tripleAnimation: isTriple,
      }));

      if (isTriple) {
        triggerParticles("jackpot", window.innerWidth / 2, window.innerHeight / 2);
        haptics.success();
        sfx.win(true);
      } else if (win > 0) {
        triggerParticles("bigWin", window.innerWidth / 2, window.innerHeight / 2);
        haptics.success();
        sfx.cashout();
      } else if (win < 0) {
        haptics.error();
        sfx.boom();
      }
    }, 1000);
  }, [state.bets, triggerParticles]);

  const placeBet = useCallback((type: SicBoBetType, amount: number) => {
    setState((prev) => {
      if (prev.balance < amount) return prev;
      const existing = prev.bets.find((b) => b.type === type);
      if (existing) {
        return { ...prev, balance: prev.balance - amount, bets: prev.bets.map((b) => (b.type === type ? { ...b, amount: b.amount + amount } : b)) };
      }
      return { ...prev, balance: prev.balance - amount, bets: [...prev.bets, { type, amount }] };
    });
  }, []);

  const clearBets = useCallback(() => {
    setState((prev) => ({ ...prev, balance: prev.balance + prev.bets.reduce((sum, b) => sum + b.amount, 0), bets: [] }));
  }, []);

  return { state, roll, placeBet, clearBets };
}

/**
 * Sic Bo Triple Animation Component
 */
export interface SicBoTripleAnimationProps {
  active: boolean;
  dice: [number, number, number];
  onComplete: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export function SicBoTripleAnimation({ active, dice, onComplete, className = "", style = {} }: SicBoTripleAnimationProps) {
  const [phase, setPhase] = useState<"zoom" | "reveal" | "celebrate" | "done">("zoom");

  useEffect(() => {
    if (!active) {
      setPhase("zoom");
      return;
    }

    const phases = [
      { phase: "zoom" as const, duration: 500 },
      { phase: "reveal" as const, duration: 800 },
      { phase: "celebrate" as const, duration: 2000 },
      { phase: "done" as const, duration: 0 },
    ];

    let index = 0;
    const run = () => {
      if (index >= phases.length) {
        onComplete();
        return;
      }
      setPhase(phases[index].phase);
      if (phases[index].duration > 0) {
        setTimeout(() => { index++; run(); }, phases[index].duration);
      } else {
        index++; run();
      }
    };
    run();
  }, [active, onComplete]);

  if (!active) return null;

  const value = dice[0];

  return (
    <div className={`sicbo-triple-animation ${className}`} style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", zIndex: 9999, background: "rgba(0,0,0,0.9)", ...style }}>
      <div style={{ transform: phase === "zoom" ? "scale(0.1)" : "scale(1)", transition: "transform 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275)" }}>
        <div style={{ fontSize: 120, fontWeight: 900, fontFamily: "var(--font-display, monospace)", color: "#f5c24b", textShadow: "0 0 60px #f5c24b", animation: phase === "reveal" ? "triple-pop 0.8s ease-out" : "none" }}>
          TRIPLE {value}!
        </div>
        <div style={{ marginTop: 24, display: "flex", gap: 16 }}>
          {dice.map((d, i) => (
            <div key={i} style={{ width: 100, height: 100, background: "white", borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 48, fontWeight: 700, color: "#0d1117", boxShadow: "0 0 30px #f5c24b", animation: phase === "celebrate" ? "dice-bounce 0.5s ease-in-out infinite alternate" : "none" }}>
              {d}
            </div>
          ))}
        </div>
        {phase === "celebrate" && (
          <div style={{ marginTop: 40, fontSize: 24, fontWeight: 700, color: "#f5c24b", animation: "gold-pulse 1s ease-in-out infinite" }}>
            PAYS 180:1
          </div>
        )}
      </div>
      <style jsx>{`
        @keyframes triple-pop {
          0% { transform: scale(0.5); opacity: 0; }
          50% { transform: scale(1.2); }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes dice-bounce {
          0% { transform: translateY(0) rotate(0deg); }
          100% { transform: translateY(-20px) rotate(5deg); }
        }
        @keyframes gold-pulse {
          0%, 100% { text-shadow: 0 0 20px #f5c24b; }
          50% { text-shadow: 0 0 40px #f5c24b, 0 0 60px #f5c24b; }
        }
      `}</style>
    </div>
  );
}

/**
 * POKER VARIANTS - Texas Hold'em, Caribbean Stud
 */
export type PokerVariant = "texas_holdem" | "caribbean_stud" | "three_card" | "pai_gow" | "let_it_ride";

export interface PokerGameState {
  variant: PokerVariant;
  playerCards: string[];
  dealerCards: string[];
  communityCards: string[];
  bets: { ante?: number; blind?: number; play?: number; trips?: number; progressive?: number };
  balance: number;
  phase: "betting" | "dealing" | "flop" | "turn" | "river" | "showdown";
  pot: number;
  lastWin: number;
}

export function usePokerGame(variant: PokerVariant, initialBalance = 10000) {
  const [state, setState] = useState<PokerGameState>({
    variant,
    playerCards: [],
    dealerCards: [],
    communityCards: [],
    bets: {},
    balance: initialBalance,
    phase: "betting",
    pot: 0,
    lastWin: 0,
  });

  const deal = useCallback(() => {
    // Simplified - in production would use proper deck
    const deck = generateDeck();
    shuffle(deck);

    const playerCards = [deck.pop()!, deck.pop()!];
    const dealerCards = [deck.pop()!, deck.pop()!];
    const communityCards = variant === "texas_holdem" ? [deck.pop()!, deck.pop()!, deck.pop()!] : [];

    setState((prev) => ({
      ...prev,
      playerCards,
      dealerCards,
      communityCards,
      phase: variant === "texas_holdem" ? "flop" : "showdown",
      pot: (prev.bets.ante || 0) * 2,
    }));
  }, [variant]);

  const placeBet = useCallback((type: keyof PokerGameState["bets"], amount: number) => {
    setState((prev) => {
      if (prev.balance < amount) return prev;
      return { ...prev, balance: prev.balance - amount, bets: { ...prev.bets, [type]: (prev.bets[type] || 0) + amount } };
    });
  }, []);

  return { state, deal, placeBet };
}

function generateDeck(): string[] {
  const suits = ["♠", "♥", "♦", "♣"];
  const ranks = ["A", "K", "Q", "J", "10", "9", "8", "7", "6", "5", "4", "3", "2"];
  return suits.flatMap((s) => ranks.map((r) => `${r}${s}`));
}

function shuffle<T>(array: T[]): void {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
}

/**
 * DRAGON TIGER - Side bets
 */
export type DragonTigerBetType =
  | "dragon"
  | "tiger"
  | "tie"
  | "dragon_odd" | "dragon_even"
  | "tiger_odd" | "tiger_even"
  | "dragon_red" | "dragon_black"
  | "tiger_red" | "tiger_black"
  | "suit_spades" | "suit_hearts" | "suit_diamonds" | "suit_clubs"
  | "big" | "small";

export interface DragonTigerBet {
  type: DragonTigerBetType;
  amount: number;
}

export interface DragonTigerState {
  dragonCard: string | null;
  tigerCard: string | null;
  bets: DragonTigerBet[];
  balance: number;
  lastWin: number;
  dealing: boolean;
}

const DRAGON_TIGER_PAYOUTS: Record<DragonTigerBetType, { name: string; payout: number }> = {
  dragon: { name: "Dragon", payout: 1 },
  tiger: { name: "Tiger", payout: 1 },
  tie: { name: "Tie", payout: 8 },
  dragon_odd: { name: "Dragon Odd", payout: 0.75 },
  dragon_even: { name: "Dragon Even", payout: 1.05 },
  tiger_odd: { name: "Tiger Odd", payout: 0.75 },
  tiger_even: { name: "Tiger Even", payout: 1.05 },
  dragon_red: { name: "Dragon Red", payout: 0.9 },
  dragon_black: { name: "Dragon Black", payout: 0.9 },
  tiger_red: { name: "Tiger Red", payout: 0.9 },
  tiger_black: { name: "Tiger Black", payout: 0.9 },
  suit_spades: { name: "Spades", payout: 3 },
  suit_hearts: { name: "Hearts", payout: 3 },
  suit_diamonds: { name: "Diamonds", payout: 3 },
  suit_clubs: { name: "Clubs", payout: 3 },
  big: { name: "Big (8-K)", payout: 1 },
  small: { name: "Small (A-6)", payout: 1 },
};

export function useDragonTigerGame(initialBalance = 10000) {
  const [state, setState] = useState<DragonTigerState>({
    dragonCard: null,
    tigerCard: null,
    bets: [],
    balance: initialBalance,
    lastWin: 0,
    dealing: false,
  });
  const { trigger: triggerParticles } = useFullscreenParticles();

  const deal = useCallback(() => {
    setState((prev) => ({ ...prev, dealing: true }));

    setTimeout(() => {
      const deck = generateDeck();
      shuffle(deck);
      const dragonCard = deck.pop()!;
      const tigerCard = deck.pop()!;

      // Determine winner
      const dragonRank = getRankValue(dragonCard[0]);
      const tigerRank = getRankValue(tigerCard[0]);
      const dragonSuit = dragonCard[1];
      const tigerSuit = tigerCard[1];

      let winner: "dragon" | "tiger" | "tie" = "tie";
      if (dragonRank > tigerRank) winner = "dragon";
      else if (tigerRank > dragonRank) winner = "tiger";

      // Calculate wins
      let win = 0;
      state.bets.forEach((bet) => {
        const config = DRAGON_TIGER_PAYOUTS[bet.type];
        let betWin = 0;

        if (bet.type === "dragon" && winner === "dragon") betWin = bet.amount * config.payout;
        else if (bet.type === "tiger" && winner === "tiger") betWin = bet.amount * config.payout;
        else if (bet.type === "tie" && winner === "tie") betWin = bet.amount * config.payout;
        else if (bet.type === "dragon_odd" && winner === "dragon" && dragonRank % 2 === 1) betWin = bet.amount * config.payout;
        else if (bet.type === "dragon_even" && winner === "dragon" && dragonRank % 2 === 0) betWin = bet.amount * config.payout;
        else if (bet.type === "tiger_odd" && winner === "tiger" && tigerRank % 2 === 1) betWin = bet.amount * config.payout;
        else if (bet.type === "tiger_even" && winner === "tiger" && tigerRank % 2 === 0) betWin = bet.amount * config.payout;
        else if (bet.type === "dragon_red" && winner === "dragon" && ["♥", "♦"].includes(dragonSuit)) betWin = bet.amount * config.payout;
        else if (bet.type === "dragon_black" && winner === "dragon" && ["♠", "♣"].includes(dragonSuit)) betWin = bet.amount * config.payout;
        else if (bet.type === "tiger_red" && winner === "tiger" && ["♥", "♦"].includes(tigerSuit)) betWin = bet.amount * config.payout;
        else if (bet.type === "tiger_black" && winner === "tiger" && ["♠", "♣"].includes(tigerSuit)) betWin = bet.amount * config.payout;
        else if (bet.type.startsWith("suit_") && winner !== "tie") {
          const suit = bet.type.split("_")[1];
          const winSuit = winner === "dragon" ? dragonSuit : tigerSuit;
          if (winSuit === suit) betWin = bet.amount * config.payout;
        }
        else if (bet.type === "big" && winner !== "tie") {
          const winRank = winner === "dragon" ? dragonRank : tigerRank;
          if (winRank >= 8) betWin = bet.amount * config.payout;
        }
        else if (bet.type === "small" && winner !== "tie") {
          const winRank = winner === "dragon" ? dragonRank : tigerRank;
          if (winRank <= 6) betWin = bet.amount * config.payout;
        }

        win += betWin;
      });

      setState((prev) => ({
        ...prev,
        dragonCard,
        tigerCard,
        balance: prev.balance + win,
        lastWin: win,
        dealing: false,
      }));

      if (win > 0) {
        triggerParticles("bigWin", window.innerWidth / 2, window.innerHeight / 2);
        haptics.success();
        sfx.cashout();
      } else if (win < 0) {
        haptics.error();
        sfx.boom();
      }
    }, 1200);
  }, [state.bets, triggerParticles]);

  const placeBet = useCallback((type: DragonTigerBetType, amount: number) => {
    setState((prev) => {
      if (prev.balance < amount) return prev;
      const existing = prev.bets.find((b) => b.type === type);
      if (existing) {
        return { ...prev, balance: prev.balance - amount, bets: prev.bets.map((b) => (b.type === type ? { ...b, amount: b.amount + amount } : b)) };
      }
      return { ...prev, balance: prev.balance - amount, bets: [...prev.bets, { type, amount }] };
    });
  }, []);

  const clearBets = useCallback(() => {
    setState((prev) => ({ ...prev, balance: prev.balance + prev.bets.reduce((sum, b) => sum + b.amount, 0), bets: [] }));
  }, []);

  return { state, deal, placeBet, clearBets };
}

function getRankValue(rank: string): number {
  const values: Record<string, number> = { A: 14, K: 13, Q: 12, J: 11, "10": 10, "9": 9, "8": 8, "7": 7, "6": 6, "5": 5, "4": 4, "3": 3, "2": 2 };
  return values[rank] || 0;
}
