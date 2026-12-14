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

type RealtimeEventType =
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

interface RealtimeEvent<T = any> {
  type: RealtimeEventType;
  payload: T;
  timestamp: number;
  gameId?: string;
  userId?: string;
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
 * Server-side functions for broadcasting events
 * These would be called from your API routes or Supabase Edge Functions
 */


