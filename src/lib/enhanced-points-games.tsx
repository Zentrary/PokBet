"use client";

/**
 * Enhanced Points Games
 *
 * Multiplayer Crash, Pattern Reveal Mines, Physics Plinko, Auto Strategies Dice, etc.
 */

import { useEffect, useRef, useState, useCallback } from "react";
import * as React from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/providers";
import { realtimeClient, BigWinEvent } from "@/lib/realtime";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { animations, haptics } from "@/lib/game-framework";
import { fmt, uid } from "@/lib/utils";
import { sfx } from "@/lib/sound";

/**
 * Crash Multiplayer - See other players cash out in real-time
 */
interface CrashPlayerCashout {
  roundId: string;
  userId: string;
  username: string;
  avatar?: string;
  cashoutMultiplier: number;
  stake: number;
  payout: number;
  timestamp: number;
  isDemo: boolean;
}

interface CrashMultiplayerState {
  players: CrashPlayerCashout[];
  currentMultiplier: number;
  busted: boolean;
  bustMultiplier: number;
  roundId: string;
  roundStartTime: number;
}

class CrashMultiplayerManager {
  private state: CrashMultiplayerState | null = null;
  private subscribers = new Set<(state: CrashMultiplayerState) => void>();
  private unsubscribeRealtime: (() => void) | null = null;
  private currentRoundId: string | null = null;

  constructor() {
    this.setupRealtime();
  }

  private setupRealtime(): void {
    this.unsubscribeRealtime = realtimeClient.on("game_state", (event) => {
      if (event.payload.gameId === "crash" && event.payload.type === "cashout") {
        this.addPlayerCashout(event.payload.data);
      }
    });
  }

  setRound(roundId: string, bustMultiplier: number): void {
    this.currentRoundId = roundId;
    this.state = {
      players: [],
      currentMultiplier: 1,
      busted: false,
      bustMultiplier,
      roundId,
      roundStartTime: Date.now(),
    };
    this.notifySubscribers();
  }

  updateMultiplier(multiplier: number): void {
    if (this.state) {
      this.state.currentMultiplier = multiplier;
      if (multiplier >= this.state.bustMultiplier) {
        this.state.busted = true;
      }
      this.notifySubscribers();
    }
  }

  addPlayerCashout(cashout: CrashPlayerCashout): void {
    if (this.state && cashout.roundId === this.currentRoundId) {
      this.state.players.push(cashout);
      this.notifySubscribers();
    }
  }

  cashout(userId: string, username: string, avatar: string | undefined, stake: number, multiplier: number, isDemo: boolean): CrashPlayerCashout | null {
    if (!this.state) return null;

    const cashout: CrashPlayerCashout = {
      roundId: this.state.roundId,
      userId,
      username,
      avatar,
      cashoutMultiplier: multiplier,
      stake,
      payout: Math.floor(stake * multiplier),
      timestamp: Date.now(),
      isDemo,
    };

    this.state.players.push(cashout);
    this.notifySubscribers();

    // Broadcast to other players
    realtimeClient.send("game:crash", "cashout", {
      gameId: "crash",
      type: "cashout",
      data: cashout,
    });
    return cashout;
  }

  getState(): CrashMultiplayerState | null {
    return this.state ? { ...this.state } : null;
  }

  subscribe(callback: (state: CrashMultiplayerState) => void): () => void {
    this.subscribers.add(callback);
    if (this.state) callback(this.state);
    return () => this.subscribers.delete(callback);
  }

  private notifySubscribers(): void {
    if (this.state) {
      this.subscribers.forEach((cb) => cb({ ...this.state! }));
    }
  }

  destroy(): void {
    this.unsubscribeRealtime?.();
    this.subscribers.clear();
    this.state = null;
  }
}

const crashMultiplayerManager = new CrashMultiplayerManager();

/**
 * React hook for Crash multiplayer
 */
export function useCrashMultiplayer() {
  const { profile } = useAuth();
  const [state, setState] = useState<CrashMultiplayerState | null>(null);
  const [myCashout, setMyCashout] = useState<CrashPlayerCashout | null>(null);

  useEffect(() => {
    const unsubscribe = crashMultiplayerManager.subscribe((s) => {
      setState(s);
    });
    return unsubscribe;
  }, []);

  const cashout = useCallback((stake: number, multiplier: number, isDemo: boolean) => {
    if (!profile) return;
    const cashout = crashMultiplayerManager.cashout(profile.id, profile.username || "Player", profile.avatar_url || undefined, stake, multiplier, isDemo);
    setMyCashout(cashout);
  }, [profile]);

  return { state, myCashout, cashout };
}


