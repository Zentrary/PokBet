"use client";

/**
 * WebSocket Real-time Layer
 *
 * Provides real-time updates for:
 * - Balance changes
 * - Big wins feed
 * - Leaderboards
 * - Live chat
 * - Tournament updates
 * - Game state synchronization
 */

import { useEffect, useRef, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/providers";

export type RealtimeEventType =
  | "balance_update"
  | "big_win"
  | "leaderboard_update"
  | "chat_message"
  | "tournament_update"
  | "game_state"
  | "player_join"
  | "player_leave"
  | "jackpot_update"
  | "promo_notification";

export interface RealtimeEvent<T = any> {
  type: RealtimeEventType;
  payload: T;
  timestamp: number;
  gameId?: string;
  userId?: string;
}

export interface BalanceUpdate {
  userId: string;
  oldBalance: number;
  newBalance: number;
  currency: "points" | "coins" | "usd";
  reason: "win" | "loss" | "bonus" | "refund" | "deposit" | "withdrawal";
  gameId?: string;
  roundId?: string;
}

export interface BigWinEvent {
  id: string;
  gameId: string;
  gameName: string;
  userId: string;
  username: string;
  avatar?: string;
  stake: number;
  payout: number;
  multiplier: number;
  isDemo: boolean;
  timestamp: number;
}

export interface LeaderboardUpdate {
  leaderboardId: string;
  metric: "profit" | "volume" | "biggest_win" | "win_streak";
  period: "daily" | "weekly" | "monthly" | "all_time";
  entries: LeaderboardEntry[];
  userRank?: number;
  userEntry?: LeaderboardEntry;
  /** Epoch ms of the last time this leaderboard payload was produced. */
  lastUpdated?: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  avatar?: string;
  score: number;
  change?: number; // rank change
}

export interface ChatMessage {
  id: string;
  channel: "global" | "game" | "vip" | "support";
  gameId?: string;
  userId: string;
  username: string;
  avatar?: string;
  message: string;
  timestamp: number;
  type: "user" | "system" | "big_win" | "tournament" | "promo";
  metadata?: any;
}

export interface TournamentUpdate {
  tournamentId: string;
  status: "upcoming" | "registering" | "running" | "paused" | "ended";
  prizePool: number;
  participants: number;
  timeRemaining?: number;
  leaderboard?: LeaderboardEntry[];
  userPosition?: number;
  userScore?: number;
}

export interface JackpotUpdate {
  jackpotId: string;
  gameId: string;
  currentAmount: number;
  seedAmount: number;
  contributionRate: number;
  lastWinner?: {
    username: string;
    amount: number;
    timestamp: number;
  };
}

export interface PromoNotification {
  id: string;
  type: "bonus" | "free_spins" | "cashback" | "tournament" | "new_game" | "maintenance";
  title: string;
  message: string;
  ctaText?: string;
  ctaLink?: string;
  imageUrl?: string;
  expiresAt?: number;
  priority: "low" | "medium" | "high" | "urgent";
}

type EventHandler = (event: RealtimeEvent) => void;

class RealtimeClient {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelay = 1000;
  private handlers = new Map<RealtimeEventType, Set<EventHandler>>();
  private globalHandlers: Set<EventHandler> = new Set();
  private userId: string | null = null;
  private authToken: string | null = null;
  private connected = false;
  private connecting = false;
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private messageQueue: RealtimeEvent[] = [];
  private subscriptions = new Set<string>();

  connect(userId: string, authToken: string): void {
    if (this.connected || this.connecting) return;

    this.userId = userId;
    this.authToken = authToken;
    this.connecting = true;

    // In production, connect to your WebSocket server
    // For now, we'll use Supabase Realtime as the transport
    this.setupSupabaseRealtime();
  }

  private setupSupabaseRealtime(): void {
    if (!this.userId || !this.authToken) return;

    // Subscribe to user-specific channels
    const userChannel = supabase.channel(`user:${this.userId}`, {
      config: {
        broadcast: { self: true },
        presence: { key: this.userId },
      },
    });

    // Balance updates
    userChannel.on("broadcast", { event: "balance_update" }, (payload) => {
      this.emit("balance_update", payload.payload);
    });

    // Big wins
    userChannel.on("broadcast", { event: "big_win" }, (payload) => {
      this.emit("big_win", payload.payload);
    });

    // Chat messages
    userChannel.on("broadcast", { event: "chat_message" }, (payload) => {
      this.emit("chat_message", payload.payload);
    });

    // Tournament updates
    userChannel.on("broadcast", { event: "tournament_update" }, (payload) => {
      this.emit("tournament_update", payload.payload);
    });

    // Promo notifications
    userChannel.on("broadcast", { event: "promo_notification" }, (payload) => {
      this.emit("promo_notification", payload.payload);
    });

    userChannel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        this.connected = true;
        this.connecting = false;
        this.reconnectAttempts = 0;
        this.flushQueue();
        this.startHeartbeat();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        this.handleDisconnect();
      }
    });

    // Global channels
    this.subscribeToGlobalChannels();
  }

  private subscribeToGlobalChannels(): void {
    // Big wins feed (global)
    const bigWinsChannel = supabase.channel("global:big_wins");
    bigWinsChannel.on("broadcast", { event: "big_win" }, (payload) => {
      this.emit("big_win", payload.payload);
    });
    bigWinsChannel.subscribe();

    // Leaderboards
    const leaderboardChannel = supabase.channel("global:leaderboards");
    leaderboardChannel.on("broadcast", { event: "leaderboard_update" }, (payload) => {
      this.emit("leaderboard_update", payload.payload);
    });
    leaderboardChannel.subscribe();

    // Jackpots
    const jackpotChannel = supabase.channel("global:jackpots");
    jackpotChannel.on("broadcast", { event: "jackpot_update" }, (payload) => {
      this.emit("jackpot_update", payload.payload);
    });
    jackpotChannel.subscribe();

    // Promos
    const promoChannel = supabase.channel("global:promos");
    promoChannel.on("broadcast", { event: "promo_notification" }, (payload) => {
      this.emit("promo_notification", payload.payload);
    });
    promoChannel.subscribe();
  }

  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      if (this.connected) {
        // Send ping to keep connection alive
        supabase.channel("heartbeat").send({
          type: "broadcast",
          event: "ping",
          payload: { timestamp: Date.now() },
        });
      }
    }, 30000);
  }

  private handleDisconnect(): void {
    this.connected = false;
    this.connecting = false;

    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }

    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
      setTimeout(() => {
        if (this.userId && this.authToken) {
          this.connect(this.userId, this.authToken);
        }
      }, Math.min(delay, 30000));
    }
  }

  private flushQueue(): void {
    while (this.messageQueue.length > 0) {
      const event = this.messageQueue.shift()!;
      this.emit(event.type, event.payload);
    }
  }

  private emit(type: RealtimeEventType, payload: any): void {
    const event: RealtimeEvent = {
      type,
      payload,
      timestamp: Date.now(),
    };

    // Call type-specific handlers
    this.handlers.get(type)?.forEach((handler) => {
      try {
        handler(event);
      } catch (error) {
        console.error(`[Realtime] Handler error for ${type}:`, error);
      }
    });

    // Call global handlers
    this.globalHandlers.forEach((handler) => {
      try {
        handler(event);
      } catch (error) {
        console.error(`[Realtime] Global handler error:`, error);
      }
    });
  }

  /**
   * Subscribe to a specific event type
   */
  on(type: RealtimeEventType, handler: EventHandler): () => void {
    if (!this.handlers.has(type)) {
      this.handlers.set(type, new Set());
    }
    this.handlers.get(type)!.add(handler);

    return () => {
      this.handlers.get(type)?.delete(handler);
    };
  }

  /**
   * Subscribe to all events
   */
  onAny(handler: EventHandler): () => void {
    this.globalHandlers.add(handler);
    return () => {
      this.globalHandlers.delete(handler);
    };
  }

  /**
   * Subscribe to a game-specific channel
   */
  subscribeToGame(gameId: string): void {
    if (this.subscriptions.has(gameId)) return;
    this.subscriptions.add(gameId);

    const channel = supabase.channel(`game:${gameId}`);
    channel.on("broadcast", { event: "game_state" }, (payload) => {
      this.emit("game_state", { ...payload.payload, gameId });
    });
    channel.on("broadcast", { event: "player_join" }, (payload) => {
      this.emit("player_join", { ...payload.payload, gameId });
    });
    channel.on("broadcast", { event: "player_leave" }, (payload) => {
      this.emit("player_leave", { ...payload.payload, gameId });
    });
    channel.subscribe();
  }

  /**
   * Unsubscribe from a game channel
   */
  unsubscribeFromGame(gameId: string): void {
    if (!this.subscriptions.has(gameId)) return;
    this.subscriptions.delete(gameId);
    supabase.removeChannel(supabase.channel(`game:${gameId}`));
  }

  /**
   * Send a message to a channel (for chat, game actions, etc.)
   */
  async send(channel: string, event: string, payload: any): Promise<boolean> {
    try {
      const ch = supabase.channel(channel);
      await ch.send({
        type: "broadcast",
        event,
        payload,
      });
      return true;
    } catch (error) {
      console.error(`[Realtime] Send failed:`, error);
      return false;
    }
  }

  /**
   * Send chat message
   */
  async sendChatMessage(channel: "global" | "game" | "vip" | "support", gameId: string | undefined, message: string): Promise<boolean> {
    return this.send(`chat:${channel}${gameId ? `:${gameId}` : ""}`, "chat_message", {
      message,
      timestamp: Date.now(),
    });
  }

  /**
   * Get connection status
   */
  isConnected(): boolean {
    return this.connected;
  }

  /**
   * Disconnect
   */
  disconnect(): void {
    this.connected = false;
    this.connecting = false;
    this.userId = null;
    this.authToken = null;

    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }

    // Unsubscribe from all channels
    this.subscriptions.forEach((gameId) => {
      supabase.removeChannel(supabase.channel(`game:${gameId}`));
    });
    this.subscriptions.clear();

    // Remove global channels
    supabase.removeChannel(supabase.channel("global:big_wins"));
    supabase.removeChannel(supabase.channel("global:leaderboards"));
    supabase.removeChannel(supabase.channel("global:jackpots"));
    supabase.removeChannel(supabase.channel("global:promos"));

    // Remove user channel
    if (this.userId) {
      supabase.removeChannel(supabase.channel(`user:${this.userId}`));
    }
  }
}

// Singleton instance
export const realtimeClient = new RealtimeClient();

/**
 * React hook for realtime connection
 */
export function useRealtime() {
  const { profile } = useAuth();
  const [connected, setConnected] = useState(false);
  const [events, setEvents] = useState<RealtimeEvent[]>([]);

  useEffect(() => {
    if (!profile) {
      realtimeClient.disconnect();
      setConnected(false);
      return;
    }

    // Get auth token
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.access_token) {
        realtimeClient.connect(profile.id, session.access_token);
        setConnected(true);
      }
    });

    const unsubscribe = realtimeClient.onAny((event) => {
      setEvents((prev) => [event, ...prev].slice(0, 100));
    });

    const checkConnection = setInterval(() => {
      setConnected(realtimeClient.isConnected());
    }, 5000);

    return () => {
      unsubscribe();
      clearInterval(checkConnection);
      realtimeClient.disconnect();
      setConnected(false);
    };
  }, [profile]);

  return {
    connected,
    events,
    on: realtimeClient.on.bind(realtimeClient),
    onAny: realtimeClient.onAny.bind(realtimeClient),
    sendChat: realtimeClient.sendChatMessage.bind(realtimeClient),
    subscribeToGame: realtimeClient.subscribeToGame.bind(realtimeClient),
    unsubscribeFromGame: realtimeClient.unsubscribeFromGame.bind(realtimeClient),
  };
}

/**
 * Hook for big wins feed
 */
export function useBigWinsFeed(limit = 50) {
  const [bigWins, setBigWins] = useState<BigWinEvent[]>([]);

  useEffect(() => {
    const unsubscribe = realtimeClient.on("big_win", (event) => {
      setBigWins((prev) => [event.payload, ...prev].slice(0, limit));
    });

    return unsubscribe;
  }, [limit]);

  return bigWins;
}

/**
 * Hook for leaderboard
 */
export function useLeaderboard(leaderboardId: string) {
  const [leaderboard, setLeaderboard] = useState<LeaderboardUpdate | null>(null);

  useEffect(() => {
    const unsubscribe = realtimeClient.on("leaderboard_update", (event) => {
      if (event.payload.leaderboardId === leaderboardId) {
        setLeaderboard(event.payload);
      }
    });

    return unsubscribe;
  }, [leaderboardId]);

  return leaderboard;
}

/**
 * Hook for chat
 */
export function useChat(channel: "global" | "game" | "vip" | "support", gameId?: string) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const unsubscribe = realtimeClient.on("chat_message", (event) => {
      const msgChannel = event.payload.channel;
      const msgGameId = event.payload.gameId;
      if (msgChannel === channel && msgGameId === gameId) {
        setMessages((prev) => [...prev, event.payload].slice(0, 200));
      }
    });

    return unsubscribe;
  }, [channel, gameId]);

  const sendMessage = useCallback(async (message: string) => {
    setSending(true);
    const success = await realtimeClient.sendChatMessage(channel, gameId, message);
    setSending(false);
    return success;
  }, [channel, gameId]);

  return { messages, sendMessage, sending };
}

/**
 * Hook for tournament updates
 */
export function useTournament(tournamentId: string) {
  const [tournament, setTournament] = useState<TournamentUpdate | null>(null);

  useEffect(() => {
    const unsubscribe = realtimeClient.on("tournament_update", (event) => {
      if (event.payload.tournamentId === tournamentId) {
        setTournament(event.payload);
      }
    });

    return unsubscribe;
  }, [tournamentId]);

  return tournament;
}

/**
 * Hook for jackpot updates
 */
export function useJackpot(jackpotId: string) {
  const [jackpot, setJackpot] = useState<JackpotUpdate | null>(null);

  useEffect(() => {
    const unsubscribe = realtimeClient.on("jackpot_update", (event) => {
      if (event.payload.jackpotId === jackpotId) {
        setJackpot(event.payload);
      }
    });

    return unsubscribe;
  }, [jackpotId]);

  return jackpot;
}

/**
 * Hook for promo notifications
 */
export function usePromoNotifications() {
  const [notifications, setNotifications] = useState<PromoNotification[]>([]);

  useEffect(() => {
    const unsubscribe = realtimeClient.on("promo_notification", (event) => {
      setNotifications((prev) => {
        // Avoid duplicates
        if (prev.some((n) => n.id === event.payload.id)) return prev;
        return [event.payload, ...prev].slice(0, 20);
      });
    });

    return unsubscribe;
  }, []);

  const dismiss = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const dismissAll = useCallback(() => {
    setNotifications([]);
  }, []);

  return { notifications, dismiss, dismissAll };
}

/**
 * Hook for balance updates
 */
export function useBalanceUpdates() {
  const [lastUpdate, setLastUpdate] = useState<BalanceUpdate | null>(null);

  useEffect(() => {
    const unsubscribe = realtimeClient.on("balance_update", (event) => {
      setLastUpdate(event.payload);
    });

    return unsubscribe;
  }, []);

  return lastUpdate;
}

/**
 * Server-side functions for broadcasting events
 * These would be called from your API routes or Supabase Edge Functions
 */

export async function broadcastBigWin(win: BigWinEvent): Promise<void> {
  await supabase.channel("global:big_wins").send({
    type: "broadcast",
    event: "big_win",
    payload: win,
  });
}

export async function broadcastBalanceUpdate(update: BalanceUpdate): Promise<void> {
  await supabase.channel(`user:${update.userId}`).send({
    type: "broadcast",
    event: "balance_update",
    payload: update,
  });
}

export async function broadcastLeaderboardUpdate(update: LeaderboardUpdate): Promise<void> {
  await supabase.channel("global:leaderboards").send({
    type: "broadcast",
    event: "leaderboard_update",
    payload: update,
  });
}

export async function broadcastChatMessage(message: ChatMessage): Promise<void> {
  const channel = `chat:${message.channel}${message.gameId ? `:${message.gameId}` : ""}`;
  await supabase.channel(channel).send({
    type: "broadcast",
    event: "chat_message",
    payload: message,
  });
}

export async function broadcastTournamentUpdate(update: TournamentUpdate): Promise<void> {
  await supabase.channel("global:tournaments").send({
    type: "broadcast",
    event: "tournament_update",
    payload: update,
  });
}

export async function broadcastJackpotUpdate(update: JackpotUpdate): Promise<void> {
  await supabase.channel("global:jackpots").send({
    type: "broadcast",
    event: "jackpot_update",
    payload: update,
  });
}

export async function broadcastPromoNotification(notification: PromoNotification): Promise<void> {
  await supabase.channel("global:promos").send({
    type: "broadcast",
    event: "promo_notification",
    payload: notification,
  });
}

export async function broadcastGameState(gameId: string, state: any): Promise<void> {
  await supabase.channel(`game:${gameId}`).send({
    type: "broadcast",
    event: "game_state",
    payload: state,
  });
}

export async function broadcastPlayerJoin(gameId: string, userId: string, username: string): Promise<void> {
  await supabase.channel(`game:${gameId}`).send({
    type: "broadcast",
    event: "player_join",
    payload: { userId, username },
  });
}

export async function broadcastPlayerLeave(gameId: string, userId: string): Promise<void> {
  await supabase.channel(`game:${gameId}`).send({
    type: "broadcast",
    event: "player_leave",
    payload: { userId },
  });
}