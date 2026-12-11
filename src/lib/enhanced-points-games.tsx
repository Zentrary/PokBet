"use client";

/**
 * Enhanced Points Games
 *
 * Multiplayer Crash, Pattern Reveal Mines, Physics Plinko, Auto Strategies Dice, etc.
 */

import { useEffect, useRef, useState, useCallback } from "react";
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
export interface CrashPlayerCashout {
  userId: string;
  username: string;
  avatar?: string;
  cashoutMultiplier: number;
  stake: number;
  payout: number;
  timestamp: number;
  isDemo: boolean;
}

export interface CrashMultiplayerState {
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
    if (this.state && cashout.timestamp > 0) {
      this.state.players.push(cashout);
      this.notifySubscribers();
    }
  }

  cashout(userId: string, username: string, avatar: string | undefined, stake: number, multiplier: number, isDemo: boolean): void {
    if (!this.state) return;

    const cashout: CrashPlayerCashout = {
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
      data: { ...cashout, roundId: this.state.roundId },
    });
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

export const crashMultiplayerManager = new CrashMultiplayerManager();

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
    crashMultiplayerManager.cashout(profile.id, profile.username || "Player", undefined, stake, multiplier, isDemo);
    setMyCashout({
      userId: profile.id,
      username: profile.username || "Player",
      avatar: undefined,
      cashoutMultiplier: multiplier,
      stake,
      payout: Math.floor(stake * multiplier),
      timestamp: Date.now(),
      isDemo,
    });
  }, [profile]);

  return { state, myCashout, cashout };
}

/**
 * Crash Multiplayer UI Component
 */
export interface CrashMultiplayerFeedProps {
  state: CrashMultiplayerState | null;
  myCashout: CrashPlayerCashout | null;
  className?: string;
  style?: React.CSSProperties;
  maxVisible?: number;
}

export function CrashMultiplayerFeed({ state, myCashout, className = "", style = {}, maxVisible = 10 }: CrashMultiplayerFeedProps) {
  if (!state) return null;

  const formatNumber = (num: number) => {
    if (num >= 1e6) return (num / 1e6).toFixed(1) + "M";
    if (num >= 1e3) return (num / 1e3).toFixed(1) + "K";
    return num.toLocaleString();
  };

  const sortedPlayers = [...state.players].sort((a, b) => b.cashoutMultiplier - a.cashoutMultiplier);
  const visiblePlayers = sortedPlayers.slice(0, maxVisible);

  return (
    <div className={`crash-multiplayer-feed ${className}`} style={{ ...style }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
        <span style={{ fontWeight: 600, fontSize: 12, color: "#22d3ee" }}>LIVE CASHOUTS</span>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
          <span>Players: {state.players.length}</span>
          {state.busted && (
            <span style={{ color: "#ef4444", animation: "pulse 1s infinite" }}>BUSTED at ×{state.bustMultiplier.toFixed(2)}</span>
          )}
        </div>
      </div>

      {/* My cashout highlight */}
      {myCashout && (
        <div style={{ padding: "8px 12px", background: "rgba(52,211,153,0.1)", borderBottom: "1px solid rgba(52,211,153,0.2)", display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 10, color: "#34d399", fontWeight: 600, textTransform: "uppercase" }}>YOU</span>
          <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 14, color: "#34d399" }}>×{myCashout.cashoutMultiplier.toFixed(2)}</span>
          <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 600, fontSize: 12, color: "#34d399" }}>+{formatNumber(myCashout.payout)}</span>
        </div>
      )}

      {/* Player list */}
      <div style={{ maxHeight: 200, overflowY: "auto" }}>
        {visiblePlayers.length === 0 ? (
          <div style={{ padding: 20, textAlign: "center", color: "rgba(255,255,255,0.4)", fontSize: 12 }}>
            {state.busted ? "Round busted! No cashouts." : "Waiting for cashouts..."}
          </div>
        ) : (
          visiblePlayers.map((player, index) => (
            <div
              key={`${player.userId}-${player.timestamp}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 12px",
                background: index % 2 === 0 ? "rgba(255,255,255,0.02)" : "transparent",
                borderBottom: "1px solid rgba(255,255,255,0.02)",
              }}
            >
              <span style={{ width: 20, textAlign: "center", fontSize: 10, color: "rgba(255,255,255,0.4)" }}>{index + 1}</span>
              {player.avatar && <img src={player.avatar} alt="" style={{ width: 18, height: 18, borderRadius: "50%", objectFit: "cover" }} />}
              <span style={{ fontSize: 11, color: "rgba(255,255,255,0.8)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 80 }}>{player.username}</span>
              <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 12, color: player.cashoutMultiplier >= 10 ? "#f5c24b" : "#22d3ee" }}>×{player.cashoutMultiplier.toFixed(2)}</span>
              <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 600, fontSize: 11, color: "#34d399" }}>+{formatNumber(player.payout)}</span>
              {player.isDemo && <span style={{ fontSize: 9, color: "rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.05)", padding: "1px 4px", borderRadius: 3 }}>DEMO</span>}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/**
 * Mines Pattern Reveal - Visual mine pattern on bust
 */
export interface MinesPatternRevealConfig {
  gridSize: number; // 5x5 = 25
  mineCount: number;
  revealDelay: number; // ms between reveals
  showSafePath: boolean;
}

export function useMinesPatternReveal(config: MinesPatternRevealConfig) {
  const [revealing, setRevealing] = useState(false);
  const [revealedMines, setRevealedMines] = useState<Set<number>>(new Set());
  const [revealedSafe, setRevealedSafe] = useState<Set<number>>(new Set());
  const [currentRevealIndex, setCurrentRevealIndex] = useState(0);
  const minePositionsRef = useRef<number[]>([]);
  const safePositionsRef = useRef<number[]>([]);
  const revealTimerRef = useRef<NodeJS.Timeout | null>(null);
  const { trigger: triggerParticles } = useFullscreenParticles();

  const startReveal = useCallback((minePositions: number[], playerPicks: number[]) => {
    minePositionsRef.current = minePositions;
    safePositionsRef.current = Array.from({ length: config.gridSize }, (_, i) => i).filter((i) => !minePositions.includes(i) && !playerPicks.includes(i));
    setRevealedMines(new Set());
    setRevealedSafe(new Set());
    setCurrentRevealIndex(0);
    setRevealing(true);

    // Reveal mines first with delay
    revealTimerRef.current = setInterval(() => {
      setCurrentRevealIndex((prev) => {
        const next = prev + 1;
        if (next <= minePositionsRef.current.length) {
          setRevealedMines((prev) => new Set([...prev, minePositionsRef.current[next - 1]]));
          // Trigger particle for each mine
          const mineIndex = minePositionsRef.current[next - 1];
          const x = (mineIndex % 5) / 5 * window.innerWidth;
          const y = Math.floor(mineIndex / 5) / 5 * window.innerHeight;
          triggerParticles("multiplierReveal", x, y);
        }
        if (next >= minePositionsRef.current.length) {
          // Start revealing safe tiles
          if (config.showSafePath) {
            setTimeout(() => revealSafeTiles(), 500);
          } else {
            setRevealing(false);
            if (revealTimerRef.current) clearInterval(revealTimerRef.current);
          }
        }
        return next;
      });
    }, config.revealDelay);
  }, [config, triggerParticles]);

  const revealSafeTiles = useCallback(() => {
    let safeIndex = 0;
    const safeTimer = setInterval(() => {
      if (safeIndex < safePositionsRef.current.length) {
        setRevealedSafe((prev) => new Set([...prev, safePositionsRef.current[safeIndex]]));
        safeIndex++;
      } else {
        clearInterval(safeTimer);
        setRevealing(false);
      }
    }, config.revealDelay / 2);
  }, [config]);

  const stopReveal = useCallback(() => {
    if (revealTimerRef.current) clearInterval(revealTimerRef.current);
    setRevealing(false);
  }, []);

  const isMineRevealed = useCallback((index: number) => revealedMines.has(index), [revealedMines]);
  const isSafeRevealed = useCallback((index: number) => revealedSafe.has(index), [revealedSafe]);

  useEffect(() => {
    return () => {
      if (revealTimerRef.current) clearInterval(revealTimerRef.current);
    };
  }, []);

  return { revealing, revealedMines, revealedSafe, isMineRevealed, isSafeRevealed, startReveal, stopReveal };
}

/**
 * Mines Pattern Reveal UI
 */
export interface MinesPatternRevealOverlayProps {
  minePositions: number[];
  playerPicks: number[];
  gridSize?: number;
  onComplete?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export function MinesPatternRevealOverlay({ minePositions, playerPicks, gridSize = 25, onComplete, className = "", style = {} }: MinesPatternRevealOverlayProps) {
  const config = { gridSize, mineCount: minePositions.length, revealDelay: 100, showSafePath: true };
  const { revealing, isMineRevealed, isSafeRevealed, startReveal, stopReveal } = useMinesPatternReveal(config);

  useEffect(() => {
    if (minePositions.length > 0) {
      startReveal(minePositions, playerPicks);
    }
    return () => stopReveal();
  }, [minePositions, playerPicks, startReveal, stopReveal]);

  useEffect(() => {
    if (!revealing && minePositions.length > 0) {
      onComplete?.();
    }
  }, [revealing, minePositions, onComplete]);

  if (!revealing && minePositions.length === 0) return null;

  return (
    <div className={`mines-pattern-reveal ${className}`} style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 100, ...style }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 2, width: "100%", height: "100%" }}>
        {Array.from({ length: gridSize }).map((_, i) => {
          const mine = minePositions.includes(i);
          const picked = playerPicks.includes(i);
          const mineRevealed = isMineRevealed(i);
          const safeRevealed = isSafeRevealed(i);

          let bgColor = "rgba(255,255,255,0.02)";
          let borderColor = "rgba(255,255,255,0.1)";
          let content = "";

          if (picked) {
            if (mine) {
              bgColor = "rgba(239,68,68,0.3)";
              borderColor = "#ef4444";
              content = "💣";
            } else {
              bgColor = "rgba(52,211,153,0.2)";
              borderColor = "#34d399";
              content = "💎";
            }
          } else if (mineRevealed) {
            bgColor = "rgba(239,68,68,0.2)";
            borderColor = "#ef4444";
            content = "💣";
          } else if (safeRevealed) {
            bgColor = "rgba(52,211,153,0.1)";
            borderColor = "#34d399";
            content = "💎";
          }

          return (
            <div
              key={i}
              style={{
                aspectRatio: "1",
                background: bgColor,
                border: `1px solid ${borderColor}`,
                borderRadius: 4,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 16,
                animation: mineRevealed || safeRevealed ? "reveal-pop 0.3s ease-out" : "none",
              }}
            >
              {content}
            </div>
          );
        })}
      </div>
      <style jsx>{`
        @keyframes reveal-pop {
          0% { transform: scale(0.5); opacity: 0; }
          50% { transform: scale(1.1); }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
}

/**
 * Plinko Physics Simulation - Realistic ball physics with trails
 */
export interface PlinkoPhysicsConfig {
  rows: number;
  gravity: number;
  friction: number;
  bounce: number;
  pegRadius: number;
  ballRadius: number;
  trailLength: number;
  trailFade: number;
}

export interface PlinkoBall {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  trail: { x: number; y: number; alpha: number }[];
  bin: number | null;
  settled: boolean;
  color: string;
}

export function usePlinkoPhysics(config: PlinkoPhysicsConfig) {
  const [balls, setBalls] = useState<PlinkoBall[]>([]);
  const animationRef = useRef<number | null>(null);
  const pegsRef = useRef<{ x: number; y: number }[]>([]);
  const binsRef = useRef<{ x: number; y: number; width: number }[]>([]);
  const widthRef = useRef(640);
  const heightRef = useRef(480);

  // Initialize pegs and bins
  useEffect(() => {
    const { rows, pegRadius } = config;
    const spacingX = widthRef.current / (rows + 1);
    const spacingY = heightRef.current / (rows + 2);
    const startY = spacingY * 1.5;

    const pegs: { x: number; y: number }[] = [];
    for (let row = 0; row < rows; row++) {
      const colsInRow = row + 2;
      const startX = (widthRef.current - (colsInRow - 1) * spacingX) / 2;
      for (let col = 0; col < colsInRow; col++) {
        pegs.push({ x: startX + col * spacingX, y: startY + row * spacingY });
      }
    }
    pegsRef.current = pegs;

    // Bins
    const bins: { x: number; y: number; width: number }[] = [];
    const binCount = rows + 1;
    const binWidth = widthRef.current / binCount;
    const binY = heightRef.current - 50;
    for (let i = 0; i < binCount; i++) {
      bins.push({ x: i * binWidth, y: binY, width: binWidth });
    }
    binsRef.current = bins;
  }, [config.rows]);

  const dropBall = useCallback((color = "#f5c24b") => {
    const ball: PlinkoBall = {
      id: uid(),
      x: widthRef.current / 2,
      y: 30,
      vx: (Math.random() - 0.5) * 20,
      vy: 0,
      trail: [],
      bin: null,
      settled: false,
      color,
    };
    setBalls((prev) => [...prev, ball]);
    return ball.id;
  }, []);

  const removeBall = useCallback((id: string) => {
    setBalls((prev) => prev.filter((b) => b.id !== id));
  }, []);

  // Physics simulation
  useEffect(() => {
    const { gravity, friction, bounce, pegRadius, ballRadius, trailLength, trailFade } = config;

    const simulate = () => {
      setBalls((prevBalls) => {
        const updated = prevBalls.map((ball) => {
          if (ball.settled) return ball;

          // Apply gravity
          ball.vy += gravity;
          ball.vx *= friction;
          ball.vy *= friction;

          // Update position
          ball.x += ball.vx;
          ball.y += ball.vy;

          // Add to trail
          ball.trail.unshift({ x: ball.x, y: ball.y, alpha: 1 });
          if (ball.trail.length > trailLength) ball.trail.pop();
          ball.trail = ball.trail.map((t) => ({ ...t, alpha: t.alpha * trailFade }));

          // Check peg collisions
          for (const peg of pegsRef.current) {
            const dx = ball.x - peg.x;
            const dy = ball.y - peg.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const minDist = pegRadius + ballRadius;

            if (dist < minDist && dist > 0) {
              // Collision - bounce off
              const nx = dx / dist;
              const ny = dy / dist;
              ball.x = peg.x + nx * minDist;
              ball.y = peg.y + ny * minDist;

              const dot = ball.vx * nx + ball.vy * ny;
              ball.vx -= 2 * dot * nx * bounce;
              ball.vy -= 2 * dot * ny * bounce;

              // Add some randomness
              ball.vx += (Math.random() - 0.5) * 5;
              ball.vy += (Math.random() - 0.5) * 5;
            }
          }

          // Check bin collision
          for (let i = 0; i < binsRef.current.length; i++) {
            const bin = binsRef.current[i];
            if (ball.y + ballRadius >= bin.y && ball.x >= bin.x && ball.x <= bin.x + bin.width) {
              ball.settled = true;
              ball.bin = i;
              ball.vx = 0;
              ball.vy = 0;
              ball.y = bin.y - ballRadius;
            }
          }

          // Wall collisions
          if (ball.x - ballRadius < 0) {
            ball.x = ballRadius;
            ball.vx = Math.abs(ball.vx) * bounce;
          }
          if (ball.x + ballRadius > widthRef.current) {
            ball.x = widthRef.current - ballRadius;
            ball.vx = -Math.abs(ball.vx) * bounce;
          }

          return ball;
        });

        return updated;
      });

      animationRef.current = requestAnimationFrame(simulate);
    };

    simulate();
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [config]);

  const setCanvasSize = useCallback((width: number, height: number) => {
    widthRef.current = width;
    heightRef.current = height;
  }, []);

  return { balls, dropBall, removeBall, setCanvasSize, pegs: pegsRef.current, bins: binsRef.current };
}

/**
 * Plinko Physics Canvas Renderer
 */
export interface PlinkoPhysicsCanvasProps {
  balls: PlinkoBall[];
  pegs: { x: number; y: number }[];
  bins: { x: number; y: number; width: number }[];
  multipliers: number[];
  width: number;
  height: number;
  config: PlinkoPhysicsConfig;
  className?: string;
  style?: React.CSSProperties;
}

export function PlinkoPhysicsCanvas({ balls, pegs, bins, multipliers, width, height, config, className = "", style = {} }: PlinkoPhysicsCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.scale(dpr, dpr);

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      // Draw pegs
      ctx.fillStyle = "rgba(34,211,238,0.3)";
      for (const peg of pegs) {
        ctx.beginPath();
        ctx.arc(peg.x, peg.y, config.pegRadius, 0, Math.PI * 2);
        ctx.fill();
        // Highlight
        ctx.fillStyle = "rgba(34,211,238,0.6)";
        ctx.beginPath();
        ctx.arc(peg.x - 1, peg.y - 1, config.pegRadius * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(34,211,238,0.3)";
      }

      // Draw bins
      ctx.font = "12px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < bins.length; i++) {
        const bin = bins[i];
        const mult = multipliers[i];
        const isHigh = mult >= 10;
        const isMedium = mult >= 3;

        ctx.fillStyle = isHigh ? "rgba(239,68,68,0.3)" : isMedium ? "rgba(245,194,75,0.3)" : "rgba(34,211,238,0.2)";
        ctx.fillRect(bin.x + 2, bin.y, bin.width - 4, 40);

        ctx.fillStyle = isHigh ? "#ef4444" : isMedium ? "#f5c24b" : "#22d3ee";
        ctx.fillText(`×${mult}`, bin.x + bin.width / 2, bin.y + 22);
      }

      // Draw balls with trails
      for (const ball of balls) {
        // Trail
        for (let i = 0; i < ball.trail.length; i++) {
          const t = ball.trail[i];
          const alpha = t.alpha * (1 - i / ball.trail.length);
          ctx.globalAlpha = alpha * 0.5;
          ctx.fillStyle = ball.color;
          ctx.beginPath();
          ctx.arc(t.x, t.y, config.ballRadius * (1 - i / ball.trail.length), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Ball
        const gradient = ctx.createRadialGradient(ball.x - 3, ball.y - 3, 0, ball.x, ball.y, config.ballRadius);
        gradient.addColorStop(0, "#fff");
        gradient.addColorStop(0.5, ball.color);
        gradient.addColorStop(1, ball.color + "aa");
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, config.ballRadius, 0, Math.PI * 2);
        ctx.fill();

        // Highlight
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        ctx.beginPath();
        ctx.arc(ball.x - 2, ball.y - 2, config.ballRadius * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }

      animationRef.current = requestAnimationFrame(render);
    };

    render();
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [balls, pegs, bins, multipliers, width, height, config]);

  return <canvas ref={canvasRef} width={width} height={height} className={className} style={style} />;
}

/**
 * Dice Auto Strategies - Martingale, Paroli, Custom
 */
export type DiceStrategyType = "martingale" | "paroli" | "dalembert" | "fibonacci" | "flat" | "custom";

export interface DiceStrategyConfig {
  type: DiceStrategyType;
  baseBet: number;
  chance: number; // win chance %
  maxBets: number;
  stopOnWin: number; // stop after profit
  stopOnLoss: number; // stop after loss
  customMultiplier?: number[]; // for custom strategy
}

export interface DiceStrategyState {
  running: boolean;
  currentBet: number;
  betNumber: number;
  totalProfit: number;
  wins: number;
  losses: number;
  currentStreak: { type: "win" | "loss"; count: number };
  history: { bet: number; won: boolean; profit: number; multiplier: number }[];
  nextBet: number;
}

export function useDiceStrategy(config: DiceStrategyConfig) {
  const [state, setState] = useState<DiceStrategyState>({
    running: false,
    currentBet: config.baseBet,
    betNumber: 0,
    totalProfit: 0,
    wins: 0,
    losses: 0,
    currentStreak: { type: "win", count: 0 },
    history: [],
    nextBet: config.baseBet,
  });
  const strategyRef = useRef(config);
  const stopRef = useRef(false);

  strategyRef.current = config;

  const calculateNextBet = useCallback((currentBet: number, won: boolean, betNumber: number): number => {
    const { type, baseBet, customMultiplier } = strategyRef.current;

    switch (type) {
      case "martingale":
        return won ? baseBet : currentBet * 2;
      case "paroli":
        return won ? currentBet * 2 : baseBet;
      case "dalembert":
        return won ? Math.max(baseBet, currentBet - baseBet) : currentBet + baseBet;
      case "fibonacci": {
        const fib = [1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144];
        const idx = fib.findIndex((f) => f * baseBet >= currentBet);
        return won ? (idx > 1 ? fib[idx - 2] * baseBet : baseBet) : (idx + 1 < fib.length ? fib[idx + 1] * baseBet : fib[fib.length - 1] * baseBet);
      }
      case "flat":
        return baseBet;
      case "custom":
        if (customMultiplier && customMultiplier.length > 0) {
          const idx = Math.min(betNumber, customMultiplier.length - 1);
          return baseBet * customMultiplier[idx];
        }
        return baseBet;
      default:
        return baseBet;
    }
  }, []);

  const start = useCallback(() => {
    stopRef.current = false;
    setState({
      running: true,
      currentBet: config.baseBet,
      betNumber: 0,
      totalProfit: 0,
      wins: 0,
      losses: 0,
      currentStreak: { type: "win", count: 0 },
      history: [],
      nextBet: config.baseBet,
    });
  }, [config.baseBet]);

  const stop = useCallback(() => {
    stopRef.current = true;
    setState((prev) => ({ ...prev, running: false }));
  }, []);

  const placeBet = useCallback(async (rollFn: (chance: number) => Promise<{ won: boolean; multiplier: number }>) => {
    if (!state.running || stopRef.current) return null;

    const bet = state.currentBet;
    const result = await rollFn(config.chance);
    const profit = result.won ? bet * result.multiplier - bet : -bet;

    const newHistory = [...state.history, { bet, won: result.won, profit, multiplier: result.multiplier }];
    const newProfit = state.totalProfit + profit;
    const newBetNumber = state.betNumber + 1;
    const nextBet = calculateNextBet(bet, result.won, newBetNumber);

    const newStreak = result.won
      ? state.currentStreak.type === "win"
        ? { type: "win" as const, count: state.currentStreak.count + 1 }
        : { type: "win" as const, count: 1 }
      : state.currentStreak.type === "loss"
        ? { type: "loss" as const, count: state.currentStreak.count + 1 }
        : { type: "loss" as const, count: 1 };

    // Check stop conditions
    if (newProfit >= config.stopOnWin || -newProfit >= config.stopOnLoss || newBetNumber >= config.maxBets) {
      stopRef.current = true;
    }

    setState((prev) => ({
      ...prev,
      currentBet: bet,
      betNumber: newBetNumber,
      totalProfit: newProfit,
      wins: prev.wins + (result.won ? 1 : 0),
      losses: prev.losses + (result.won ? 0 : 1),
      currentStreak: newStreak,
      history: newHistory,
      nextBet: stopRef.current ? 0 : nextBet,
      running: !stopRef.current,
    }));

    return { bet, ...result, profit, nextBet };
  }, [state, config, calculateNextBet]);

  const reset = useCallback(() => {
    stopRef.current = true;
    setState({
      running: false,
      currentBet: config.baseBet,
      betNumber: 0,
      totalProfit: 0,
      wins: 0,
      losses: 0,
      currentStreak: { type: "win", count: 0 },
      history: [],
      nextBet: config.baseBet,
    });
  }, [config.baseBet]);

  return { state, start, stop, placeBet, reset };
}

/**
 * Dice Strategy UI Component
 */
export interface DiceStrategyPanelProps {
  config: DiceStrategyConfig;
  onConfigChange: (config: DiceStrategyConfig) => void;
  className?: string;
  style?: React.CSSProperties;
}

export function DiceStrategyPanel({ config, onConfigChange, className = "", style = {} }: DiceStrategyPanelProps) {
  const { state, start, stop, placeBet, reset } = useDiceStrategy(config);

  const strategyLabels: Record<DiceStrategyType, string> = {
    martingale: "Martingale (Double on Loss)",
    paroli: "Paroli (Double on Win)",
    dalembert: "D'Alembert (+1/-1)",
    fibonacci: "Fibonacci Sequence",
    flat: "Flat Betting",
    custom: "Custom Multipliers",
  };

  return (
    <div className={`dice-strategy-panel ${className}`} style={{ padding: 16, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 12, ...style }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600 }}>Auto Strategy</h3>
        <select
          value={config.type}
          onChange={(e) => onConfigChange({ ...config, type: e.target.value as DiceStrategyType })}
          style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "4px 8px", color: "white", fontSize: 12 }}
        >
          {Object.entries(strategyLabels).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, marginBottom: 16 }}>
        <div>
          <label style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", display: "block", marginBottom: 4 }}>Base Bet</label>
          <input
            type="number"
            value={config.baseBet}
            onChange={(e) => onConfigChange({ ...config, baseBet: Number(e.target.value) })}
            style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "8px 12px", color: "white", fontSize: 13 }}
          />
        </div>
        <div>
          <label style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", display: "block", marginBottom: 4 }}>Win Chance %</label>
          <input
            type="number"
            min="1"
            max="95"
            value={config.chance}
            onChange={(e) => onConfigChange({ ...config, chance: Number(e.target.value) })}
            style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "8px 12px", color: "white", fontSize: 13 }}
          />
        </div>
        <div>
          <label style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", display: "block", marginBottom: 4 }}>Max Bets</label>
          <input
            type="number"
            value={config.maxBets}
            onChange={(e) => onConfigChange({ ...config, maxBets: Number(e.target.value) })}
            style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "8px 12px", color: "white", fontSize: 13 }}
          />
        </div>
        <div>
          <label style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", display: "block", marginBottom: 4 }}>Stop Profit</label>
          <input
            type="number"
            value={config.stopOnWin}
            onChange={(e) => onConfigChange({ ...config, stopOnWin: Number(e.target.value) })}
            style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "8px 12px", color: "white", fontSize: 13 }}
          />
        </div>
        <div>
          <label style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", display: "block", marginBottom: 4 }}>Stop Loss</label>
          <input
            type="number"
            value={config.stopOnLoss}
            onChange={(e) => onConfigChange({ ...config, stopOnLoss: Number(e.target.value) })}
            style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "8px 12px", color: "white", fontSize: 13 }}
          />
        </div>
      </div>

      {config.type === "custom" && (
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", display: "block", marginBottom: 4 }}>Custom Multipliers (comma separated)</label>
          <input
            type="text"
            value={config.customMultiplier?.join(",") || ""}
            onChange={(e) => onConfigChange({ ...config, customMultiplier: e.target.value.split(",").map(Number).filter(Boolean) })}
            placeholder="2, 2, 2, 1, 1, 1..."
            style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "8px 12px", color: "white", fontSize: 13 }}
          />
        </div>
      )}

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginBottom: 16, padding: 12, background: "rgba(255,255,255,0.02)", borderRadius: 8 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: state.totalProfit >= 0 ? "#34d399" : "#ef4444" }}>
            {state.totalProfit >= 0 ? "+" : ""}{state.totalProfit}
          </div>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Total Profit</div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#22d3ee" }}>{state.betNumber}/{config.maxBets}</div>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Bets</div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#f5c24b" }}>{state.wins}W / {state.losses}L</div>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Record</div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#a78bfa" }}>{state.currentStreak.count} {state.currentStreak.type}</div>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Streak</div>
        </div>
      </div>

      {/* Controls */}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={state.running ? stop : start}
          disabled={state.running && state.betNumber >= config.maxBets}
          style={{
            flex: 1,
            padding: "12px 16px",
            background: state.running ? "linear-gradient(135deg, #ef4444, #f97316)" : "linear-gradient(135deg, #34d399, #22d3ee)",
            border: "none",
            borderRadius: 8,
            color: "#0d1117",
            fontWeight: 700,
            fontSize: 13,
            cursor: state.running ? "pointer" : "pointer",
          }}
        >
          {state.running ? "STOP" : "START"}
        </button>
        <button
          onClick={reset}
          style={{
            padding: "12px 16px",
            background: "rgba(255,255,255,0.05)",
            border: "1px solid rgba(255,255,255,0.1)",
            borderRadius: 8,
            color: "rgba(255,255,255,0.7)",
            fontWeight: 600,
            fontSize: 13,
            cursor: "pointer",
          }}
        >
          RESET
        </button>
      </div>

      {/* Next bet preview */}
      {state.running && (
        <div style={{ marginTop: 12, padding: 12, background: "rgba(167,139,250,0.1)", border: "1px solid rgba(167,139,250,0.2)", borderRadius: 8, display: "flex", justifyContent: "space-between" }}>
          <span style={{ color: "rgba(255,255,255,0.6)" }}>Next Bet:</span>
          <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#a78bfa" }}>{state.nextBet}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Wheel Segment History - Hot/Cold tracking
 */
export interface WheelSegmentStats {
  segment: number;
  color: "red" | "black" | "green";
  hits: number;
  percentage: number;
  expectedPercentage: number;
  hot: boolean;
  cold: boolean;
  lastHit: number | null;
  streak: number;
}

export function useWheelHistory(spins: { segment: number; color: "red" | "black" | "green"; timestamp: number }[], totalSegments = 15) {
  const [stats, setStats] = useState<WheelSegmentStats[]>([]);

  useEffect(() => {
    const segmentStats: WheelSegmentStats[] = [];

    for (let i = 1; i <= totalSegments; i++) {
      const segmentSpins = spins.filter((s) => s.segment === i);
      const hits = segmentSpins.length;
      const percentage = spins.length > 0 ? (hits / spins.length) * 100 : 0;
      const expectedPercentage = (1 / totalSegments) * 100;
      const lastHit = segmentSpins.length > 0 ? segmentSpins[segmentSpins.length - 1].timestamp : null;

      // Calculate current streak
      let streak = 0;
      for (let j = spins.length - 1; j >= 0; j--) {
        if (spins[j].segment === i) streak++;
        else break;
      }

      const color = i === 15 ? "green" : i % 2 === 1 ? "red" : "black";
      const deviation = percentage - expectedPercentage;

      segmentStats.push({
        segment: i,
        color,
        hits,
        percentage,
        expectedPercentage,
        hot: deviation > expectedPercentage * 0.5,
        cold: deviation < -expectedPercentage * 0.5,
        lastHit,
        streak,
      });
    }

    setStats(segmentStats);
  }, [spins, totalSegments]);

  return stats;
}

/**
 * Wheel History UI Component
 */
export interface WheelHistoryProps {
  stats: WheelSegmentStats[];
  className?: string;
  style?: React.CSSProperties;
}

export function WheelHistory({ stats, className = "", style = {} }: WheelHistoryProps) {
  const colorMap = { red: "#c2333f", black: "#232838", green: "#1d9e62" };
  const colorTextMap = { red: "#ffd9dc", black: "#9aa3b8", green: "#d2ffe6" };

  return (
    <div className={`wheel-history ${className}`} style={{ ...style }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 4 }}>
        {stats.map((stat) => (
          <div
            key={stat.segment}
            style={{
              padding: 8,
              background: stat.hot ? "rgba(245,194,75,0.15)" : stat.cold ? "rgba(239,68,68,0.1)" : "rgba(255,255,255,0.02)",
              border: `1px solid ${stat.hot ? "rgba(245,194,75,0.3)" : stat.cold ? "rgba(239,68,68,0.2)" : "rgba(255,255,255,0.05)"}`,
              borderRadius: 8,
              textAlign: "center",
            }}
          >
            <div style={{ width: 24, height: 24, borderRadius: "50%", margin: "0 auto 4px", background: colorMap[stat.color], display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, color: colorTextMap[stat.color], fontWeight: 700 }}>
              {stat.segment === 15 ? "★" : stat.segment}
            </div>
            <div style={{ fontSize: 10, fontWeight: 600, color: stat.hot ? "#f5c24b" : stat.cold ? "#ef4444" : "white" }}>
              {stat.percentage.toFixed(1)}%
            </div>
            <div style={{ fontSize: 9, color: "rgba(255,255,255,0.4)" }}>
              {stat.hits} / {stat.expectedPercentage.toFixed(1)}%
            </div>
            {stat.streak > 2 && (
              <div style={{ fontSize: 9, color: stat.color === "green" ? "#1d9e62" : stat.color === "red" ? "#c2333f" : "#232838", fontWeight: 600, marginTop: 2 }}>
                🔥 {stat.streak}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Limbo Target Multiplier - Set target and auto-play
 */
export interface LimboAutoConfig {
  targetMultiplier: number;
  baseBet: number;
  maxBets: number;
  stopOnWin: number;
  stopOnLoss: number;
  increaseOnLoss: number; // percentage
  increaseOnWin: number; // percentage
}

export function useLimboAuto(config: LimboAutoConfig) {
  const [state, setState] = useState({
    running: false,
    betNumber: 0,
    currentBet: config.baseBet,
    totalProfit: 0,
    wins: 0,
    losses: 0,
    nextTarget: config.targetMultiplier,
  });
  const stopRef = useRef(false);

  const start = useCallback(() => {
    stopRef.current = false;
    setState({
      running: true,
      betNumber: 0,
      currentBet: config.baseBet,
      totalProfit: 0,
      wins: 0,
      losses: 0,
      nextTarget: config.targetMultiplier,
    });
  }, [config.baseBet, config.targetMultiplier]);

  const stop = useCallback(() => {
    stopRef.current = true;
    setState((prev) => ({ ...prev, running: false }));
  }, []);

  const placeBet = useCallback(async (rollFn: (target: number) => Promise<{ won: boolean; multiplier: number }>) => {
    if (!state.running || stopRef.current) return null;

    const bet = state.currentBet;
    const result = await rollFn(state.nextTarget);
    const profit = result.won ? bet * result.multiplier - bet : -bet;

    const newBetNumber = state.betNumber + 1;
    const newProfit = state.totalProfit + profit;

    let nextBet = bet;
    if (result.won) {
      nextBet = Math.floor(bet * (1 + config.increaseOnWin / 100));
    } else {
      nextBet = Math.floor(bet * (1 + config.increaseOnLoss / 100));
    }

    // Check stop conditions
    if (newProfit >= config.stopOnWin || -newProfit >= config.stopOnLoss || newBetNumber >= config.maxBets) {
      stopRef.current = true;
    }

    setState((prev) => ({
      ...prev,
      betNumber: newBetNumber,
      currentBet: bet,
      totalProfit: newProfit,
      wins: prev.wins + (result.won ? 1 : 0),
      losses: prev.losses + (result.won ? 0 : 1),
      nextBet: stopRef.current ? 0 : nextBet,
      running: !stopRef.current,
    }));

    return { bet, ...result, profit, nextBet };
  }, [state, config]);

  const reset = useCallback(() => {
    stopRef.current = true;
    setState({
      running: false,
      betNumber: 0,
      currentBet: config.baseBet,
      totalProfit: 0,
      wins: 0,
      losses: 0,
      nextTarget: config.targetMultiplier,
    });
  }, [config.baseBet, config.targetMultiplier]);

  return { state, start, stop, placeBet, reset };
}
