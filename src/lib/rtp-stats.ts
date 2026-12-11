/**
 * Live RTP / Statistics Engine
 *
 * Real-time return-to-player tracking and display per game.
 * Aggregates data from Supabase and provides live updates via WebSocket.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabase as sharedSupabase } from "@/lib/supabase";

/**
 * CHANGED: every round in this project lives in the single `tcg_game_rounds` table, keyed by a
 * `game` column — there are no per-game `tcg_*_rounds` tables. Row-level security on that table
 * only ever returns the signed-in player's own rows, so with the browser client these numbers are
 * that player's personal RTP. Pass a service-role client to `rtpEngine.initialize()` from a server
 * context to get true house-wide figures.
 */
const ROUNDS_TABLE = "tcg_game_rounds";
const ROUNDS_COLUMNS = "id,user_id,game,stake_value,payout_value,won,created_at";

export interface GameStats {
  gameId: string;
  gameName: string;
  category: "slots" | "points" | "cards" | "tables" | "arcade";

  // Lifetime stats
  totalRounds: number;
  totalWagered: number;
  totalPaidOut: number;
  rtp: number; // 0-1

  // Recent window (last 24h)
  recentRounds: number;
  recentWagered: number;
  recentPaidOut: number;
  recentRtp: number;

  // Current session (since player joined)
  sessionRounds: number;
  sessionWagered: number;
  sessionPaidOut: number;
  sessionRtp: number;

  // Volatility indicators
  maxWinMultiplier: number;
  avgWinMultiplier: number;
  hitFrequency: number; // wins / rounds

  // Big wins (last 100)
  bigWins: BigWin[];

  lastUpdated: number;
}

export interface BigWin {
  id: string;
  gameId: string;
  userId: string;
  username?: string;
  stake: number;
  payout: number;
  multiplier: number;
  timestamp: number;
  isDemo: boolean;
}

export interface PlayerStats {
  userId: string;
  gameId: string;
  rounds: number;
  wagered: number;
  won: number;
  net: number;
  rtp: number;
  biggestWin: { multiplier: number; payout: number; timestamp: number } | null;
  biggestLoss: { stake: number; timestamp: number } | null;
  currentStreak: { type: "win" | "loss"; count: number };
  longestWinStreak: number;
  longestLossStreak: number;
  favoriteGames: { gameId: string; rounds: number }[];
  lastPlayed: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  avatar?: string;
  score: number; // net profit or wagered volume
  metric: "profit" | "volume" | "biggest_win" | "win_streak";
  period: "daily" | "weekly" | "monthly" | "all_time";
  gameId?: string;
}

class RTPStatsEngine {
  private supabase: SupabaseClient = sharedSupabase;
  private statsCache = new Map<string, GameStats>();
  private subscribers = new Map<string, Set<(stats: GameStats) => void>>();
  private updateInterval: NodeJS.Timeout | null = null;

  /**
   * Swap in another client — a service-role client on the server returns house-wide rows,
   * the default browser client only ever sees the signed-in player's own rounds.
   */
  initialize(supabaseUrl: string, supabaseKey: string): void {
    this.supabase = createClient(supabaseUrl, supabaseKey);
    this.startPeriodicUpdates();
  }

  /** Use a ready-made client (handy for server-side service-role access). */
  setClient(client: SupabaseClient): void {
    this.supabase = client;
  }

  private startPeriodicUpdates(): void {
    if (this.updateInterval) return;
    // Only games somebody is actually watching are re-read, every 30 seconds.
    this.updateInterval = setInterval(() => {
      const watched = Array.from(this.subscribers.keys());
      void Promise.all(watched.map((id) => this.refreshGameStats(id)));
    }, 30000);
  }

  private async refreshAllStats(): Promise<void> {
    try {
      const watched = Array.from(this.subscribers.keys());
      const gameIds = watched.length > 0 ? watched : KNOWN_GAME_IDS;
      await Promise.all(gameIds.map((id) => this.refreshGameStats(id)));
    } catch (error) {
      console.error("[RTP] Failed to refresh stats:", error);
    }
  }

  private async refreshGameStats(gameId: string): Promise<void> {
    try {
      const base = () =>
        this.supabase.from(ROUNDS_TABLE).select(ROUNDS_COLUMNS).eq("game", gameId);

      const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

      const [lifetime, recent, bigWins] = await Promise.all([
        base().order("created_at", { ascending: false }).limit(1000),
        base().gte("created_at", dayAgo).order("created_at", { ascending: false }).limit(1000),
        base().gt("payout_value", 0).order("payout_value", { ascending: false }).limit(100),
      ]);

      const stats = this.computeStats(
        gameId,
        lifetime.data ?? [],
        recent.data ?? [],
        bigWins.data ?? [],
      );
      // Keep any live session counters the game components already pushed in.
      const previous = this.statsCache.get(gameId);
      const merged: GameStats = previous
        ? {
            ...stats,
            sessionRounds: previous.sessionRounds,
            sessionWagered: previous.sessionWagered,
            sessionPaidOut: previous.sessionPaidOut,
            sessionRtp: previous.sessionRtp,
          }
        : stats;
      this.statsCache.set(gameId, merged);
      this.notifySubscribers(gameId, merged);
    } catch (error) {
      console.error(`[RTP] Failed to refresh ${gameId}:`, error);
    }
  }

  private computeStats(
    gameId: string,
    lifetime: any[],
    recent: any[],
    bigWins: any[]
  ): GameStats {
    const gameName = this.getGameName(gameId);
    const category = this.getGameCategory(gameId);

    const compute = (rounds: any[]) => {
      const totalRounds = rounds.length;
      const totalWagered = rounds.reduce((sum, r) => sum + Number(r.stake_value || 0), 0);
      const totalPaidOut = rounds.reduce((sum, r) => sum + Number(r.payout_value || 0), 0);
      const rtp = totalWagered > 0 ? totalPaidOut / totalWagered : 0;

      const wins = rounds.filter((r) => Number(r.payout_value || 0) > Number(r.stake_value || 0));
      const hitFrequency = totalRounds > 0 ? wins.length / totalRounds : 0;

      const multipliers = wins.map((r) => Number(r.payout_value || 0) / Number(r.stake_value || 1));
      const maxWinMultiplier = multipliers.length > 0 ? Math.max(...multipliers) : 0;
      const avgWinMultiplier = multipliers.length > 0
        ? multipliers.reduce((a, b) => a + b, 0) / multipliers.length
        : 0;

      return { totalRounds, totalWagered, totalPaidOut, rtp, hitFrequency, maxWinMultiplier, avgWinMultiplier };
    };

    const lifetimeStats = compute(lifetime);
    const recentStats = compute(recent);

    const formattedBigWins: BigWin[] = bigWins.map((w) => ({
      id: w.id,
      gameId,
      userId: w.user_id,
      stake: Number(w.stake_value || 0),
      payout: Number(w.payout_value || 0),
      multiplier: Number(w.payout_value || 0) / Number(w.stake_value || 1),
      timestamp: new Date(w.created_at).getTime(),
      isDemo: false, // Would need to check from round data
    }));

    return {
      gameId,
      gameName,
      category,
      ...lifetimeStats,
      recentRounds: recentStats.totalRounds,
      recentWagered: recentStats.totalWagered,
      recentPaidOut: recentStats.totalPaidOut,
      recentRtp: recentStats.rtp,
      sessionRounds: 0, // Filled in by client
      sessionWagered: 0,
      sessionPaidOut: 0,
      sessionRtp: 0,
      maxWinMultiplier: lifetimeStats.maxWinMultiplier,
      avgWinMultiplier: lifetimeStats.avgWinMultiplier,
      hitFrequency: lifetimeStats.hitFrequency,
      bigWins: formattedBigWins,
      lastUpdated: Date.now(),
    };
  }

  private getGameName(gameId: string): string {
    const names: Record<string, string> = {
      crash: "Crash",
      mines: "Mines",
      plinko: "Plinko",
      dice: "Dice",
      wheel: "Wheel",
      limbo: "Limbo",
      roulette: "Roulette",
      blackjack: "Blackjack",
      baccarat: "Baccarat",
      videopoker: "Video Poker",
      sicbo: "Sic Bo",
      hilo: "Hi-Lo",
      tower: "Tower",
      coinflip: "Coin Flip",
      chicken: "Chicken",
      keno: "Keno",
      bingo: "Bingo",
      fishing: "Fishing",
      craps: "Craps",
      pokdeng: "Pok Deng",
      updown: "Up Down",
      fantan: "Fan Tan",
      horseracing: "Horse Racing",
      drill: "Drill",
      moles: "Moles",
      dragontower: "Dragon Tower",
      snakes: "Snakes",
      slide: "Slide",
      darts: "Darts",
      bars: "Bars",
      rps: "Rock Paper Scissors",
      tome: "Tome",
      fpc: "FPC",
      hilothai: "Hi-Lo Thai",
      shell: "Shell Game",
      penalty: "Penalty Shootout",
      "aztec-gold": "Aztec Gold",
      aztec: "Aztec",
      solara: "Solara",
      ayutthaya: "Ayutthaya Gold",
      mahjong: "Mahjong",
      "naga-fortune": "Naga Fortune",
      "candy-wonder": "Candy Wonder",
      pgsoft: "PG Soft",
    };
    return names[gameId] || gameId;
  }

  private getGameCategory(gameId: string): GameStats["category"] {
    const slots = ["aztec-gold", "aztec", "solara", "ayutthaya", "mahjong", "naga-fortune", "candy-wonder", "pgsoft"];
    const cards = ["upgrade", "tradeup", "casebreak"];
    const tables = ["roulette", "blackjack", "baccarat", "videopoker", "sicbo", "craps", "pokdeng", "fantan"];

    if (slots.includes(gameId)) return "slots";
    if (cards.includes(gameId)) return "cards";
    if (tables.includes(gameId)) return "tables";
    return "points";
  }

  /** Force a database re-read for one game (used when a board first mounts). */
  async refresh(gameId: string): Promise<void> {
    await this.refreshGameStats(gameId);
  }

  private emptyStats(gameId: string): GameStats {
    return {
      gameId,
      gameName: this.getGameName(gameId),
      category: this.getGameCategory(gameId),
      totalRounds: 0,
      totalWagered: 0,
      totalPaidOut: 0,
      rtp: 0,
      recentRounds: 0,
      recentWagered: 0,
      recentPaidOut: 0,
      recentRtp: 0,
      sessionRounds: 0,
      sessionWagered: 0,
      sessionPaidOut: 0,
      sessionRtp: 0,
      maxWinMultiplier: 0,
      avgWinMultiplier: 0,
      hitFrequency: 0,
      bigWins: [],
      lastUpdated: Date.now(),
    };
  }

  /**
   * Subscribe to live stats updates for a game
   */
  subscribe(gameId: string, callback: (stats: GameStats) => void): () => void {
    if (!this.subscribers.has(gameId)) {
      this.subscribers.set(gameId, new Set());
    }
    this.subscribers.get(gameId)!.add(callback);

    // Send current cached stats immediately, then read the latest rows in the background.
    const cached = this.statsCache.get(gameId);
    if (cached) {
      callback(cached);
      void this.refreshGameStats(gameId);
    } else {
      callback(this.emptyStats(gameId));
      void this.refreshGameStats(gameId);
    }
    this.startPeriodicUpdates();

    return () => {
      this.subscribers.get(gameId)?.delete(callback);
    };
  }

  private notifySubscribers(gameId: string, stats: GameStats): void {
    this.subscribers.get(gameId)?.forEach((cb) => cb(stats));
  }

  /**
   * Get current cached stats
   */
  getStats(gameId: string): GameStats | null {
    return this.statsCache.get(gameId) || null;
  }

  /**
   * Get all cached stats
   */
  getAllStats(): GameStats[] {
    return Array.from(this.statsCache.values());
  }

  /**
   * Update session stats (called from game components)
   */
  updateSessionStats(gameId: string, sessionData: Partial<GameStats>): void {
    const cached = this.statsCache.get(gameId);
    if (cached) {
      const updated = { ...cached, ...sessionData, lastUpdated: Date.now() };
      this.statsCache.set(gameId, updated);
      this.notifySubscribers(gameId, updated);
    }
  }

  /**
   * Record a round result for immediate stats update
   */
  recordRound(gameId: string, stake: number, payout: number, isDemo = false): void {
    const cached = this.statsCache.get(gameId) ?? this.emptyStats(gameId);
    this.statsCache.set(gameId, cached);

    const newRound = stake;
    const newPayout = payout;

    cached.totalRounds += 1;
    cached.totalWagered += newRound;
    cached.totalPaidOut += newPayout;
    cached.rtp = cached.totalWagered > 0 ? cached.totalPaidOut / cached.totalWagered : 0;

    cached.recentRounds += 1;
    cached.recentWagered += newRound;
    cached.recentPaidOut += newPayout;
    cached.recentRtp = cached.recentWagered > 0 ? cached.recentPaidOut / cached.recentWagered : 0;

    cached.sessionRounds += 1;
    cached.sessionWagered += newRound;
    cached.sessionPaidOut += newPayout;
    cached.sessionRtp = cached.sessionWagered > 0 ? cached.sessionPaidOut / cached.sessionWagered : 0;

    const multiplier = newRound > 0 ? newPayout / newRound : 0;
    if (multiplier > cached.maxWinMultiplier) {
      cached.maxWinMultiplier = multiplier;
    }

    // Update hit frequency
    const wins = cached.totalRounds * cached.hitFrequency + (newPayout > newRound ? 1 : 0);
    cached.hitFrequency = wins / cached.totalRounds;

    // Update avg win multiplier
    if (newPayout > newRound) {
      const totalWins = cached.totalRounds * cached.hitFrequency;
      cached.avgWinMultiplier = (cached.avgWinMultiplier * (totalWins - 1) + multiplier) / totalWins;
    }

    // Add to big wins if significant
    if (multiplier >= 10) {
      cached.bigWins.unshift({
        id: `local_${Date.now()}`,
        gameId,
        userId: "local",
        stake: newRound,
        payout: newPayout,
        multiplier,
        timestamp: Date.now(),
        isDemo,
      });
      cached.bigWins = cached.bigWins.slice(0, 100);
    }

    cached.lastUpdated = Date.now();
    this.notifySubscribers(gameId, cached);
  }

  destroy(): void {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }
    this.subscribers.clear();
    this.statsCache.clear();
  }
}

// Singleton instance
export const rtpEngine = new RTPStatsEngine();

/** Games this engine knows how to label and categorise. */
const KNOWN_GAME_IDS = [
  "crash", "mines", "plinko", "dice", "wheel", "limbo",
  "roulette", "blackjack", "baccarat", "videopoker",
  "sicbo", "hilo", "tower", "coinflip", "chicken",
  "keno", "bingo", "fishing", "craps", "pokdeng",
  "updown", "fantan", "horseracing", "drill", "moles",
  "dragontower", "snakes", "slide", "darts", "bars",
  "rps", "tome", "fpc", "hilothai", "shell", "penalty",
  "aztec-gold", "aztec", "solara", "ayutthaya", "mahjong",
  "naga-fortune", "candy-wonder", "pgsoft",
];

/**
 * Record a finished round into the live stats cache. Exported for the game framework,
 * which reports every settled round (demo rounds included, flagged so they can be filtered).
 */
export function recordRound(gameId: string, stake: number, payout: number, isDemo = false): void {
  rtpEngine.recordRound(gameId, stake, payout, isDemo);
}

/** Ask the engine to (re)read one game's stats from the database. */
export async function refreshGameStats(gameId: string): Promise<void> {
  await rtpEngine.refresh(gameId);
}

/**
 * React hook for live RTP stats
 */
export function useRTPStats(gameId: string) {
  // This would be implemented with React's useState/useEffect
  // For now, returning the engine methods
  return {
    subscribe: rtpEngine.subscribe.bind(rtpEngine),
    getStats: rtpEngine.getStats.bind(rtpEngine),
    recordRound: rtpEngine.recordRound.bind(rtpEngine),
    updateSessionStats: rtpEngine.updateSessionStats.bind(rtpEngine),
  };
}

/**
 * Format RTP for display
 */
export function formatRTP(rtp: number): string {
  return `${(rtp * 100).toFixed(2)}%`;
}

/**
 * Get RTP color class based on value
 */
export function getRTPColorClass(rtp: number): string {
  if (rtp >= 0.97) return "text-emerald-400";
  if (rtp >= 0.95) return "text-cyan-400";
  if (rtp >= 0.93) return "text-gold";
  if (rtp >= 0.90) return "text-amber-400";
  return "text-red-400";
}

/**
 * Volatility label from hit frequency and max multiplier
 */
export function getVolatilityLabel(hitFreq: number, maxMult: number): { label: string; class: string } {
  if (hitFreq > 0.4 && maxMult < 50) return { label: "Low", class: "text-emerald-400" };
  if (hitFreq > 0.25 && maxMult < 200) return { label: "Medium", class: "text-gold" };
  if (hitFreq > 0.15 && maxMult < 1000) return { label: "High", class: "text-amber-400" };
  return { label: "Extreme", class: "text-red-400" };
}