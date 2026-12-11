"use client";

/**
 * Big Win Feed & Leaderboards
 *
 * Real-time ticker of significant wins across all games.
 * Leaderboards with daily/weekly/monthly periods and multiple metrics.
 */

import { useEffect, useRef, useState, useCallback } from "react";
import * as React from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/providers";
import { realtimeClient, BigWinEvent, LeaderboardUpdate, LeaderboardEntry } from "@/lib/realtime";

export interface BigWinFeedConfig {
  minMultiplier: number;
  minPayout: number;
  maxItems: number;
  showDemo: boolean;
  gameFilter?: string[];
  autoScroll: boolean;
  scrollSpeed: number;
}

export interface LeaderboardConfig {
  metric: "profit" | "volume" | "biggest_win" | "win_streak";
  period: "daily" | "weekly" | "monthly" | "all_time";
  gameId?: string;
  limit: number;
  showCurrentUser: boolean;
}

const DEFAULT_BIG_WIN_CONFIG: BigWinFeedConfig = {
  minMultiplier: 10,
  minPayout: 1000,
  maxItems: 50,
  showDemo: false,
  autoScroll: true,
  scrollSpeed: 3000,
};

const DEFAULT_LEADERBOARD_CONFIG: LeaderboardConfig = {
  metric: "profit",
  period: "daily",
  limit: 100,
  showCurrentUser: true,
};

/**
 * Big Win Feed Manager
 */
class BigWinFeedManager {
  private wins: BigWinEvent[] = [];
  private subscribers = new Set<(wins: BigWinEvent[]) => void>();
  private config: BigWinFeedConfig;
  private unsubscribeRealtime: (() => void) | null = null;

  constructor(config: Partial<BigWinFeedConfig> = {}) {
    this.config = { ...DEFAULT_BIG_WIN_CONFIG, ...config };
    this.setupRealtime();
  }

  private setupRealtime(): void {
    this.unsubscribeRealtime = realtimeClient.on("big_win", (event) => {
      const win = event.payload;
      this.addWin(win);
    });
  }

  private addWin(win: BigWinEvent): void {
    // Filter based on config
    if (!this.config.showDemo && win.isDemo) return;
    if (win.multiplier < this.config.minMultiplier) return;
    if (win.payout < this.config.minPayout) return;
    if (this.config.gameFilter && !this.config.gameFilter.includes(win.gameId)) return;

    this.wins.unshift(win);
    if (this.wins.length > this.config.maxItems) {
      this.wins = this.wins.slice(0, this.config.maxItems);
    }

    this.notifySubscribers();
  }

  private notifySubscribers(): void {
    this.subscribers.forEach((cb) => cb([...this.wins]));
  }

  getWins(): BigWinEvent[] {
    return [...this.wins];
  }

  subscribe(callback: (wins: BigWinEvent[]) => void): () => void {
    this.subscribers.add(callback);
    callback([...this.wins]);
    return () => this.subscribers.delete(callback);
  }

  updateConfig(config: Partial<BigWinFeedConfig>): void {
    this.config = { ...this.config, ...config };
    // Re-filter existing wins
    this.wins = this.wins.filter((win) => {
      if (!this.config.showDemo && win.isDemo) return false;
      if (win.multiplier < this.config.minMultiplier) return false;
      if (win.payout < this.config.minPayout) return false;
      if (this.config.gameFilter && !this.config.gameFilter.includes(win.gameId)) return false;
      return true;
    });
    this.notifySubscribers();
  }

  destroy(): void {
    this.unsubscribeRealtime?.();
    this.subscribers.clear();
    this.wins = [];
  }
}

/**
 * Leaderboard Manager
 */
class LeaderboardManager {
  private leaderboards = new Map<string, LeaderboardUpdate>();
  private subscribers = new Map<string, Set<(lb: LeaderboardUpdate) => void>>();
  private unsubscribeRealtime: (() => void) | null = null;

  constructor() {
    this.setupRealtime();
  }

  private setupRealtime(): void {
    this.unsubscribeRealtime = realtimeClient.on("leaderboard_update", (event) => {
      const lb = { ...event.payload, lastUpdated: Date.now() };
      this.leaderboards.set(lb.leaderboardId, lb);
      this.notifySubscribers(lb.leaderboardId, lb);
    });
  }

  private getLeaderboardId(config: LeaderboardConfig): string {
    return `${config.metric}:${config.period}${config.gameId ? `:${config.gameId}` : ""}`;
  }

  private notifySubscribers(leaderboardId: string, lb: LeaderboardUpdate): void {
    this.subscribers.get(leaderboardId)?.forEach((cb) => cb(lb));
  }

  getLeaderboard(config: LeaderboardConfig): LeaderboardUpdate | null {
    const id = this.getLeaderboardId(config);
    return this.leaderboards.get(id) || null;
  }

  subscribe(config: LeaderboardConfig, callback: (lb: LeaderboardUpdate) => void): () => void {
    const id = this.getLeaderboardId(config);
    if (!this.subscribers.has(id)) {
      this.subscribers.set(id, new Set());
    }
    this.subscribers.get(id)!.add(callback);

    const current = this.leaderboards.get(id);
    if (current) callback(current);

    return () => this.subscribers.get(id)?.delete(callback);
  }

  // In production, this would be called from server-side cron jobs
  async refreshLeaderboard(config: LeaderboardConfig): Promise<void> {
    // This is a placeholder - actual implementation would query Supabase
    // and compute leaderboards server-side
    console.log("[Leaderboard] Refresh requested for:", this.getLeaderboardId(config));
  }

  destroy(): void {
    this.unsubscribeRealtime?.();
    this.subscribers.clear();
    this.leaderboards.clear();
  }
}

// Singleton instances
export const bigWinFeedManager = new BigWinFeedManager();
export const leaderboardManager = new LeaderboardManager();

/**
 * React hook for big win feed
 */
export function useBigWinFeed(config: Partial<BigWinFeedConfig> = {}) {
  const [wins, setWins] = useState<BigWinEvent[]>([]);
  const [configState, setConfigState] = useState<BigWinFeedConfig>({ ...DEFAULT_BIG_WIN_CONFIG, ...config });

  useEffect(() => {
    // Update manager config
    bigWinFeedManager.updateConfig(configState);

    const unsubscribe = bigWinFeedManager.subscribe((newWins) => {
      setWins(newWins);
    });

    return unsubscribe;
  }, [configState]);

  const updateConfig = useCallback((newConfig: Partial<BigWinFeedConfig>) => {
    setConfigState((prev) => ({ ...prev, ...newConfig }));
  }, []);

  return { wins, config: configState, updateConfig };
}

/**
 * React hook for leaderboard
 */
export function useLeaderboard(config: LeaderboardConfig) {
  const { profile } = useAuth();
  const [leaderboard, setLeaderboard] = useState<LeaderboardUpdate | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);

    const unsubscribe = leaderboardManager.subscribe(config, (lb) => {
      setLeaderboard(lb);
      setLoading(false);
    });

    // Trigger initial fetch
    leaderboardManager.refreshLeaderboard(config).catch((err) => {
      setError(err.message);
      setLoading(false);
    });

    return unsubscribe;
  }, [config.metric, config.period, config.gameId, config.limit]);

  // Find current user's entry
  const userEntry = leaderboard?.entries.find((e) => e.userId === profile?.id);
  const userRank = userEntry?.rank;

  return { leaderboard, userEntry, userRank, loading, error };
}

/**
 * Big Win Feed Component
 */
export interface BigWinFeedProps {
  config?: Partial<BigWinFeedConfig>;
  className?: string;
  style?: React.CSSProperties;
  horizontal?: boolean;
  compact?: boolean;
  onWinClick?: (win: BigWinEvent) => void;
}

export function BigWinFeed({ config, className = "", style = {}, horizontal = false, compact = false, onWinClick }: BigWinFeedProps) {
  const { wins, updateConfig } = useBigWinFeed(config);
  const containerRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);

  // Auto-scroll for horizontal mode
  useEffect(() => {
    if (!horizontal || !configState.autoScroll || paused || !containerRef.current) return;

    const container = containerRef.current;
    let animationId: number;
    let lastTime = 0;

    const scroll = (time: number) => {
      if (paused) return;
      const delta = time - lastTime;
      lastTime = time;

      const scrollAmount = (delta / 1000) * 50; // 50px per second
      container.scrollLeft += scrollAmount;

      // Loop back to start
      if (container.scrollLeft >= container.scrollWidth - container.clientWidth) {
        container.scrollLeft = 0;
      }

      animationId = requestAnimationFrame(scroll);
    };

    animationId = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(animationId);
  }, [horizontal, paused, wins.length]);

  const configState = { ...DEFAULT_BIG_WIN_CONFIG, ...config };

  if (wins.length === 0) {
    return (
      <div
        className={`big-win-feed ${className}`}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: compact ? 8 : 16,
          color: "rgba(255,255,255,0.4)",
          fontSize: compact ? 12 : 14,
          ...style,
        }}
      >
        No big wins yet. Be the first! 🎰
      </div>
    );
  }

  const formatNumber = (num: number) => {
    if (num >= 1e9) return (num / 1e9).toFixed(1) + "B";
    if (num >= 1e6) return (num / 1e6).toFixed(1) + "M";
    if (num >= 1e3) return (num / 1e3).toFixed(1) + "K";
    return num.toLocaleString();
  };

  const getTierColor = (multiplier: number) => {
    if (multiplier >= 1000) return "#ef4444"; // jackpot
    if (multiplier >= 100) return "#f472b6"; // huge
    if (multiplier >= 20) return "#f5c24b"; // big
    if (multiplier >= 10) return "#22d3ee"; // medium
    return "#34d399"; // small
  };

  const getTierLabel = (multiplier: number) => {
    if (multiplier >= 1000) return "JACKPOT";
    if (multiplier >= 100) return "MEGA";
    if (multiplier >= 20) return "BIG";
    if (multiplier >= 10) return "WIN";
    return "WIN";
  };

  return (
    <div
      ref={containerRef}
      className={`big-win-feed ${className}`}
      style={{
        display: "flex",
        gap: horizontal ? 24 : 8,
        overflow: horizontal ? "hidden" : "auto",
        padding: compact ? 8 : 12,
        background: "rgba(13,17,23,0.8)",
        border: "1px solid rgba(255,255,255,0.05)",
        borderRadius: 8,
        ...style,
      }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {wins.map((win, index) => (
        <div
          key={win.id}
          style={{
            flex: horizontal ? "0 0 auto" : "1 1 100%",
            minWidth: horizontal ? 280 : undefined,
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: compact ? 8 : 12,
            background: "rgba(255,255,255,0.02)",
            border: `1px solid ${getTierColor(win.multiplier)}44`,
            borderRadius: 8,
            cursor: onWinClick ? "pointer" : "default",
            transition: "transform 0.2s, box-shadow 0.2s",
          }}
          onClick={() => onWinClick?.(win)}
          onMouseEnter={(e) => e.currentTarget.style.transform = "translateY(-2px)"}
          onMouseLeave={(e) => e.currentTarget.style.transform = "translateY(0)"}
        >
          {/* Tier badge */}
          <span
            style={{
              fontSize: compact ? 9 : 10,
              fontWeight: 700,
              padding: "2px 6px",
              borderRadius: 4,
              background: getTierColor(win.multiplier) + "22",
              color: getTierColor(win.multiplier),
              textTransform: "uppercase",
              letterSpacing: 0.5,
              whiteSpace: "nowrap",
            }}
          >
            {getTierLabel(win.multiplier)}
          </span>

          {/* Game icon/name */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
            <span style={{ fontSize: 16 }}>{getGameEmoji(win.gameId)}</span>
            <span
              style={{
                fontWeight: 600,
                fontSize: compact ? 11 : 13,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {win.gameName}
            </span>
          </div>

          {/* Player */}
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            {win.avatar && (
              <img src={win.avatar} alt="" style={{ width: 20, height: 20, borderRadius: "50%", objectFit: "cover" }} />
            )}
            <span style={{ fontSize: compact ? 11 : 13, color: "rgba(255,255,255,0.8)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {win.username}
            </span>
          </div>

          {/* Multiplier */}
          <span
            style={{
              fontFamily: "var(--font-mono, monospace)",
              fontWeight: 700,
              fontSize: compact ? 12 : 14,
              color: getTierColor(win.multiplier),
              whiteSpace: "nowrap",
            }}
          >
            ×{win.multiplier.toFixed(win.multiplier >= 100 ? 0 : 2)}
          </span>

          {/* Payout */}
          <span
            style={{
              fontFamily: "var(--font-mono, monospace)",
              fontWeight: 600,
              fontSize: compact ? 12 : 14,
              color: "#34d399",
              whiteSpace: "nowrap",
            }}
          >
            +{formatNumber(win.payout)}
          </span>

          {/* Time */}
          <span style={{ fontSize: compact ? 9 : 10, color: "rgba(255,255,255,0.4)", whiteSpace: "nowrap" }}>
            {formatTimeAgo(win.timestamp)}
          </span>
        </div>
      ))}
    </div>
  );
}

function getGameEmoji(gameId: string): string {
  const emojis: Record<string, string> = {
    crash: "🚀",
    mines: "💣",
    plinko: "🎯",
    dice: "🎲",
    wheel: "🎡",
    limbo: "📈",
    roulette: "🎰",
    blackjack: "🃏",
    baccarat: "🎴",
    videopoker: "🎰",
    sicbo: "🎲",
    slots: "🎰",
    "aztec-gold": "🏛️",
    aztec: "🏛️",
    solara: "☀️",
    ayutthaya: "🏛️",
    mahjong: "🀄",
    "naga-fortune": "🐉",
    "candy-wonder": "🍬",
    fishing: "🎣",
    chicken: "🐔",
    tower: "🗼",
    default: "🎮",
  };
  return emojis[gameId] || emojis.default;
}

function formatTimeAgo(timestamp: number): string {
  const diff = Date.now() - timestamp;
  if (diff < 60000) return "just now";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return `${Math.floor(diff / 86400000)}d ago`;
}

/**
 * Leaderboard Component
 */
export interface LeaderboardProps {
  config: LeaderboardConfig;
  className?: string;
  style?: React.CSSProperties;
  showAvatar?: boolean;
  showChange?: boolean;
  onEntryClick?: (entry: LeaderboardEntry) => void;
}

export function Leaderboard({ config, className = "", style = {}, showAvatar = true, showChange = true, onEntryClick }: LeaderboardProps) {
  const { leaderboard, userEntry, userRank, loading, error } = useLeaderboard(config);
  const { profile } = useAuth();

  if (loading) {
    return (
      <div className={`leaderboard ${className}`} style={{ padding: 20, textAlign: "center", color: "rgba(255,255,255,0.5)", ...style }}>
        Loading leaderboard...
      </div>
    );
  }

  if (error) {
    return (
      <div className={`leaderboard ${className}`} style={{ padding: 20, textAlign: "center", color: "#ef4444", ...style }}>
        Failed to load leaderboard: {error}
      </div>
    );
  }

  if (!leaderboard || leaderboard.entries.length === 0) {
    return (
      <div className={`leaderboard ${className}`} style={{ padding: 20, textAlign: "center", color: "rgba(255,255,255,0.4)", ...style }}>
        No entries yet. Play to appear on the leaderboard!
      </div>
    );
  }

  const formatNumber = (num: number) => {
    if (num >= 1e9) return (num / 1e9).toFixed(1) + "B";
    if (num >= 1e6) return (num / 1e6).toFixed(1) + "M";
    if (num >= 1e3) return (num / 1e3).toFixed(1) + "K";
    return num.toLocaleString();
  };

  const formatScore = (score: number, metric: string) => {
    switch (metric) {
      case "profit":
      case "volume":
        return formatNumber(score);
      case "biggest_win":
        return `×${score.toFixed(2)}`;
      case "win_streak":
        return `${score} wins`;
      default:
        return formatNumber(score);
    }
  };

  const metricLabels: Record<string, string> = {
    profit: "Net Profit",
    volume: "Wagered Volume",
    biggest_win: "Biggest Win",
    win_streak: "Win Streak",
  };

  return (
    <div className={`leaderboard ${className}`} style={{ ...style }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 14 }}>{metricLabels[config.metric] || config.metric}</div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", textTransform: "capitalize" }}>{config.period}</div>
        </div>
        {config.gameId && (
          <span style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", background: "rgba(255,255,255,0.05)", padding: "2px 8px", borderRadius: 4 }}>
            {config.gameId}
          </span>
        )}
      </div>

      {/* User's position banner */}
      {config.showCurrentUser && profile && (userEntry || userRank) && (
        <div style={{ padding: "8px 16px", background: "rgba(34,211,238,0.1)", borderBottom: "1px solid rgba(34,211,238,0.2)", display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontSize: 12, color: "#22d3ee", fontWeight: 600 }}>Your Rank: #{userRank || "—"}</span>
          {userEntry && (
            <>
              <span style={{ fontSize: 12, color: "rgba(255,255,255,0.7)" }}>Score: {formatScore(userEntry.score, config.metric)}</span>
              {showChange && userEntry.change !== undefined && (
                <span style={{ fontSize: 11, color: userEntry.change > 0 ? "#34d399" : userEntry.change < 0 ? "#ef4444" : "rgba(255,255,255,0.5)" }}>
                  {userEntry.change > 0 ? "▲" : userEntry.change < 0 ? "▼" : "●"} {Math.abs(userEntry.change)}
                </span>
              )}
            </>
          )}
        </div>
      )}

      {/* Entries */}
      <div style={{ maxHeight: 400, overflowY: "auto" }}>
        {leaderboard.entries.map((entry, index) => (
          <div
            key={entry.userId}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 16px",
              borderBottom: "1px solid rgba(255,255,255,0.03)",
              background: entry.userId === profile?.id ? "rgba(34,211,238,0.05)" : index % 2 === 0 ? "rgba(255,255,255,0.01)" : "transparent",
              cursor: onEntryClick ? "pointer" : "default",
              transition: "background 0.15s",
            }}
            onClick={() => onEntryClick?.(entry)}
          >
            {/* Rank */}
            <div style={{ width: 40, textAlign: "center", fontWeight: 700, fontSize: 13, color: entry.rank <= 3 ? ["#f5c24b", "#a78bfa", "#22d3ee"][entry.rank - 1] : "rgba(255,255,255,0.7)" }}>
              #{entry.rank}
            </div>

            {/* Avatar */}
            {showAvatar && (
              <div style={{ width: 32, height: 32, borderRadius: "50%", background: "linear-gradient(135deg, #22d3ee, #a78bfa)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 600, flexShrink: 0 }}>
                {entry.avatar ? (
                  <img src={entry.avatar} alt="" style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
                ) : (
                  entry.username.charAt(0).toUpperCase()
                )}
              </div>
            )}

            {/* Username */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <span style={{ fontWeight: 600, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {entry.username}
              </span>
              {entry.userId === profile?.id && (
                <span style={{ fontSize: 10, color: "#22d3ee", marginLeft: 6 }}>You</span>
              )}
            </div>

            {/* Score */}
            <div style={{ textAlign: "right", minWidth: 100 }}>
              <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 600, fontSize: 13, color: "white" }}>
                {formatScore(entry.score, config.metric)}
              </div>
              {showChange && entry.change !== undefined && (
                <div style={{ fontSize: 10, color: entry.change > 0 ? "#34d399" : entry.change < 0 ? "#ef4444" : "rgba(255,255,255,0.5)" }}>
                  {entry.change > 0 ? "▲" : entry.change < 0 ? "▼" : "●"} {Math.abs(entry.change)}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Footer */}
      <div style={{ padding: 12, textAlign: "center", fontSize: 11, color: "rgba(255,255,255,0.4)", borderTop: "1px solid rgba(255,255,255,0.05)" }}>
        Updated {new Date(leaderboard.lastUpdated || Date.now()).toLocaleTimeString()}
      </div>
    </div>
  );
}

/**
 * Combined Big Wins + Leaderboard Widget
 */
export interface SocialWidgetProps {
  gameId?: string;
  className?: string;
  style?: React.CSSProperties;
}

export function SocialWidget({ gameId, className = "", style = {} }: SocialWidgetProps) {
  const [activeTab, setActiveTab] = useState<"wins" | "leaderboard">("wins");

  return (
    <div className={`social-widget ${className}`} style={{ display: "flex", flexDirection: "column", gap: 12, ...style }}>
      {/* Tab bar */}
      <div style={{ display: "flex", gap: 4, background: "rgba(255,255,255,0.03)", padding: 4, borderRadius: 8 }}>
        <button
          onClick={() => setActiveTab("wins")}
          style={{
            flex: 1,
            padding: "8px 12px",
            border: "none",
            background: activeTab === "wins" ? "rgba(34,211,238,0.2)" : "transparent",
            color: activeTab === "wins" ? "#22d3ee" : "rgba(255,255,255,0.7)",
            borderRadius: 6,
            fontWeight: 600,
            fontSize: 12,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
          }}
        >
          🏆 Big Wins
        </button>
        <button
          onClick={() => setActiveTab("leaderboard")}
          style={{
            flex: 1,
            padding: "8px 12px",
            border: "none",
            background: activeTab === "leaderboard" ? "rgba(34,211,238,0.2)" : "transparent",
            color: activeTab === "leaderboard" ? "#22d3ee" : "rgba(255,255,255,0.7)",
            borderRadius: 6,
            fontWeight: 600,
            fontSize: 12,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
          }}
        >
          📊 Leaderboard
        </button>
      </div>

      {/* Content */}
      {activeTab === "wins" && (
        <BigWinFeed
          config={{ gameFilter: gameId ? [gameId] : undefined, maxItems: 20 }}
          horizontal={false}
          compact
        />
      )}

      {activeTab === "leaderboard" && (
        <Leaderboard
          config={{ metric: "profit", period: "daily", gameId, limit: 20, showCurrentUser: true }}
          showAvatar
          showChange
        />
      )}
    </div>
  );
}
