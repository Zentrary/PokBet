"use client";

/**
 * Tournament Engine
 *
 * Scheduled competitions with:
 * - Entry fees and prize pools
 * - Multiple formats (leaderboard, knockout, sit-and-go)
 * - Real-time leaderboards
 * - Automated prize distribution
 * - Tournament lobby and registration
 */

import { useEffect, useRef, useState, useCallback } from "react";
import * as React from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/providers";
import { realtimeClient, TournamentUpdate, LeaderboardEntry } from "@/lib/realtime";

export type TournamentFormat =
  | "leaderboard"      // Highest score/profit over period
  | "knockout"         // Head-to-head elimination
  | "sit-and-go"       // Starts when full
  | "scheduled"        // Starts at specific time
  | "freeroll"         // Free entry
  | "buy-in";          // Paid entry

export type TournamentStatus =
  | "upcoming"
  | "registering"
  | "running"
  | "paused"
  | "ended"
  | "cancelled";

export type TournamentMetric =
  | "profit"           // Net profit
  | "volume"           // Total wagered
  | "biggest_win"      // Highest single win multiplier
  | "win_streak"       // Longest winning streak
  | "rounds_played"    // Most rounds played
  | "points_earned";   // Tournament points

export interface Tournament {
  id: string;
  name: string;
  description: string;
  format: TournamentFormat;
  status: TournamentStatus;
  gameIds: string[]; // Eligible games
  metric: TournamentMetric;

  // Entry
  entryFee: number; // 0 for freeroll
  currency: "points" | "coins" | "usd";
  maxParticipants: number;
  minParticipants: number;
  currentParticipants: number;

  // Prize pool
  prizePool: number;
  guaranteedPrizePool: number; // Minimum guaranteed
  prizeDistribution: PrizeTier[]; // Percentage per rank

  // Timing
  registrationStart: number;
  registrationEnd: number;
  startTime: number;
  endTime: number;
  duration: number; // ms

  // Current state
  leaderboard: LeaderboardEntry[];
  currentRound?: number;
  totalRounds?: number;

  // Metadata
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  tags: string[]; // "vip", "new-game", "high-roller", etc.
  bannerImage?: string;
  rules: string;
}

export interface PrizeTier {
  rank: number; // 1, 2, 3, or range like "4-10"
  rankEnd?: number; // For ranges
  percentage: number; // % of prize pool
  fixedAmount?: number; // Fixed amount instead of percentage
  label?: string; // "1st Place", "Top 10"
}

export interface TournamentRegistration {
  id: string;
  tournamentId: string;
  userId: string;
  username: string;
  avatar?: string;
  registeredAt: number;
  paid: boolean;
  entryFee: number;
  score: number;
  rank: number;
  prizeWon: number;
  status: "registered" | "playing" | "eliminated" | "finished" | "disqualified";
}

export interface TournamentMatch {
  id: string;
  tournamentId: string;
  round: number;
  player1Id: string;
  player2Id: string;
  player1Score: number;
  player2Score: number;
  winnerId?: string;
  status: "pending" | "playing" | "completed" | "cancelled";
  startedAt?: number;
  endedAt?: number;
}

const DEFAULT_PRIZE_DISTRIBUTION: PrizeTier[] = [
  { rank: 1, percentage: 30, label: "1st Place" },
  { rank: 2, percentage: 20, label: "2nd Place" },
  { rank: 3, percentage: 15, label: "3rd Place" },
  { rank: 4, rankEnd: 10, percentage: 20, label: "4th-10th" },
  { rank: 11, rankEnd: 25, percentage: 10, label: "11th-25th" },
  { rank: 26, rankEnd: 50, percentage: 5, label: "26th-50th" },
];

class TournamentManager {
  private tournaments = new Map<string, Tournament>();
  private registrations = new Map<string, TournamentRegistration[]>(); // tournamentId -> registrations
  private matches = new Map<string, TournamentMatch[]>(); // tournamentId -> matches
  private subscribers = new Map<string, Set<(tournament: Tournament) => void>>();
  private leaderboardSubscribers = new Map<string, Set<(entries: LeaderboardEntry[]) => void>>();
  private unsubscribeRealtime: (() => void) | null = null;

  constructor() {
    this.setupRealtime();
    this.loadTournaments();
  }

  private setupRealtime(): void {
    this.unsubscribeRealtime = realtimeClient.on("tournament_update", (event) => {
      const update = event.payload;
      const tournament = this.tournaments.get(update.tournamentId);
      if (tournament) {
        // Update tournament with real-time data
        tournament.status = update.status;
        tournament.prizePool = update.prizePool;
        tournament.currentParticipants = update.participants;
        tournament.leaderboard = update.leaderboard || [];
        tournament.updatedAt = Date.now();
        this.notifySubscribers(update.tournamentId, tournament);
        this.notifyLeaderboardSubscribers(update.tournamentId, update.leaderboard || []);
      }
    });
  }

  private async loadTournaments(): Promise<void> {
    // In production, fetch from Supabase
    // For now, create some sample tournaments
    this.createSampleTournaments();
  }

  private createSampleTournaments(): void {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;

    const sampleTournaments: Tournament[] = [
      {
        id: "daily-crash-challenge",
        name: "Daily Crash Challenge",
        description: "Highest Crash multiplier wins! Play Crash and hit the biggest multiplier.",
        format: "leaderboard",
        status: "running",
        gameIds: ["crash"],
        metric: "biggest_win",
        entryFee: 100,
        currency: "points",
        maxParticipants: 500,
        minParticipants: 10,
        currentParticipants: 234,
        prizePool: 23400,
        guaranteedPrizePool: 10000,
        prizeDistribution: DEFAULT_PRIZE_DISTRIBUTION,
        registrationStart: now - day,
        registrationEnd: now + day,
        startTime: now - day,
        endTime: now + day,
        duration: day,
        leaderboard: [],
        createdBy: "system",
        createdAt: now - day * 2,
        updatedAt: now,
        tags: ["daily", "crash"],
        rules: "Highest single Crash multiplier during tournament period wins. Minimum 10 rounds required.",
      },
      {
        id: "weekly-slots-championship",
        name: "Weekly Slots Championship",
        description: "Spin to win! Highest net profit across all slot games.",
        format: "leaderboard",
        status: "registering",
        gameIds: ["aztec-gold", "aztec", "solara", "ayutthaya", "mahjong", "naga-fortune", "candy-wonder"],
        metric: "profit",
        entryFee: 500,
        currency: "points",
        maxParticipants: 1000,
        minParticipants: 50,
        currentParticipants: 567,
        prizePool: 283500,
        guaranteedPrizePool: 100000,
        prizeDistribution: DEFAULT_PRIZE_DISTRIBUTION,
        registrationStart: now - day * 2,
        registrationEnd: now + day * 5,
        startTime: now + day,
        endTime: now + day * 8,
        duration: day * 7,
        leaderboard: [],
        createdBy: "system",
        createdAt: now - day * 3,
        updatedAt: now,
        tags: ["weekly", "slots", "high-roller"],
        rules: "Net profit across all eligible slot games. Minimum 100 rounds required.",
      },
      {
        id: "freeroll-mines-madness",
        name: "Mines Madness Freeroll",
        description: "Free entry! Most Mines rounds survived wins.",
        format: "leaderboard",
        status: "upcoming",
        gameIds: ["mines"],
        metric: "rounds_played",
        entryFee: 0,
        currency: "points",
        maxParticipants: 2000,
        minParticipants: 20,
        currentParticipants: 1234,
        prizePool: 50000,
        guaranteedPrizePool: 50000,
        prizeDistribution: [
          { rank: 1, percentage: 25, label: "1st Place" },
          { rank: 2, percentage: 15, label: "2nd Place" },
          { rank: 3, percentage: 10, label: "3rd Place" },
          { rank: 4, rankEnd: 10, percentage: 20, label: "4th-10th" },
          { rank: 11, rankEnd: 50, percentage: 15, label: "11th-50th" },
          { rank: 51, rankEnd: 100, percentage: 10, label: "51st-100th" },
          { rank: 101, rankEnd: 200, percentage: 5, label: "101st-200th" },
        ],
        registrationStart: now + day,
        registrationEnd: now + day * 2,
        startTime: now + day * 2,
        endTime: now + day * 3,
        duration: day,
        leaderboard: [],
        createdBy: "system",
        createdAt: now,
        updatedAt: now,
        tags: ["freeroll", "mines", "new-player"],
        rules: "Most Mines rounds completed (win or lose). Free entry for all players.",
      },
      {
        id: "vip-high-roller",
        name: "VIP High Roller Tournament",
        description: "Exclusive VIP tournament with massive prize pool.",
        format: "leaderboard",
        status: "registering",
        gameIds: ["crash", "mines", "plinko", "dice", "wheel", "limbo", "roulette", "blackjack", "baccarat"],
        metric: "volume",
        entryFee: 5000,
        currency: "points",
        maxParticipants: 100,
        minParticipants: 10,
        currentParticipants: 45,
        prizePool: 225000,
        guaranteedPrizePool: 200000,
        prizeDistribution: [
          { rank: 1, percentage: 40, label: "1st Place" },
          { rank: 2, percentage: 25, label: "2nd Place" },
          { rank: 3, percentage: 15, label: "3rd Place" },
          { rank: 4, rankEnd: 10, percentage: 20, label: "4th-10th" },
        ],
        registrationStart: now - day,
        registrationEnd: now + day * 6,
        startTime: now + day,
        endTime: now + day * 7,
        duration: day * 6,
        leaderboard: [],
        createdBy: "system",
        createdAt: now - day,
        updatedAt: now,
        tags: ["vip", "high-roller", "exclusive"],
        rules: "Total wagered volume across all eligible games. VIP only.",
      },
    ];

    sampleTournaments.forEach((t) => this.tournaments.set(t.id, t));
  }

  getTournament(id: string): Tournament | undefined {
    return this.tournaments.get(id);
  }

  getAllTournaments(): Tournament[] {
    return Array.from(this.tournaments.values());
  }

  getTournamentsByStatus(status: TournamentStatus): Tournament[] {
    return Array.from(this.tournaments.values()).filter((t) => t.status === status);
  }

  getTournamentsByGame(gameId: string): Tournament[] {
    return Array.from(this.tournaments.values()).filter((t) => t.gameIds.includes(gameId));
  }

  getUpcomingTournaments(limit = 10): Tournament[] {
    const now = Date.now();
    return Array.from(this.tournaments.values())
      .filter((t) => t.status === "upcoming" || t.status === "registering")
      .sort((a, b) => a.startTime - b.startTime)
      .slice(0, limit);
  }

  getRunningTournaments(): Tournament[] {
    return Array.from(this.tournaments.values()).filter((t) => t.status === "running");
  }

  getUserRegistrations(userId: string): TournamentRegistration[] {
    const regs: TournamentRegistration[] = [];
    this.registrations.forEach((tournamentRegs) => {
      const reg = tournamentRegs.find((r) => r.userId === userId);
      if (reg) regs.push(reg);
    });
    return regs;
  }

  async registerForTournament(tournamentId: string, userId: string, username: string, avatar?: string): Promise<TournamentRegistration | null> {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) throw new Error("Tournament not found");

    if (tournament.status !== "registering" && tournament.status !== "upcoming") {
      throw new Error("Registration not open");
    }

    if (tournament.currentParticipants >= tournament.maxParticipants) {
      throw new Error("Tournament full");
    }

    // Check if already registered
    const existingRegs = this.registrations.get(tournamentId) || [];
    if (existingRegs.some((r) => r.userId === userId)) {
      throw new Error("Already registered");
    }

    // Check entry fee
    if (tournament.entryFee > 0) {
      // In production, verify balance and deduct
      // For now, assume payment succeeds
    }

    const registration: TournamentRegistration = {
      id: `reg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      tournamentId,
      userId,
      username,
      avatar,
      registeredAt: Date.now(),
      paid: tournament.entryFee === 0,
      entryFee: tournament.entryFee,
      score: 0,
      rank: 0,
      prizeWon: 0,
      status: "registered",
    };

    existingRegs.push(registration);
    this.registrations.set(tournamentId, existingRegs);

    tournament.currentParticipants = existingRegs.length;
    tournament.prizePool = tournament.guaranteedPrizePool + existingRegs.length * tournament.entryFee;
    tournament.updatedAt = Date.now();

    this.notifySubscribers(tournamentId, tournament);

    // Broadcast registration
    try {
      await realtimeClient.send(`tournament:${tournamentId}`, "registration", registration);
    } catch (error) {
      console.error("[Tournament] Failed to broadcast registration:", error);
    }

    return registration;
  }

  async unregisterFromTournament(tournamentId: string, userId: string): Promise<boolean> {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) return false;

    if (tournament.status === "running" || tournament.status === "ended") {
      throw new Error("Cannot unregister after tournament starts");
    }

    const regs = this.registrations.get(tournamentId) || [];
    const idx = regs.findIndex((r) => r.userId === userId);
    if (idx === -1) return false;

    const reg = regs[idx];
    if (reg.paid && tournament.entryFee > 0) {
      // Refund entry fee
      // In production, process refund
    }

    regs.splice(idx, 1);
    this.registrations.set(tournamentId, regs);

    tournament.currentParticipants = regs.length;
    tournament.prizePool = tournament.guaranteedPrizePool + regs.length * tournament.entryFee;
    tournament.updatedAt = Date.now();

    this.notifySubscribers(tournamentId, tournament);

    return true;
  }

  updateScore(tournamentId: string, userId: string, score: number): void {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament || tournament.status !== "running") return;

    const regs = this.registrations.get(tournamentId) || [];
    const reg = regs.find((r) => r.userId === userId);
    if (!reg) return;

    // Update score based on metric
    const better = this.isBetterScore(score, reg.score, tournament.metric);
    if (better) {
      reg.score = score;
      reg.status = "playing";
    }

    // Recalculate leaderboard
    this.recalculateLeaderboard(tournamentId);
    this.notifySubscribers(tournamentId, tournament);
    this.notifyLeaderboardSubscribers(tournamentId, tournament.leaderboard);
  }

  private isBetterScore(newScore: number, oldScore: number, metric: TournamentMetric): boolean {
    // For all metrics, higher is better
    return newScore > oldScore;
  }

  private recalculateLeaderboard(tournamentId: string): void {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) return;

    const regs = this.registrations.get(tournamentId) || [];
    const sorted = [...regs].sort((a, b) => b.score - a.score);

    tournament.leaderboard = sorted.map((reg, index) => ({
      rank: index + 1,
      userId: reg.userId,
      username: reg.username,
      avatar: reg.avatar,
      score: reg.score,
      change: 0, // Would need previous rank to calculate
    }));

    // Update registration ranks
    sorted.forEach((reg, index) => {
      reg.rank = index + 1;
    });
  }

  async startTournament(tournamentId: string): Promise<boolean> {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) return false;

    if (tournament.status !== "registering" && tournament.status !== "upcoming") return false;
    if (tournament.currentParticipants < tournament.minParticipants) return false;

    tournament.status = "running";
    tournament.updatedAt = Date.now();

    // Initialize all registrations as playing
    const regs = this.registrations.get(tournamentId) || [];
    regs.forEach((reg) => {
      reg.status = "playing";
      reg.score = 0;
    });

    this.recalculateLeaderboard(tournamentId);
    this.notifySubscribers(tournamentId, tournament);
    this.notifyLeaderboardSubscribers(tournamentId, tournament.leaderboard);

    // Broadcast start
    try {
      await realtimeClient.send(`tournament:${tournamentId}`, "start", { tournamentId });
    } catch (error) {
      console.error("[Tournament] Failed to broadcast start:", error);
    }

    return true;
  }

  async endTournament(tournamentId: string): Promise<void> {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) return;

    tournament.status = "ended";
    tournament.updatedAt = Date.now();

    // Finalize leaderboard
    this.recalculateLeaderboard(tournamentId);

    // Distribute prizes
    await this.distributePrizes(tournamentId);

    // Update registration statuses
    const regs = this.registrations.get(tournamentId) || [];
    regs.forEach((reg) => {
      reg.status = "finished";
      if (reg.rank > 0 && reg.rank <= tournament.prizeDistribution.length) {
        // Calculate prize
        const tier = tournament.prizeDistribution.find(
          (p) => p.rank === reg.rank || (p.rankEnd && reg.rank >= p.rank && reg.rank <= p.rankEnd!)
        );
        if (tier) {
          if (tier.fixedAmount) {
            reg.prizeWon = tier.fixedAmount;
          } else {
            reg.prizeWon = Math.floor(tournament.prizePool * (tier.percentage / 100) / (tier.rankEnd ? tier.rankEnd - tier.rank + 1 : 1));
          }
        }
      }
    });

    this.notifySubscribers(tournamentId, tournament);
    this.notifyLeaderboardSubscribers(tournamentId, tournament.leaderboard);

    // Broadcast end
    try {
      await realtimeClient.send(`tournament:${tournamentId}`, "end", { tournamentId, leaderboard: tournament.leaderboard });
    } catch (error) {
      console.error("[Tournament] Failed to broadcast end:", error);
    }
  }

  private async distributePrizes(tournamentId: string): Promise<void> {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) return;

    const regs = this.registrations.get(tournamentId) || [];
    const sorted = [...regs].sort((a, b) => a.rank - b.rank);

    for (const tier of tournament.prizeDistribution) {
      const startRank = tier.rank;
      const endRank = tier.rankEnd || tier.rank;
      const winners = sorted.filter((r) => r.rank >= startRank && r.rank <= endRank);
      const winnerCount = winners.length;

      if (winnerCount === 0) continue;

      let prizePerWinner: number;
      if (tier.fixedAmount) {
        prizePerWinner = tier.fixedAmount;
      } else {
        const totalTierPrize = Math.floor(tournament.prizePool * (tier.percentage / 100));
        prizePerWinner = Math.floor(totalTierPrize / winnerCount);
      }

      for (const winner of winners) {
        winner.prizeWon = prizePerWinner;
        // In production, credit the prize to user's account
        console.log(`[Tournament] Prize distributed: ${winner.username} won ${prizePerWinner} points`);
      }
    }
  }

  subscribe(tournamentId: string, callback: (tournament: Tournament) => void): () => void {
    if (!this.subscribers.has(tournamentId)) {
      this.subscribers.set(tournamentId, new Set());
    }
    this.subscribers.get(tournamentId)!.add(callback);

    const tournament = this.tournaments.get(tournamentId);
    if (tournament) callback(tournament);

    return () => this.subscribers.get(tournamentId)?.delete(callback);
  }

  subscribeToLeaderboard(tournamentId: string, callback: (entries: LeaderboardEntry[]) => void): () => void {
    if (!this.leaderboardSubscribers.has(tournamentId)) {
      this.leaderboardSubscribers.set(tournamentId, new Set());
    }
    this.leaderboardSubscribers.get(tournamentId)!.add(callback);

    const tournament = this.tournaments.get(tournamentId);
    if (tournament) callback(tournament.leaderboard);

    return () => this.leaderboardSubscribers.get(tournamentId)?.delete(callback);
  }

  private notifySubscribers(tournamentId: string, tournament: Tournament): void {
    this.subscribers.get(tournamentId)?.forEach((cb) => cb(tournament));
  }

  private notifyLeaderboardSubscribers(tournamentId: string, leaderboard: LeaderboardEntry[]): void {
    this.leaderboardSubscribers.get(tournamentId)?.forEach((cb) => cb(leaderboard));
  }

  destroy(): void {
    this.unsubscribeRealtime?.();
    this.subscribers.clear();
    this.leaderboardSubscribers.clear();
    this.tournaments.clear();
    this.registrations.clear();
    this.matches.clear();
  }
}

// Singleton instance
export const tournamentManager = new TournamentManager();

/**
 * React hook for tournament
 */
export function useTournament(tournamentId: string) {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [registration, setRegistration] = useState<TournamentRegistration | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const { profile } = useAuth();

  useEffect(() => {
    setLoading(true);

    const unsubscribeTournament = tournamentManager.subscribe(tournamentId, (t) => {
      setTournament(t);
      setLoading(false);
    });

    const unsubscribeLeaderboard = tournamentManager.subscribeToLeaderboard(tournamentId, (lb) => {
      setLeaderboard(lb);
    });

    // Check user registration
    if (profile) {
      const regs = tournamentManager.getUserRegistrations(profile.id);
      const userReg = regs.find((r) => r.tournamentId === tournamentId);
      setRegistration(userReg || null);
    }

    return () => {
      unsubscribeTournament();
      unsubscribeLeaderboard();
    };
  }, [tournamentId, profile]);

  const register = useCallback(async () => {
    if (!profile) return;
    try {
      const reg = await tournamentManager.registerForTournament(tournamentId, profile.id, profile.username || "Player", profile.avatar_url ?? undefined);
      setRegistration(reg);
    } catch (error: any) {
      throw error;
    }
  }, [tournamentId, profile]);

  const unregister = useCallback(async () => {
    if (!profile) return;
    try {
      await tournamentManager.unregisterFromTournament(tournamentId, profile.id);
      setRegistration(null);
    } catch (error: any) {
      throw error;
    }
  }, [tournamentId, profile]);

  return { tournament, registration, leaderboard, loading, register, unregister };
}

/**
 * React hook for tournament list
 */
export function useTournamentList(filters?: { status?: TournamentStatus; gameId?: string; tag?: string }) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);

    let filtered = tournamentManager.getAllTournaments();

    if (filters?.status) {
      filtered = filtered.filter((t) => t.status === filters.status);
    }
    if (filters?.gameId) {
      filtered = filtered.filter((t) => t.gameIds.includes(filters.gameId!));
    }
    if (filters?.tag) {
      filtered = filtered.filter((t) => t.tags.includes(filters.tag!));
    }

    // Sort: running first, then registering, then upcoming, then ended
    const statusOrder: Record<TournamentStatus, number> = {
      running: 0,
      registering: 1,
      upcoming: 2,
      paused: 3,
      ended: 4,
      cancelled: 5,
    };
    filtered.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);

    setTournaments(filtered);
    setLoading(false);
  }, [filters?.status, filters?.gameId, filters?.tag]);

  return { tournaments, loading };
}

/**
 * Tournament Card Component
 */
export interface TournamentCardProps {
  tournament: Tournament;
  registration?: TournamentRegistration | null;
  onClick?: () => void;
  onRegister?: () => void;
  onUnregister?: () => void;
  className?: string;
  style?: React.CSSProperties;
  compact?: boolean;
}

export function TournamentCard({
  tournament,
  registration,
  onClick,
  onRegister,
  onUnregister,
  className = "",
  style = {},
  compact = false,
}: TournamentCardProps) {
  const { profile } = useAuth();
  const isRegistered = !!registration;
  const canRegister = profile && tournament.status === "registering" && tournament.currentParticipants < tournament.maxParticipants;
  const isFull = tournament.currentParticipants >= tournament.maxParticipants;
  const isVipOnly = tournament.tags.includes("vip");
  const isVip = profile?.status === "vip" || profile?.role === "admin";

  const formatNumber = (num: number) => {
    if (num >= 1e6) return (num / 1e6).toFixed(1) + "M";
    if (num >= 1e3) return (num / 1e3).toFixed(1) + "K";
    return num.toLocaleString();
  };

  const formatTime = (timestamp: number) => {
    const diff = timestamp - Date.now();
    if (diff <= 0) return "Live";
    if (diff < 60000) return `${Math.floor(diff / 1000)}s`;
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h`;
    return `${Math.floor(diff / 86400000)}d`;
  };

  const statusColors: Record<TournamentStatus, string> = {
    upcoming: "#22d3ee",
    registering: "#f5c24b",
    running: "#34d399",
    paused: "#f472b6",
    ended: "#a78bfa",
    cancelled: "#ef4444",
  };

  const statusLabels: Record<TournamentStatus, string> = {
    upcoming: "Upcoming",
    registering: "Registering",
    running: "Live",
    paused: "Paused",
    ended: "Ended",
    cancelled: "Cancelled",
  };

  if (compact) {
    return (
      <div
        className={`tournament-card tournament-card--compact ${className}`}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: 12,
          background: "rgba(255,255,255,0.02)",
          border: "1px solid rgba(255,255,255,0.05)",
          borderRadius: 8,
          cursor: onClick ? "pointer" : "default",
          ...style,
        }}
        onClick={onClick}
      >
        <div style={{ width: 40, height: 40, borderRadius: 8, background: "linear-gradient(135deg, #22d3ee, #a78bfa)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0 }}>
          {getTournamentEmoji(tournament.format)}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {tournament.name}
          </div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", display: "flex", gap: 12, marginTop: 2 }}>
            <span>💰 {formatNumber(tournament.prizePool)}</span>
            <span>👥 {tournament.currentParticipants}/{tournament.maxParticipants}</span>
            <span style={{ color: statusColors[tournament.status] }}>{statusLabels[tournament.status]}</span>
          </div>
        </div>
        {tournament.entryFee > 0 && (
          <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 600, fontSize: 13, color: "#f5c24b" }}>
            {formatNumber(tournament.entryFee)} pts
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`tournament-card ${className}`}
      style={{
        padding: 16,
        background: "rgba(255,255,255,0.02)",
        border: "1px solid rgba(255,255,255,0.05)",
        borderRadius: 12,
        ...style,
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
          <div style={{ width: 48, height: 48, borderRadius: 10, background: "linear-gradient(135deg, #22d3ee, #a78bfa)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>
            {getTournamentEmoji(tournament.format)}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 16, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {tournament.name}
            </div>
            <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginTop: 2 }}>
              {tournament.description}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            style={{
              padding: "4px 10px",
              borderRadius: 20,
              fontSize: 11,
              fontWeight: 600,
              background: statusColors[tournament.status] + "22",
              color: statusColors[tournament.status],
            }}
          >
            {statusLabels[tournament.status]}
          </span>
          {isVipOnly && (
            <span style={{ padding: "4px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600, background: "#a78bfa22", color: "#a78bfa" }}>
              VIP Only
            </span>
          )}
          {tournament.entryFee === 0 && (
            <span style={{ padding: "4px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600, background: "#34d39922", color: "#34d399" }}>
              FREE
            </span>
          )}
        </div>
      </div>

      {/* Tags */}
      {tournament.tags.length > 0 && (
        <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
          {tournament.tags.map((tag) => (
            <span key={tag} style={{ fontSize: 10, padding: "2px 8px", borderRadius: 4, background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.6)", textTransform: "uppercase" }}>
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 16, padding: 12, background: "rgba(255,255,255,0.02)", borderRadius: 8 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#f5c24b" }}>
            {formatNumber(tournament.prizePool)}
          </div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>Prize Pool</div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#22d3ee" }}>
            {tournament.currentParticipants}/{tournament.maxParticipants}
          </div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>Players</div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#a78bfa" }}>
            {formatTime(tournament.startTime)}
          </div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
            {tournament.status === "running" ? "Ends In" : "Starts In"}
          </div>
        </div>
      </div>

      {/* Entry fee */}
      {tournament.entryFee > 0 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: 12, background: "rgba(245,194,75,0.1)", border: "1px solid rgba(245,194,75,0.2)", borderRadius: 8, marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>Entry Fee</div>
            <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#f5c24b" }}>
              {formatNumber(tournament.entryFee)} {tournament.currency}
            </div>
          </div>
          {tournament.guaranteedPrizePool > 0 && (
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
              Guaranteed: {formatNumber(tournament.guaranteedPrizePool)}
            </div>
          )}
        </div>
      )}

      {/* Registration status */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {isRegistered && (
          <div style={{ flex: 1, minWidth: 200, padding: 12, background: "rgba(52,211,153,0.1)", border: "1px solid rgba(52,211,153,0.2)", borderRadius: 8 }}>
            <div style={{ fontSize: 11, color: "#34d399", fontWeight: 600, marginBottom: 4 }}>Registered</div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)" }}>
              Rank: <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, color: "#34d399" }}>{registration?.rank || "—"}</span>
              {registration && registration.score > 0 && (
                <> | Score: <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 600 }}>{registration.score}</span></>
              )}
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); onUnregister?.(); }}
              style={{ marginTop: 8, padding: "6px 12px", background: "transparent", border: "1px solid rgba(239,68,68,0.5)", color: "#ef4444", borderRadius: 6, fontSize: 12, cursor: "pointer" }}
            >
              Unregister
            </button>
          </div>
        )}

        {!isRegistered && canRegister && !isVipOnly && (
          <button
            onClick={(e) => { e.stopPropagation(); onRegister?.(); }}
            style={{ flex: 1, minWidth: 200, padding: "12px 24px", background: "linear-gradient(135deg, #22d3ee, #a78bfa)", border: "none", borderRadius: 8, color: "#0d1117", fontWeight: 700, fontSize: 14, cursor: "pointer" }}
          >
            Register {tournament.entryFee > 0 ? `(${formatNumber(tournament.entryFee)} pts)` : "(Free)"}
          </button>
        )}

        {!isRegistered && canRegister && isVipOnly && !isVip && (
          <div style={{ flex: 1, minWidth: 200, padding: 12, background: "rgba(167,139,250,0.1)", border: "1px solid rgba(167,139,250,0.2)", borderRadius: 8, textAlign: "center" }}>
            <span style={{ color: "#a78bfa", fontWeight: 600 }}>VIP Only</span>
          </div>
        )}

        {!isRegistered && (!canRegister || isFull) && (
          <div style={{ flex: 1, minWidth: 200, padding: 12, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 8, textAlign: "center", color: "rgba(255,255,255,0.4)" }}>
            {isFull ? "Tournament Full" : "Registration Closed"}
          </div>
        )}
      </div>
    </div>
  );
}

function getTournamentEmoji(format: TournamentFormat): string {
  const emojis: Record<TournamentFormat, string> = {
    leaderboard: "📊",
    knockout: "⚔️",
    "sit-and-go": "🪑",
    scheduled: "📅",
    freeroll: "🆓",
    "buy-in": "💰",
  };
  return emojis[format] || "🏆";
}

/**
 * Tournament Lobby Component
 */
export interface TournamentLobbyProps {
  gameId?: string;
  className?: string;
  style?: React.CSSProperties;
}

export function TournamentLobby({ gameId, className = "", style = {} }: TournamentLobbyProps) {
  const [activeTab, setActiveTab] = useState<TournamentStatus | "all">("all");
  const { tournaments, loading } = useTournamentList({ status: activeTab === "all" ? undefined : activeTab, gameId });

  const tabs: { value: TournamentStatus | "all"; label: string }[] = [
    { value: "all", label: "All" },
    { value: "running", label: "Live" },
    { value: "registering", label: "Registering" },
    { value: "upcoming", label: "Upcoming" },
    { value: "ended", label: "Ended" },
  ];

  return (
    <div className={`tournament-lobby ${className}`} style={{ display: "flex", flexDirection: "column", gap: 16, ...style }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h2 style={{ fontSize: 20, fontWeight: 700 }}>Tournaments</h2>
        <div style={{ display: "flex", gap: 4, background: "rgba(255,255,255,0.03)", padding: 4, borderRadius: 8 }}>
          {tabs.map((tab) => (
            <button
              key={tab.value}
              onClick={() => setActiveTab(tab.value)}
              style={{
                padding: "8px 16px",
                border: "none",
                background: activeTab === tab.value ? "rgba(34,211,238,0.2)" : "transparent",
                color: activeTab === tab.value ? "#22d3ee" : "rgba(255,255,255,0.7)",
                borderRadius: 6,
                fontWeight: 600,
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tournament list */}
      {loading ? (
        <div style={{ padding: 40, textAlign: "center", color: "rgba(255,255,255,0.5)" }}>Loading tournaments...</div>
      ) : tournaments.length === 0 ? (
        <div style={{ padding: 40, textAlign: "center", color: "rgba(255,255,255,0.4)" }}>
          No tournaments found. Check back later!
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {tournaments.map((tournament) => (
            <TournamentCard
              key={tournament.id}
              tournament={tournament}
              onClick={() => window.dispatchEvent(new CustomEvent("tournament-select", { detail: { tournamentId: tournament.id } }))}
            />
          ))}
        </div>
      )}
    </div>
  );
}
