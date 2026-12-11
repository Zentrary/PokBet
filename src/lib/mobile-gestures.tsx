"use client";

/**
 * Mobile Haptic & Gesture Support
 *
 * Provides:
 * - Vibration API integration with fallbacks
 * - Touch gestures (swipe, pinch, tap, long press, pull-to-refresh)
 * - Game-specific gesture mappings
 * - Accessibility-compliant gesture alternatives
 */

import { useEffect, useRef, useState, useCallback } from "react";

import * as React from "react";
export type HapticPattern =
  | "light"
  | "medium"
  | "heavy"
  | "success"
  | "error"
  | "warning"
  | "selection"
  | "win-small"
  | "win-medium"
  | "win-big"
  | "win-huge"
  | "win-jackpot"
  | "spin"
  | "bust"
  | "cashout"
  | "bonus"
  | "jackpot";

export interface HapticConfig {
  enabled: boolean;
  intensity: "low" | "medium" | "high";
  patterns: Record<HapticPattern, number[]>;
}

const DEFAULT_HAPTIC_CONFIG: HapticConfig = {
  enabled: true,
  intensity: "medium",
  patterns: {
    light: [5],
    medium: [15],
    heavy: [30],
    success: [10, 50, 10],
    error: [50, 30, 50],
    warning: [20, 100, 20],
    selection: [3],
    "win-small": [10, 30, 10],
    "win-medium": [15, 50, 15, 50, 15],
    "win-big": [20, 40, 20, 40, 20, 40, 20],
    "win-huge": [30, 30, 30, 30, 30, 30, 30, 30, 30],
    "win-jackpot": [50, 20, 50, 20, 50, 20, 50, 20, 50, 20, 50, 20, 50],
    spin: [5, 10, 5, 10, 5],
    bust: [100, 50, 100],
    cashout: [10, 50, 10, 50, 10],
    bonus: [20, 100, 20, 100, 20],
    jackpot: [100, 50, 100, 50, 100, 50, 100, 50, 100],
  },
};

export type GestureType =
  | "tap"
  | "double-tap"
  | "long-press"
  | "swipe-left"
  | "swipe-right"
  | "swipe-up"
  | "swipe-down"
  | "pinch-in"
  | "pinch-out"
  | "pan"
  | "pull-to-refresh";

export interface GestureEvent {
  type: GestureType;
  target: EventTarget | null;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  deltaX: number;
  deltaY: number;
  distance: number;
  velocity: number;
  duration: number;
  scale?: number;
  direction?: "horizontal" | "vertical";
  originalEvent: TouchEvent | MouseEvent;
}

export interface GestureConfig {
  enabled: boolean;
  tapThreshold: number; // max distance for tap
  tapTimeout: number; // max time for tap
  doubleTapTimeout: number; // max time between taps
  longPressDelay: number; // min time for long press
  swipeThreshold: number; // min distance for swipe
  swipeVelocityThreshold: number; // min velocity for swipe
  pinchThreshold: number; // min scale change for pinch
  pullToRefreshThreshold: number; // min pull distance
  preventDefault: boolean;
}

const DEFAULT_GESTURE_CONFIG: GestureConfig = {
  enabled: true,
  tapThreshold: 10,
  tapTimeout: 200,
  doubleTapTimeout: 300,
  longPressDelay: 500,
  swipeThreshold: 50,
  swipeVelocityThreshold: 0.3,
  pinchThreshold: 0.1,
  pullToRefreshThreshold: 80,
  preventDefault: false,
};

/**
 * Haptic feedback manager
 */
export class HapticManager {
  private config: HapticConfig;
  private supported = false;
  private gamepadHaptics = false;

  constructor(config: Partial<HapticConfig> = {}) {
    this.config = { ...DEFAULT_HAPTIC_CONFIG, ...config };
    this.checkSupport();
  }

  private checkSupport(): void {
    // Check Vibration API
    if ("vibrate" in navigator) {
      this.supported = true;
    }

    // Check Gamepad Haptics API
    if ("getGamepads" in navigator) {
      const gamepads = navigator.getGamepads();
      for (const gp of gamepads) {
        if (gp && gp.hapticActuators && gp.hapticActuators.length > 0) {
          this.gamepadHaptics = true;
          break;
        }
      }
    }
  }

  isSupported(): boolean {
    return this.supported || this.gamepadHaptics;
  }

  getConfig(): Readonly<HapticConfig> {
    return this.config;
  }

  setEnabled(enabled: boolean): void {
    this.config.enabled = enabled;
  }

  setIntensity(intensity: HapticConfig["intensity"]): void {
    this.config.intensity = intensity;
  }

  trigger(pattern: HapticPattern): void {
    if (!this.config.enabled || !this.supported) return;

    const patternArray = this.config.patterns[pattern];
    if (!patternArray) return;

    // Apply intensity multiplier
    const multiplier = this.config.intensity === "low" ? 0.5 : this.config.intensity === "high" ? 1.5 : 1;
    const adjustedPattern = patternArray.map((ms) => Math.round(ms * multiplier));

    try {
      navigator.vibrate(adjustedPattern);
    } catch (error) {
      console.warn("[Haptic] Vibration failed:", error);
    }
  }

  triggerCustom(pattern: number[]): void {
    if (!this.config.enabled || !this.supported) return;

    const multiplier = this.config.intensity === "low" ? 0.5 : this.config.intensity === "high" ? 1.5 : 1;
    const adjustedPattern = pattern.map((ms) => Math.round(ms * multiplier));

    try {
      navigator.vibrate(adjustedPattern);
    } catch (error) {
      console.warn("[Haptic] Custom vibration failed:", error);
    }
  }

  stop(): void {
    if (this.supported) {
      navigator.vibrate(0);
    }
  }

  updateConfig(config: Partial<HapticConfig>): void {
    this.config = { ...this.config, ...config };
  }
}

// Singleton instance
export const hapticManager = new HapticManager();

/**
 * React hook for haptic feedback
 */
export function useHaptics() {
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [intensity, setIntensity] = useState<HapticConfig["intensity"]>("medium");

  useEffect(() => {
    setSupported(hapticManager.isSupported());
    setEnabled(hapticManager.getConfig().enabled);
    setIntensity(hapticManager.getConfig().intensity);
  }, []);

  const trigger = useCallback((pattern: HapticPattern) => {
    hapticManager.trigger(pattern);
  }, []);

  const triggerCustom = useCallback((pattern: number[]) => {
    hapticManager.triggerCustom(pattern);
  }, []);

  const stop = useCallback(() => {
    hapticManager.stop();
  }, []);

  const toggle = useCallback(() => {
    const newEnabled = !enabled;
    setEnabled(newEnabled);
    hapticManager.setEnabled(newEnabled);
  }, [enabled]);

  const setIntensityLevel = useCallback((level: HapticConfig["intensity"]) => {
    setIntensity(level);
    hapticManager.setIntensity(level);
  }, []);

  return {
    supported,
    enabled,
    intensity,
    trigger,
    triggerCustom,
    stop,
    toggle,
    setIntensity: setIntensityLevel,
  };
}

/**
 * Gesture detector
 */
export class GestureDetector {
  private element: HTMLElement;
  private config: GestureConfig;
  private handlers = new Map<GestureType, Set<(event: GestureEvent) => void>>();
  private touchState: {
    touches: Touch[];
    startTime: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    tapCount: number;
    lastTapTime: number;
    longPressTimer: NodeJS.Timeout | null;
    isLongPress: boolean;
    isPanning: boolean;
    initialDistance: number;
    initialScale: number;
  } = {
    touches: [],
    startTime: 0,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    tapCount: 0,
    lastTapTime: 0,
    longPressTimer: null,
    isLongPress: false,
    isPanning: false,
    initialDistance: 0,
    initialScale: 1,
  };

  constructor(element: HTMLElement, config: Partial<GestureConfig> = {}) {
    this.element = element;
    this.config = { ...DEFAULT_GESTURE_CONFIG, ...config };
    this.bindEvents();
  }

  private bindEvents(): void {
    this.element.addEventListener("touchstart", this.onTouchStart.bind(this), { passive: !this.config.preventDefault });
    this.element.addEventListener("touchmove", this.onTouchMove.bind(this), { passive: !this.config.preventDefault });
    this.element.addEventListener("touchend", this.onTouchEnd.bind(this), { passive: !this.config.preventDefault });
    this.element.addEventListener("touchcancel", this.onTouchCancel.bind(this), { passive: true });

    // Mouse events for desktop testing
    this.element.addEventListener("mousedown", this.onMouseDown.bind(this));
    this.element.addEventListener("mousemove", this.onMouseMove.bind(this));
    this.element.addEventListener("mouseup", this.onMouseUp.bind(this));
    this.element.addEventListener("mouseleave", this.onMouseLeave.bind(this));
  }

  private getTouchCenter(touches: TouchList | Touch[]): { x: number; y: number } {
    let x = 0, y = 0;
    for (const touch of touches) {
      x += touch.clientX;
      y += touch.clientY;
    }
    return { x: x / touches.length, y: y / touches.length };
  }

  private getTouchDistance(touches: TouchList | Touch[]): number {
    if (touches.length < 2) return 0;
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  private createGestureEvent(
    type: GestureType,
    originalEvent: TouchEvent | MouseEvent,
    overrides: Partial<GestureEvent> = {}
  ): GestureEvent {
    const { startX, startY, lastX, lastY, startTime, lastTime } = this.touchState;
    const now = performance.now();

    return {
      type,
      target: originalEvent.target,
      startX,
      startY,
      currentX: lastX,
      currentY: lastY,
      deltaX: lastX - startX,
      deltaY: lastY - startY,
      distance: Math.sqrt((lastX - startX) ** 2 + (lastY - startY) ** 2),
      velocity: Math.sqrt((lastX - startX) ** 2 + (lastY - startY) ** 2) / (now - startTime) * 1000,
      duration: now - startTime,
      originalEvent,
      ...overrides,
    };
  }

  private emit(type: GestureType, originalEvent: TouchEvent | MouseEvent, overrides: Partial<GestureEvent> = {}): void {
    const event = this.createGestureEvent(type, originalEvent, overrides);
    this.handlers.get(type)?.forEach((handler) => {
      try {
        handler(event);
      } catch (error) {
        console.error(`[Gesture] Handler error for ${type}:`, error);
      }
    });
  }

  private onTouchStart(event: TouchEvent): void {
    if (!this.config.enabled) return;

    const touches = Array.from(event.touches);
    const center = this.getTouchCenter(touches);
    const now = performance.now();

    this.touchState = {
      ...this.touchState,
      touches,
      startTime: now,
      startX: center.x,
      startY: center.y,
      lastX: center.x,
      lastY: center.y,
      lastTime: now,
      initialDistance: this.getTouchDistance(touches),
      initialScale: 1,
    };

    // Long press timer
    this.touchState.longPressTimer = setTimeout(() => {
      this.touchState.isLongPress = true;
      this.emit("long-press", event);
      hapticManager.trigger("selection");
    }, this.config.longPressDelay);

    // Double tap detection
    if (now - this.touchState.lastTapTime < this.config.doubleTapTimeout) {
      this.touchState.tapCount++;
    } else {
      this.touchState.tapCount = 1;
    }
    this.touchState.lastTapTime = now;
  }

  private onTouchMove(event: TouchEvent): void {
    if (!this.config.enabled) return;

    const touches = Array.from(event.touches);
    const center = this.getTouchCenter(touches);
    const now = performance.now();

    const deltaX = center.x - this.touchState.lastX;
    const deltaY = center.y - this.touchState.lastY;
    const distance = Math.sqrt((center.x - this.touchState.startX) ** 2 + (center.y - this.touchState.startY) ** 2);

    // Cancel long press if moved too much
    if (distance > this.config.tapThreshold && this.touchState.longPressTimer) {
      clearTimeout(this.touchState.longPressTimer);
      this.touchState.longPressTimer = null;
      this.touchState.isLongPress = false;
    }

    // Pinch detection
    if (touches.length >= 2) {
      const currentDistance = this.getTouchDistance(touches);
      const scale = currentDistance / this.touchState.initialDistance;

      if (Math.abs(scale - 1) > this.config.pinchThreshold) {
        this.emit("pinch-out", event, { scale });
        if (scale < 1) this.emit("pinch-in", event, { scale });
      }
    } else {
      // Pan/swipe detection
      if (distance > this.config.tapThreshold && !this.touchState.isPanning) {
        this.touchState.isPanning = true;
      }

      if (this.touchState.isPanning) {
        this.emit("pan", event, { direction: Math.abs(deltaX) > Math.abs(deltaY) ? "horizontal" : "vertical" });
      }
    }

    this.touchState.lastX = center.x;
    this.touchState.lastY = center.y;
    this.touchState.lastTime = now;
  }

  private onTouchEnd(event: TouchEvent): void {
    if (!this.config.enabled) return;

    const now = performance.now();
    const duration = now - this.touchState.startTime;
    const distance = Math.sqrt(
      (this.touchState.lastX - this.touchState.startX) ** 2 +
      (this.touchState.lastY - this.touchState.startY) ** 2
    );
    const velocity = distance / duration * 1000;

    // Clear long press timer
    if (this.touchState.longPressTimer) {
      clearTimeout(this.touchState.longPressTimer);
      this.touchState.longPressTimer = null;
    }

    // If long press was triggered, don't fire tap
    if (this.touchState.isLongPress) {
      this.touchState.isLongPress = false;
      this.touchState.isPanning = false;
      return;
    }

    // Swipe detection
    if (distance > this.config.swipeThreshold && velocity > this.config.swipeVelocityThreshold) {
      const angle = Math.atan2(this.touchState.lastY - this.touchState.startY, this.touchState.lastX - this.touchState.startX);
      const absAngle = Math.abs(angle);

      if (absAngle < Math.PI / 4 || absAngle > 3 * Math.PI / 4) {
        // Horizontal swipe
        this.emit(angle > 0 ? "swipe-right" : "swipe-left", event);
      } else {
        // Vertical swipe
        this.emit(angle > 0 ? "swipe-down" : "swipe-up", event);
      }
    }
    // Tap detection
    else if (distance <= this.config.tapThreshold && duration <= this.config.tapTimeout) {
      if (this.touchState.tapCount >= 2) {
        this.emit("double-tap", event);
        this.touchState.tapCount = 0;
      } else {
        this.emit("tap", event);
      }
    }

    // Pull to refresh detection
    if (this.touchState.startY < 50 && this.touchState.lastY - this.touchState.startY > this.config.pullToRefreshThreshold) {
      this.emit("pull-to-refresh", event);
    }

    this.touchState.isPanning = false;
  }

  private onTouchCancel(event: TouchEvent): void {
    if (this.touchState.longPressTimer) {
      clearTimeout(this.touchState.longPressTimer);
      this.touchState.longPressTimer = null;
    }
    this.touchState.isLongPress = false;
    this.touchState.isPanning = false;
  }

  // Mouse event handlers for desktop
  private onMouseDown(event: MouseEvent): void {
    const touch = { clientX: event.clientX, clientY: event.clientY } as Touch;
    const fakeEvent = { touches: [touch], target: event.target } as unknown as TouchEvent;
    this.onTouchStart(fakeEvent);
  }

  private onMouseMove(event: MouseEvent): void {
    if (this.touchState.touches.length === 0) return;
    const touch = { clientX: event.clientX, clientY: event.clientY } as Touch;
    const fakeEvent = { touches: [touch], target: event.target } as unknown as TouchEvent;
    this.onTouchMove(fakeEvent);
  }

  private onMouseUp(event: MouseEvent): void {
    const fakeEvent = { touches: [], target: event.target } as unknown as TouchEvent;
    this.onTouchEnd(fakeEvent);
  }

  private onMouseLeave(event: MouseEvent): void {
    const fakeEvent = { touches: [], target: event.target } as unknown as TouchEvent;
    this.onTouchCancel(fakeEvent);
  }

  /**
   * Register a gesture handler
   */
  on(type: GestureType, handler: (event: GestureEvent) => void): () => void {
    if (!this.handlers.has(type)) {
      this.handlers.set(type, new Set());
    }
    this.handlers.get(type)!.add(handler);

    return () => {
      this.handlers.get(type)?.delete(handler);
    };
  }

  /**
   * Update configuration
   */
  updateConfig(config: Partial<GestureConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * Destroy detector
   */
  destroy(): void {
    this.element.removeEventListener("touchstart", this.onTouchStart.bind(this));
    this.element.removeEventListener("touchmove", this.onTouchMove.bind(this));
    this.element.removeEventListener("touchend", this.onTouchEnd.bind(this));
    this.element.removeEventListener("touchcancel", this.onTouchCancel.bind(this));
    this.element.removeEventListener("mousedown", this.onMouseDown.bind(this));
    this.element.removeEventListener("mousemove", this.onMouseMove.bind(this));
    this.element.removeEventListener("mouseup", this.onMouseUp.bind(this));
    this.element.removeEventListener("mouseleave", this.onMouseLeave.bind(this));
    this.handlers.clear();
  }
}

/**
 * React hook for gesture detection
 */
export function useGestures<T extends HTMLElement>(elementRef: React.RefObject<T | null>, config: Partial<GestureConfig> = {}) {
  const detectorRef = useRef<GestureDetector | null>(null);
  const [gestureState, setGestureState] = useState<GestureEvent | null>(null);

  useEffect(() => {
    if (!elementRef.current) return;

    detectorRef.current = new GestureDetector(elementRef.current, config);

    // Set up handlers for all gesture types to update state
    const gestureTypes: GestureType[] = [
      "tap", "double-tap", "long-press",
      "swipe-left", "swipe-right", "swipe-up", "swipe-down",
      "pinch-in", "pinch-out", "pan", "pull-to-refresh"
    ];

    const unsubscribers = gestureTypes.map((type) =>
      detectorRef.current!.on(type, (event) => {
        setGestureState(event);
        // Clear after a short delay
        setTimeout(() => setGestureState(null), 100);
      })
    );

    return () => {
      unsubscribers.forEach((unsub) => unsub());
      detectorRef.current?.destroy();
      detectorRef.current = null;
    };
  }, [elementRef, config]);

  const onGesture = useCallback((type: GestureType, handler: (event: GestureEvent) => void) => {
    return detectorRef.current?.on(type, handler) || (() => {});
  }, []);

  return { gestureState, onGesture };
}

/**
 * Game-specific gesture mappings
 */
export const gameGestures = {
  // Crash: swipe up to cash out, swipe down to auto-cashout config
  crash: {
    "swipe-up": "cashout",
    "swipe-down": "open-auto-cashout",
    "long-press": "show-stats",
    "tap": "place-bet",
  },

  // Mines: tap to reveal, long press to flag
  mines: {
    "tap": "reveal-tile",
    "long-press": "flag-tile",
    "swipe-left": "prev-board",
    "swipe-right": "next-board",
  },

  // Plinko: swipe down to drop, swipe left/right to adjust risk
  plinko: {
    "swipe-down": "drop-ball",
    "swipe-left": "decrease-risk",
    "swipe-right": "increase-risk",
    "tap": "drop-ball",
    "long-press": "open-settings",
  },

  // Dice: swipe left/right to adjust chance, swipe up to roll
  dice: {
    "swipe-left": "decrease-chance",
    "swipe-right": "increase-chance",
    "swipe-up": "roll",
    "tap": "roll",
    "long-press": "open-strategies",
  },

  // Wheel: swipe down to spin, swipe left/right to change color
  wheel: {
    "swipe-down": "spin",
    "swipe-left": "prev-color",
    "swipe-right": "next-color",
    "tap": "spin",
  },

  // Slots: swipe down to spin, swipe left/right to change bet
  slots: {
    "swipe-down": "spin",
    "swipe-left": "decrease-bet",
    "swipe-right": "increase-bet",
    "tap": "spin",
    "long-press": "open-paytable",
  },

  // Card games: swipe up to hit, swipe down to stand, swipe left/right for bet
  blackjack: {
    "swipe-up": "hit",
    "swipe-down": "stand",
    "swipe-left": "decrease-bet",
    "swipe-right": "increase-bet",
    "double-tap": "double-down",
    "long-press": "show-strategy",
  },

  // Roulette: tap to place bet, swipe to clear
  roulette: {
    "tap": "place-chip",
    "swipe-left": "clear-bets",
    "swipe-right": "repeat-bet",
    "long-press": "open-bet-types",
  },

  // Generic: pull to refresh for balance
  generic: {
    "pull-to-refresh": "refresh-balance",
  },
};

/**
 * Hook for game-specific gestures
 */
export function useGameGestures<T extends HTMLElement>(gameId: string, elementRef: React.RefObject<T | null>) {
  const mappings = gameGestures[gameId as keyof typeof gameGestures] || {};
  const { onGesture } = useGestures(elementRef);

  useEffect(() => {
    const unsubscribers: (() => void)[] = [];

    for (const [gesture, action] of Object.entries(mappings)) {
      const unsubscribe = onGesture(gesture as GestureType, (event) => {
        // Dispatch custom event for game components to listen
        window.dispatchEvent(new CustomEvent(`game-gesture-${gameId}`, {
          detail: { gesture, action, event },
        }));
      });
      unsubscribers.push(unsubscribe);
    }

    return () => {
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [gameId, mappings, onGesture]);

  return mappings;
}

/**
 * Pull to refresh component
 */
export interface PullToRefreshProps {
  onRefresh: () => Promise<void>;
  threshold?: number;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export function PullToRefresh({ onRefresh, threshold = 80, children, className = "", style = {} }: PullToRefreshProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pulling, setPulling] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startYRef = useRef(0);

  const { onGesture } = useGestures(containerRef, { pullToRefreshThreshold: threshold });

  useEffect(() => {
    const unsubscribe = onGesture("pull-to-refresh", async () => {
      if (refreshing) return;
      setRefreshing(true);
      setPulling(false);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
      }
    });

    return unsubscribe;
  }, [onRefresh, onGesture, refreshing]);

  // Touch handlers for visual feedback
  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (refreshing) return;
    startYRef.current = e.touches[0].clientY;
    setPulling(true);
  }, [refreshing]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (!pulling || refreshing) return;
    const currentY = e.touches[0].clientY;
    const distance = Math.max(0, currentY - startYRef.current);
    setPullDistance(Math.min(distance, threshold * 1.5));
  }, [pulling, refreshing, threshold]);

  const onTouchEnd = useCallback(() => {
    setPulling(false);
    setPullDistance(0);
  }, []);

  const progress = Math.min(pullDistance / threshold, 1);
  const shouldRefresh = pullDistance >= threshold && !refreshing;

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        position: "relative",
        overflow: "hidden",
        touchAction: "pan-y",
        ...style,
      }}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      {/* Pull indicator */}
      <div
        style={{
          position: "absolute",
          top: -60,
          left: "50%",
          transform: `translateX(-50%) translateY(${Math.min(pullDistance, threshold)}px)`,
          width: 40,
          height: 40,
          borderRadius: "50%",
          border: `3px solid ${shouldRefresh ? "#22d3ee" : "rgba(34,211,238,0.3)"}`,
          borderTopColor: "transparent",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          opacity: pulling ? progress : 0,
          transition: "opacity 0.2s, transform 0.1s",
          zIndex: 10,
        }}
      >
        {refreshing ? (
          <div className="animate-spin" style={{ width: 20, height: 20, border: "2px solid #22d3ee", borderTopColor: "transparent", borderRadius: "50%" }} />
        ) : shouldRefresh ? (
          <span style={{ color: "#22d3ee", fontSize: 16 }}>↓</span>
        ) : (
          <span style={{ color: "rgba(34,211,238,0.5)", fontSize: 16 }}>↓</span>
        )}
      </div>

      <div style={{ transform: `translateY(${pulling ? pullDistance * 0.5 : 0}px)`, transition: "transform 0.1s" }}>
        {children}
      </div>
    </div>
  );
}

/**
 * Swipeable card/list item
 */
export interface SwipeableProps {
  children: React.ReactNode;
  leftActions?: SwipeAction[];
  rightActions?: SwipeAction[];
  threshold?: number;
  className?: string;
  style?: React.CSSProperties;
}

export interface SwipeAction {
  label: string;
  icon?: React.ReactNode;
  color: string;
  onClick: () => void;
  autoClose?: boolean;
}

export function Swipeable({ children, leftActions = [], rightActions = [], threshold = 80, className = "", style = {} }: SwipeableProps) {
  const elementRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const [openSide, setOpenSide] = useState<"left" | "right" | null>(null);
  const startXRef = useRef(0);

  const { onGesture } = useGestures(elementRef, { swipeThreshold: threshold });

  useEffect(() => {
    const unsubLeft = onGesture("swipe-left", () => {
      if (rightActions.length > 0) {
        setOffset(-threshold);
        setOpenSide("right");
      }
    });

    const unsubRight = onGesture("swipe-right", () => {
      if (leftActions.length > 0) {
        setOffset(threshold);
        setOpenSide("left");
      }
    });

    const unsubPan = onGesture("pan", (event) => {
      if (event.direction !== "horizontal") return;
      const newOffset = Math.max(-threshold, Math.min(threshold, event.deltaX));
      setOffset(newOffset);
    });

    return () => {
      unsubLeft();
      unsubRight();
      unsubPan();
    };
  }, [onGesture, leftActions, rightActions, threshold]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    startXRef.current = e.touches[0].clientX;
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    const currentX = e.touches[0].clientX;
    const deltaX = currentX - startXRef.current;
    const newOffset = Math.max(-threshold, Math.min(threshold, deltaX));
    setOffset(newOffset);
  }, [threshold]);

  const handleTouchEnd = useCallback(() => {
    if (Math.abs(offset) > threshold / 2) {
      setOffset(offset > 0 ? threshold : -threshold);
      setOpenSide(offset > 0 ? "left" : "right");
    } else {
      setOffset(0);
      setOpenSide(null);
    }
  }, [offset, threshold]);

  const close = useCallback(() => {
    setOffset(0);
    setOpenSide(null);
  }, []);

  const actionWidth = Math.max(
    leftActions.length * 80,
    rightActions.length * 80
  );

  return (
    <div
      ref={elementRef}
      className={className}
      style={{
        position: "relative",
        overflow: "hidden",
        touchAction: "pan-x",
        ...style,
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Left actions */}
      {leftActions.length > 0 && (
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: actionWidth,
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-start",
            paddingLeft: 16,
            gap: 8,
            zIndex: 1,
          }}
        >
          {leftActions.map((action, i) => (
            <button
              key={i}
              onClick={() => { action.onClick(); if (action.autoClose !== false) close(); }}
              style={{
                background: action.color,
                color: "white",
                border: "none",
                borderRadius: 8,
                padding: "8px 16px",
                display: "flex",
                alignItems: "center",
                gap: 8,
                cursor: "pointer",
              }}
            >
              {action.icon}
              <span>{action.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Content */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          transform: `translateX(${offset}px)`,
          transition: "transform 0.2s cubic-bezier(0.25, 0.46, 0.45, 0.94)",
          background: "inherit",
        }}
      >
        {children}
      </div>

      {/* Right actions */}
      {rightActions.length > 0 && (
        <div
          style={{
            position: "absolute",
            right: 0,
            top: 0,
            bottom: 0,
            width: actionWidth,
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            paddingRight: 16,
            gap: 8,
            zIndex: 1,
          }}
        >
          {rightActions.map((action, i) => (
            <button
              key={i}
              onClick={() => { action.onClick(); if (action.autoClose !== false) close(); }}
              style={{
                background: action.color,
                color: "white",
                border: "none",
                borderRadius: 8,
                padding: "8px 16px",
                display: "flex",
                alignItems: "center",
                gap: 8,
                cursor: "pointer",
              }}
            >
              <span>{action.label}</span>
              {action.icon}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
