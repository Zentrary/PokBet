"use client";

/**
 * Live Chat System
 *
 * Global and game-specific chat with:
 * - Real-time messaging via Supabase Realtime
 * - Moderation (auto-filter, manual moderation)
 * - Channels (global, game, VIP, support)
 * - Rich messages (emojis, links, big win announcements)
 * - User presence and typing indicators
 * - Message history and pagination
 */

import { useEffect, useRef, useState, useCallback } from "react";
import * as React from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/providers";

export type ChatChannel = "global" | "game" | "vip" | "support" | "announcements";

export interface ChatMessage {
  id: string;
  channel: ChatChannel;
  gameId?: string;
  userId: string;
  username: string;
  avatar?: string;
  role: "user" | "moderator" | "admin" | "vip" | "bot";
  message: string;
  timestamp: number;
  edited?: boolean;
  deleted?: boolean;
  type: "user" | "system" | "big_win" | "tournament" | "promo" | "jackpot";
  metadata?: {
    winAmount?: number;
    multiplier?: number;
    gameId?: string;
    tournamentId?: string;
    promoId?: string;
    replyTo?: string;
    mentions?: string[];
  };
  reactions?: ChatReaction[];
}

export interface ChatReaction {
  emoji: string;
  count: number;
  users: string[]; // userIds who reacted
}

export interface ChatUser {
  userId: string;
  username: string;
  avatar?: string;
  role: ChatMessage["role"];
  online: boolean;
  lastSeen: number;
  typingIn?: string; // channel they're typing in
}

export interface ChatChannelConfig {
  id: ChatChannel;
  name: string;
  description: string;
  requiresVip: boolean;
  requiresAuth: boolean;
  maxMessageLength: number;
  slowMode: number; // seconds between messages
  autoFilter: boolean;
  moderators: string[]; // userIds
}

export interface ChatState {
  channels: Map<ChatChannel, ChatChannelConfig>;
  messages: Map<string, ChatMessage[]>; // channel:gameId -> messages
  users: Map<string, ChatUser>; // userId -> user
  currentChannel: ChatChannel | null;
  currentGameId: string | null;
  unreadCounts: Map<string, number>;
  typingUsers: Map<string, string[]>; // channel:gameId -> userIds
  connected: boolean;
  loading: boolean;
  error: string | null;
}

const DEFAULT_CHANNELS: ChatChannelConfig[] = [
  {
    id: "global",
    name: "Global Chat",
    description: "Chat with all players",
    requiresVip: false,
    requiresAuth: true,
    maxMessageLength: 500,
    slowMode: 2,
    autoFilter: true,
    moderators: [],
  },
  {
    id: "game",
    name: "Game Chat",
    description: "Chat with players in this game",
    requiresVip: false,
    requiresAuth: true,
    maxMessageLength: 500,
    slowMode: 1,
    autoFilter: true,
    moderators: [],
  },
  {
    id: "vip",
    name: "VIP Lounge",
    description: "Exclusive chat for VIP members",
    requiresVip: true,
    requiresAuth: true,
    maxMessageLength: 500,
    slowMode: 0,
    autoFilter: false,
    moderators: [],
  },
  {
    id: "support",
    name: "Support",
    description: "Contact support team",
    requiresVip: false,
    requiresAuth: true,
    maxMessageLength: 1000,
    slowMode: 0,
    autoFilter: false,
    moderators: [],
  },
  {
    id: "announcements",
    name: "Announcements",
    description: "Official announcements and updates",
    requiresVip: false,
    requiresAuth: false,
    maxMessageLength: 1000,
    slowMode: 0,
    autoFilter: false,
    moderators: [],
  },
];

// Profanity filter (basic)
const PROFANITY_PATTERNS = [
  /\b(fuck|shit|bitch|asshole|bastard|damn|cunt|pussy|dick|cock)\b/gi,
  // Thai profanity
  /\b(สัส|เหี้ย|ไอ้|สัตว์|ควย|หี|มึง|กู)\b/gi,
];

function filterProfanity(text: string): string {
  let filtered = text;
  for (const pattern of PROFANITY_PATTERNS) {
    filtered = filtered.replace(pattern, (match) => "*".repeat(match.length));
  }
  return filtered;
}

function extractMentions(text: string): string[] {
  const mentions = text.match(/@(\w+)/g);
  return mentions ? mentions.map((m) => m.slice(1)) : [];
}

function extractUrls(text: string): string[] {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  return text.match(urlRegex) || [];
}

class ChatManager {
  private channels = new Map<ChatChannel, ChatChannelConfig>();
  private messages = new Map<string, ChatMessage[]>();
  private users = new Map<string, ChatUser>();
  private subscriptions = new Map<string, any>();
  private currentUserId: string | null = null;
  private currentUsername: string = "";
  private currentAvatar: string = "";
  private currentRole: ChatMessage["role"] = "user";
  private typingTimers = new Map<string, NodeJS.Timeout>();
  private messageCache = new Map<string, ChatMessage[]>();

  getCurrentUserId(): string | null {
    return this.currentUserId;
  }

  initialize(userId: string, username: string, avatar: string, role: ChatMessage["role"] = "user"): void {
    this.currentUserId = userId;
    this.currentUsername = username;
    this.currentAvatar = avatar;
    this.currentRole = role;

    DEFAULT_CHANNELS.forEach((ch) => this.channels.set(ch.id, ch));
  }

  getChannelConfig(channel: ChatChannel): ChatChannelConfig | undefined {
    return this.channels.get(channel);
  }

  getAllChannels(): ChatChannelConfig[] {
    return Array.from(this.channels.values());
  }

  getChannelKey(channel: ChatChannel, gameId?: string): string {
    return gameId ? `${channel}:${gameId}` : channel;
  }

  getMessages(channel: ChatChannel, gameId?: string, limit = 100): ChatMessage[] {
    const key = this.getChannelKey(channel, gameId);
    const msgs = this.messages.get(key) || [];
    return msgs.slice(-limit);
  }

  getUser(userId: string): ChatUser | undefined {
    return this.users.get(userId);
  }

  getOnlineUsers(channel?: ChatChannel, gameId?: string): ChatUser[] {
    const users = Array.from(this.users.values()).filter((u) => u.online);
    if (channel) {
      const key = this.getChannelKey(channel, gameId);
      return users.filter((u) => u.typingIn === key || true); // Simplified
    }
    return users;
  }

  getTypingUsers(channel: ChatChannel, gameId?: string): string[] {
    const key = this.getChannelKey(channel, gameId);
    return this.typingTimers.has(key) ? Array.from(this.typingTimers.keys()).filter((k) => k === key).flatMap(() => []) : [];
  }

  async sendMessage(channel: ChatChannel, gameId: string | undefined, message: string, type: ChatMessage["type"] = "user", metadata?: ChatMessage["metadata"]): Promise<ChatMessage | null> {
    if (!this.currentUserId) return null;

    const config = this.channels.get(channel);
    if (!config) return null;

    if (config.requiresAuth && !this.currentUserId) return null;
    if (config.requiresVip && this.currentRole !== "vip" && this.currentRole !== "admin") return null;

    // Check slow mode
    const key = this.getChannelKey(channel, gameId);
    const lastMsg = this.messages.get(key)?.find((m) => m.userId === this.currentUserId);
    if (lastMsg && config.slowMode > 0) {
      const elapsed = Date.now() - lastMsg.timestamp;
      if (elapsed < config.slowMode * 1000) {
        throw new Error(`Slow mode: wait ${Math.ceil((config.slowMode * 1000 - elapsed) / 1000)}s`);
      }
    }

    // Filter profanity
    let filteredMessage = message;
    if (config.autoFilter) {
      filteredMessage = filterProfanity(message);
    }

    // Truncate
    if (filteredMessage.length > config.maxMessageLength) {
      filteredMessage = filteredMessage.slice(0, config.maxMessageLength);
    }

    const mentions = extractMentions(filteredMessage);
    const urls = extractUrls(filteredMessage);

    const chatMessage: ChatMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      channel,
      gameId,
      userId: this.currentUserId,
      username: this.currentUsername,
      avatar: this.currentAvatar,
      role: this.currentRole,
      message: filteredMessage,
      timestamp: Date.now(),
      type,
      metadata: {
        ...metadata,
        mentions: mentions.length > 0 ? mentions : undefined,
      },
    };

    // Add to local cache immediately
    this.addMessageToCache(key, chatMessage);

    // Broadcast via Supabase Realtime
    try {
      const channelName = `chat:${channel}${gameId ? `:${gameId}` : ""}`;
      await supabase.channel(channelName).send({
        type: "broadcast",
        event: "chat_message",
        payload: chatMessage,
      });
    } catch (error) {
      console.error("[Chat] Failed to send message:", error);
    }

    return chatMessage;
  }

  private addMessageToCache(key: string, message: ChatMessage): void {
    if (!this.messages.has(key)) {
      this.messages.set(key, []);
    }
    const msgs = this.messages.get(key)!;
    msgs.push(message);
    // Keep last 500 messages
    if (msgs.length > 500) {
      msgs.splice(0, msgs.length - 500);
    }
  }

  async editMessage(messageId: string, newMessage: string): Promise<boolean> {
    // Find message
    for (const [key, msgs] of this.messages) {
      const msg = msgs.find((m) => m.id === messageId);
      if (msg && msg.userId === this.currentUserId) {
        msg.message = filterProfanity(newMessage);
        msg.edited = true;
        msg.timestamp = Date.now();

        // Broadcast edit
        try {
          await supabase.channel(`chat:${msg.channel}${msg.gameId ? `:${msg.gameId}` : ""}`).send({
            type: "broadcast",
            event: "chat_edit",
            payload: { messageId, message: msg.message, edited: true, timestamp: msg.timestamp },
          });
        } catch (error) {
          console.error("[Chat] Failed to edit message:", error);
        }
        return true;
      }
    }
    return false;
  }

  async deleteMessage(messageId: string): Promise<boolean> {
    for (const [key, msgs] of this.messages) {
      const idx = msgs.findIndex((m) => m.id === messageId);
      if (idx !== -1) {
        const msg = msgs[idx];
        const canDelete = msg.userId === this.currentUserId || this.currentRole === "moderator" || this.currentRole === "admin";

        if (canDelete) {
          msg.deleted = true;
          msg.message = "[Deleted]";

          // Broadcast delete
          try {
            await supabase.channel(`chat:${msg.channel}${msg.gameId ? `:${msg.gameId}` : ""}`).send({
              type: "broadcast",
              event: "chat_delete",
              payload: { messageId },
            });
          } catch (error) {
            console.error("[Chat] Failed to delete message:", error);
          }
          return true;
        }
      }
    }
    return false;
  }

  async addReaction(messageId: string, emoji: string): Promise<boolean> {
    for (const [key, msgs] of this.messages) {
      const msg = msgs.find((m) => m.id === messageId);
      if (msg) {
        if (!msg.reactions) msg.reactions = [];
        let reaction = msg.reactions.find((r) => r.emoji === emoji);
        if (!reaction) {
          reaction = { emoji, count: 0, users: [] };
          msg.reactions.push(reaction);
        }
        if (!reaction.users.includes(this.currentUserId!)) {
          reaction.users.push(this.currentUserId!);
          reaction.count = reaction.users.length;

          // Broadcast reaction
          try {
            await supabase.channel(`chat:${msg.channel}${msg.gameId ? `:${msg.gameId}` : ""}`).send({
              type: "broadcast",
              event: "chat_reaction",
              payload: { messageId, emoji, userId: this.currentUserId, action: "add" },
            });
          } catch (error) {
            console.error("[Chat] Failed to add reaction:", error);
          }
        }
        return true;
      }
    }
    return false;
  }

  async removeReaction(messageId: string, emoji: string): Promise<boolean> {
    for (const [key, msgs] of this.messages) {
      const msg = msgs.find((m) => m.id === messageId);
      if (msg && msg.reactions) {
        const reaction = msg.reactions.find((r) => r.emoji === emoji);
        if (reaction) {
          reaction.users = reaction.users.filter((id) => id !== this.currentUserId);
          reaction.count = reaction.users.length;
          if (reaction.count === 0) {
            msg.reactions = msg.reactions.filter((r) => r.emoji !== emoji);
          }

          // Broadcast reaction removal
          try {
            await supabase.channel(`chat:${msg.channel}${msg.gameId ? `:${msg.gameId}` : ""}`).send({
              type: "broadcast",
              event: "chat_reaction",
              payload: { messageId, emoji, userId: this.currentUserId, action: "remove" },
            });
          } catch (error) {
            console.error("[Chat] Failed to remove reaction:", error);
          }
        }
        return true;
      }
    }
    return false;
  }

  setTyping(channel: ChatChannel, gameId: string | undefined, typing: boolean): void {
    const key = this.getChannelKey(channel, gameId);

    if (typing) {
      // Clear existing timer
      if (this.typingTimers.has(key)) {
        clearTimeout(this.typingTimers.get(key)!);
      }

      // Broadcast typing
      try {
        supabase.channel(`chat:${channel}${gameId ? `:${gameId}` : ""}`).send({
          type: "broadcast",
          event: "typing",
          payload: { userId: this.currentUserId, username: this.currentUsername, typing: true },
        });
      } catch (error) {
        console.error("[Chat] Failed to send typing:", error);
      }

      // Auto-stop typing after 3 seconds
      const timer = setTimeout(() => {
        this.setTyping(channel, gameId, false);
      }, 3000);
      this.typingTimers.set(key, timer);
    } else {
      // Broadcast stop typing
      try {
        supabase.channel(`chat:${channel}${gameId ? `:${gameId}` : ""}`).send({
          type: "broadcast",
          event: "typing",
          payload: { userId: this.currentUserId, username: this.currentUsername, typing: false },
        });
      } catch (error) {
        console.error("[Chat] Failed to send stop typing:", error);
      }

      if (this.typingTimers.has(key)) {
        clearTimeout(this.typingTimers.get(key)!);
        this.typingTimers.delete(key);
      }
    }
  }

  subscribeToChannel(channel: ChatChannel, gameId: string | undefined, onMessage: (msg: ChatMessage) => void, onTyping?: (userId: string, username: string, typing: boolean) => void): () => void {
    const channelName = `chat:${channel}${gameId ? `:${gameId}` : ""}`;
    const key = this.getChannelKey(channel, gameId);

    const ch = supabase.channel(channelName);

    // Listen for messages
    ch.on("broadcast", { event: "chat_message" }, (payload) => {
      const msg = payload.payload as ChatMessage;
      this.addMessageToCache(key, msg);
      onMessage(msg);
    });

    // Listen for edits
    ch.on("broadcast", { event: "chat_edit" }, (payload) => {
      const { messageId, message, edited, timestamp } = payload.payload;
      for (const [k, msgs] of this.messages) {
        const msg = msgs.find((m) => m.id === messageId);
        if (msg) {
          msg.message = message;
          msg.edited = edited;
          msg.timestamp = timestamp;
        }
      }
    });

    // Listen for deletes
    ch.on("broadcast", { event: "chat_delete" }, (payload) => {
      const { messageId } = payload.payload;
      for (const [k, msgs] of this.messages) {
        const msg = msgs.find((m) => m.id === messageId);
        if (msg) {
          msg.deleted = true;
          msg.message = "[Deleted]";
        }
      }
    });

    // Listen for reactions
    ch.on("broadcast", { event: "chat_reaction" }, (payload) => {
      const { messageId, emoji, userId, action } = payload.payload;
      for (const [k, msgs] of this.messages) {
        const msg = msgs.find((m) => m.id === messageId);
        if (msg) {
          if (!msg.reactions) msg.reactions = [];
          let reaction = msg.reactions.find((r) => r.emoji === emoji);
          if (action === "add") {
            if (!reaction) {
              reaction = { emoji, count: 0, users: [] };
              msg.reactions.push(reaction);
            }
            if (!reaction.users.includes(userId)) {
              reaction.users.push(userId);
              reaction.count = reaction.users.length;
            }
          } else if (action === "remove") {
            if (reaction) {
              reaction.users = reaction.users.filter((id) => id !== userId);
              reaction.count = reaction.users.length;
              if (reaction.count === 0) {
                msg.reactions = msg.reactions.filter((r) => r.emoji !== emoji);
              }
            }
          }
        }
      }
    });

    // Listen for typing
    if (onTyping) {
      ch.on("broadcast", { event: "typing" }, (payload) => {
        const { userId, username, typing } = payload.payload;
        onTyping(userId, username, typing);
      });
    }

    ch.subscribe();

    this.subscriptions.set(key, ch);

    return () => {
      ch.unsubscribe();
      this.subscriptions.delete(key);
    };
  }

  unsubscribeFromChannel(channel: ChatChannel, gameId: string | undefined): void {
    const key = this.getChannelKey(channel, gameId);
    const ch = this.subscriptions.get(key);
    if (ch) {
      ch.unsubscribe();
      this.subscriptions.delete(key);
    }
  }

  unsubscribeAll(): void {
    this.subscriptions.forEach((ch) => ch.unsubscribe());
    this.subscriptions.clear();
    this.typingTimers.forEach((timer) => clearTimeout(timer));
    this.typingTimers.clear();
  }

  // Moderation
  async banUser(userId: string, channel: ChatChannel, gameId: string | undefined, duration: number, reason: string): Promise<boolean> {
    if (this.currentRole !== "moderator" && this.currentRole !== "admin") return false;

    // In production, this would call a moderation API
    console.log(`[Chat] Ban user ${userId} from ${channel}${gameId ? `:${gameId}` : ""} for ${duration}ms: ${reason}`);
    return true;
  }

  async muteUser(userId: string, channel: ChatChannel, gameId: string | undefined, duration: number): Promise<boolean> {
    if (this.currentRole !== "moderator" && this.currentRole !== "admin") return false;

    console.log(`[Chat] Mute user ${userId} from ${channel}${gameId ? `:${gameId}` : ""} for ${duration}ms`);
    return true;
  }

  // System messages
  async sendSystemMessage(channel: ChatChannel, gameId: string | undefined, message: string, type: ChatMessage["type"] = "system"): Promise<void> {
    const systemMsg: ChatMessage = {
      id: `sys_${Date.now()}`,
      channel,
      gameId,
      userId: "system",
      username: "System",
      role: "bot",
      message,
      timestamp: Date.now(),
      type,
    };

    this.addMessageToCache(this.getChannelKey(channel, gameId), systemMsg);

    try {
      await supabase.channel(`chat:${channel}${gameId ? `:${gameId}` : ""}`).send({
        type: "broadcast",
        event: "chat_message",
        payload: systemMsg,
      });
    } catch (error) {
      console.error("[Chat] Failed to send system message:", error);
    }
  }

  // Big win announcement
  async announceBigWin(gameId: string, username: string, avatar: string | undefined, stake: number, payout: number, multiplier: number): Promise<void> {
    const message = `🎉 ${username} just won ${formatNumber(payout)} (×${multiplier.toFixed(2)}) on ${gameId}!`;
    await this.sendSystemMessage("global", undefined, message, "big_win");
    await this.sendSystemMessage("game", gameId, message, "big_win");
  }

  // Tournament announcement
  async announceTournament(tournamentId: string, name: string, prizePool: number): Promise<void> {
    const message = `🏆 Tournament "${name}" started! Prize pool: ${formatNumber(prizePool)}. Join now!`;
    await this.sendSystemMessage("global", undefined, message, "tournament");
  }

  // Promo announcement
  async announcePromo(promoId: string, title: string, message: string, ctaText?: string, ctaLink?: string): Promise<void> {
    const fullMessage = `📢 ${title}: ${message}${ctaText && ctaLink ? ` [${ctaText}](${ctaLink})` : ""}`;
    await this.sendSystemMessage("announcements", undefined, fullMessage, "promo");
  }
}

function formatNumber(num: number): string {
  if (num >= 1e9) return (num / 1e9).toFixed(1) + "B";
  if (num >= 1e6) return (num / 1e6).toFixed(1) + "M";
  if (num >= 1e3) return (num / 1e3).toFixed(1) + "K";
  return num.toLocaleString();
}

// Singleton instance
export const chatManager = new ChatManager();

/**
 * React hook for chat
 */
export function useChat(channel: ChatChannel, gameId?: string) {
  const { profile } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!profile) {
      setConnected(false);
      setLoading(false);
      return;
    }

    // Map the application's roles to the chat role vocabulary.
    const chatRole = profile.role === "admin" ? "admin" : profile.role === "staff" ? "moderator" : "user";
    chatManager.initialize(profile.id, profile.username || "Player", profile.avatar_url || "", chatRole);

    // Load initial messages
    const initialMessages = chatManager.getMessages(channel, gameId);
    setMessages(initialMessages);
    setLoading(false);

    // Subscribe to channel
    const unsubscribe = chatManager.subscribeToChannel(
      channel,
      gameId,
      (msg) => {
        setMessages((prev) => {
          // Avoid duplicates
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg].slice(-500);
        });
      },
      (userId, username, typing) => {
        setTypingUsers((prev) => {
          if (typing) {
            return prev.includes(userId) ? prev : [...prev, userId];
          }
          return prev.filter((id) => id !== userId);
        });
      }
    );

    setConnected(true);

    return () => {
      unsubscribe();
      setConnected(false);
    };
  }, [profile, channel, gameId]);

  const sendMessage = useCallback(async (message: string, type: ChatMessage["type"] = "user", metadata?: ChatMessage["metadata"]) => {
    try {
      const sent = await chatManager.sendMessage(channel, gameId, message, type, metadata);
      if (sent) {
        // Optimistic update
        setMessages((prev) => [...prev, sent].slice(-500));
      }
      return sent;
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }, [channel, gameId]);

  const editMessage = useCallback(async (messageId: string, newMessage: string) => {
    return chatManager.editMessage(messageId, newMessage);
  }, []);

  const deleteMessage = useCallback(async (messageId: string) => {
    return chatManager.deleteMessage(messageId);
  }, []);

  const addReaction = useCallback(async (messageId: string, emoji: string) => {
    return chatManager.addReaction(messageId, emoji);
  }, []);

  const removeReaction = useCallback(async (messageId: string, emoji: string) => {
    return chatManager.removeReaction(messageId, emoji);
  }, []);

  const setTyping = useCallback((typing: boolean) => {
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    chatManager.setTyping(channel, gameId, typing);

    if (typing) {
      typingTimeoutRef.current = setTimeout(() => {
        chatManager.setTyping(channel, gameId, false);
      }, 3000);
    }
  }, [channel, gameId]);

  const loadMore = useCallback((beforeMessageId: string, limit = 50) => {
    // In production, this would fetch from database
    // For now, return empty
    return [];
  }, []);

  return {
    messages,
    typingUsers,
    connected,
    loading,
    error,
    sendMessage,
    editMessage,
    deleteMessage,
    addReaction,
    removeReaction,
    setTyping,
    loadMore,
  };
}

/**
 * Chat UI Components
 */
export interface ChatWindowProps {
  channel: ChatChannel;
  gameId?: string;
  className?: string;
  style?: React.CSSProperties;
  height?: number;
  showChannelSelector?: boolean;
  onClose?: () => void;
}

export function ChatWindow({ channel, gameId, className = "", style = {}, height = 400, showChannelSelector = true, onClose }: ChatWindowProps) {
  const { messages, typingUsers, connected, loading, error, sendMessage, setTyping, addReaction, removeReaction } = useChat(channel, gameId);
  const [input, setInput] = useState("");
  const [showEmojis, setShowEmojis] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const message = input;
    setInput("");
    setTyping(false);
    try {
      await sendMessage(message);
    } catch (err) {
      console.error("Failed to send message:", err);
    }
  }, [input, sendMessage, setTyping]);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    setTyping(true);
  }, [setTyping]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  }, [handleSubmit]);

  const emojis = ["😀", "😂", "😍", "😎", "🤔", "😭", "😡", "👍", "👎", "🔥", "💯", "🎉", "💰", "🍀", "🎰", "🃏", "🎲", "⚡", "💎", "🏆"];

  const toggleEmoji = useCallback((emoji: string) => {
    setInput((prev) => prev + emoji);
    if (inputRef.current) inputRef.current.focus();
  }, []);

  return (
    <div
      className={`chat-window ${className}`}
      style={{
        display: "flex",
        flexDirection: "column",
        height,
        background: "rgba(13,17,23,0.95)",
        border: "1px solid rgba(255,255,255,0.1)",
        borderRadius: 12,
        overflow: "hidden",
        fontFamily: "var(--font-sans, system-ui)",
        ...style,
      }}
    >
      {/* Header */}
      <div style={{ padding: 12, borderBottom: "1px solid rgba(255,255,255,0.1)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>{channel === "game" && gameId ? `${gameId} Chat` : `${channel.charAt(0).toUpperCase() + channel.slice(1)} Chat`}</span>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: connected ? "#34d399" : "#ef4444" }} />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {showChannelSelector && (
            <select
              value={channel}
              onChange={(e) => window.dispatchEvent(new CustomEvent("chat-channel-change", { detail: { channel: e.target.value } }))}
              style={{
                background: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 6,
                padding: "4px 8px",
                color: "white",
                fontSize: 12,
              }}
            >
              <option value="global">Global</option>
              <option value="game">Game</option>
              <option value="vip">VIP</option>
              <option value="support">Support</option>
              <option value="announcements">Announcements</option>
            </select>
          )}
          {onClose && (
            <button onClick={onClose} aria-label="close" style={{ background: "none", border: "none", color: "rgba(255,255,255,0.5)", cursor: "pointer", padding: 4 }}>
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Typing indicator */}
      {typingUsers.length > 0 && (
        <div style={{ padding: "4px 12px", fontSize: 12, color: "rgba(255,255,255,0.5)", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
          {typingUsers.slice(0, 3).join(", ")} {typingUsers.length > 3 ? `and ${typingUsers.length - 3} more` : ""} typing...
        </div>
      )}

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        {loading && <div style={{ textAlign: "center", color: "rgba(255,255,255,0.5)", padding: 20 }}>Loading...</div>}
        {error && <div style={{ color: "#ef4444", fontSize: 12, textAlign: "center", padding: 8 }}>{error}</div>}
        {messages.map((msg) => (
          <ChatMessageComponent
            key={msg.id}
            message={msg}
            isOwn={msg.userId === chatManager.getCurrentUserId()}
            onAddReaction={addReaction}
            onRemoveReaction={removeReaction}
          />
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} style={{ padding: 12, borderTop: "1px solid rgba(255,255,255,0.1)", display: "flex", gap: 8 }}>
        <button
          type="button"
          onClick={() => setShowEmojis(!showEmojis)}
          style={{ background: "none", border: "none", color: "rgba(255,255,255,0.5)", fontSize: 20, cursor: "pointer", padding: 4 }}
        >
          😀
        </button>
        <textarea
          ref={inputRef}
          value={input}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          placeholder="Type a message..."
          style={{
            flex: 1,
            background: "rgba(255,255,255,0.05)",
            border: "1px solid rgba(255,255,255,0.1)",
            borderRadius: 20,
            padding: "8px 16px",
            color: "white",
            fontSize: 14,
            resize: "none",
            minHeight: 44,
            maxHeight: 120,
            outline: "none",
          }}
        />
        <button
          type="submit"
          disabled={!input.trim()}
          style={{
            background: input.trim() ? "linear-gradient(135deg, #22d3ee, #a78bfa)" : "rgba(255,255,255,0.1)",
            border: "none",
            borderRadius: 20,
            padding: "8px 20px",
            color: "white",
            fontWeight: 600,
            fontSize: 14,
            cursor: input.trim() ? "pointer" : "not-allowed",
            opacity: input.trim() ? 1 : 0.5,
          }}
        >
          Send
        </button>
      </form>

      {/* Emoji picker */}
      {showEmojis && (
        <div style={{ padding: "0 12 12", display: "flex", flexWrap: "wrap", gap: 4 }}>
          {emojis.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => toggleEmoji(emoji)}
              style={{
                background: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 8,
                padding: 8,
                fontSize: 20,
                cursor: "pointer",
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface ChatMessageComponentProps {
  message: ChatMessage;
  isOwn: boolean;
  onAddReaction: (messageId: string, emoji: string) => Promise<boolean>;
  onRemoveReaction: (messageId: string, emoji: string) => Promise<boolean>;
}

function ChatMessageComponent({ message, isOwn, onAddReaction, onRemoveReaction }: ChatMessageComponentProps) {
  const [showReactions, setShowReactions] = useState(false);
  const [reactionEmojis] = useState(["👍", "❤️", "🔥", "😂", "😮", "💯", "🎉", "💰"]);

  const hasReacted = (emoji: string) => message.reactions?.some((r) => r.emoji === emoji && r.users.includes(message.userId)) || false;
  const getReactionCount = (emoji: string) => message.reactions?.find((r) => r.emoji === emoji)?.count || 0;

  const handleReactionClick = async (emoji: string) => {
    if (hasReacted(emoji)) {
      await onRemoveReaction(message.id, emoji);
    } else {
      await onAddReaction(message.id, emoji);
    }
  };

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  const roleColors: Record<ChatMessage["role"], string> = {
    user: "rgba(255,255,255,0.7)",
    moderator: "#22d3ee",
    admin: "#f5c24b",
    vip: "#a78bfa",
    bot: "#34d399",
  };

  const typeStyles: Record<ChatMessage["type"], { bg: string; border: string }> = {
    user: { bg: "rgba(255,255,255,0.02)", border: "transparent" },
    system: { bg: "rgba(34,211,238,0.1)", border: "rgba(34,211,238,0.2)" },
    big_win: { bg: "rgba(245,194,75,0.15)", border: "rgba(245,194,75,0.3)" },
    tournament: { bg: "rgba(167,139,250,0.15)", border: "rgba(167,139,250,0.3)" },
    promo: { bg: "rgba(244,114,182,0.15)", border: "rgba(244,114,182,0.3)" },
    jackpot: { bg: "rgba(239,68,68,0.15)", border: "rgba(239,68,68,0.3)" },
  };

  const style = typeStyles[message.type];

  return (
    <div
      style={{
        display: "flex",
        gap: 8,
        padding: 8,
        background: style.bg,
        border: `1px solid ${style.border}`,
        borderRadius: 8,
        alignItems: "flex-start",
        opacity: message.deleted ? 0.5 : 1,
      }}
      onMouseEnter={() => setShowReactions(true)}
      onMouseLeave={() => setShowReactions(false)}
    >
      <div style={{ width: 32, height: 32, borderRadius: "50%", background: "linear-gradient(135deg, #22d3ee, #a78bfa)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}>
        {message.avatar ? (
          <img src={message.avatar} alt="" style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
        ) : (
          message.username.charAt(0).toUpperCase()
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
          <span style={{ fontWeight: 600, fontSize: 13, color: roleColors[message.role] }}>{message.username}</span>
          {message.role !== "user" && (
            <span style={{ fontSize: 10, textTransform: "uppercase", color: roleColors[message.role], background: roleColors[message.role] + "22", padding: "1px 6px", borderRadius: 4 }}>{message.role}</span>
          )}
          {message.type !== "user" && (
            <span style={{ fontSize: 10, textTransform: "uppercase", color: "rgba(255,255,255,0.5)" }}>{message.type}</span>
          )}
          <span style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginLeft: "auto" }}>{formatTime(message.timestamp)}</span>
          {message.edited && <span style={{ fontSize: 10, color: "rgba(255,255,255,0.3)" }}>edited</span>}
        </div>
        <div style={{ fontSize: 13, color: message.deleted ? "rgba(255,255,255,0.4)" : "rgba(255,255,255,0.9)", lineHeight: 1.5, wordBreak: "break-word" }}>
          {message.deleted ? "[Deleted]" : message.message}
        </div>
        {message.reactions && message.reactions.length > 0 && (
          <div style={{ display: "flex", gap: 4, marginTop: 6, flexWrap: "wrap" }}>
            {message.reactions.map((r) => (
              <button
                key={r.emoji}
                onClick={() => handleReactionClick(r.emoji)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "2px 8px",
                  borderRadius: 12,
                  background: hasReacted(r.emoji) ? "rgba(34,211,238,0.2)" : "rgba(255,255,255,0.05)",
                  border: `1px solid ${hasReacted(r.emoji) ? "#22d3ee" : "rgba(255,255,255,0.1)"}`,
                  color: "white",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                {r.emoji}
                {r.count > 0 && <span>{r.count}</span>}
              </button>
            ))}
          </div>
        )}
        {showReactions && !message.deleted && (
          <div style={{ display: "flex", gap: 4, marginTop: 6, flexWrap: "wrap" }}>
            {reactionEmojis.map((emoji) => (
              <button
                key={emoji}
                onClick={() => handleReactionClick(emoji)}
                style={{
                  padding: 6,
                  borderRadius: 8,
                  background: "rgba(255,255,255,0.05)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  fontSize: 16,
                  cursor: "pointer",
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
