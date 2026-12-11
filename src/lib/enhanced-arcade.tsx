"use client";

/**
 * Enhanced Arcade & Original Games
 *
 * Chicken lane visualization, Tower floor progression, Dragon Tower animation,
 * Fishing multiplayer, Penalty goalkeeper AI
 */

import { useEffect, useRef, useState, useCallback } from "react";
import * as React from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/providers";
import { realtimeClient } from "@/lib/realtime";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { animations, haptics } from "@/lib/game-framework";
import { fmt, uid } from "@/lib/utils";
import { sfx } from "@/lib/sound";

/**
 * CHICKEN - Lane crossing visualization
 */
export interface ChickenLane {
  id: number;
  safe: boolean;
  revealed: boolean;
  chickenX: number; // 0-1 position across lane
}

export interface ChickenGameState {
  lanes: ChickenLane[];
  currentLane: number;
  betAmount: number;
  multiplier: number;
  potentialWin: number;
  phase: "betting" | "playing" | "cashed" | "busted";
  balance: number;
  lastWin: number;
  autoCashout: number | null;
}

const CHICKEN_MULTIPLIERS = [1.2, 1.5, 2.0, 2.8, 4.0, 6.0, 9.0, 14.0, 22.0, 35.0, 55.0, 85.0, 130.0, 200.0, 300.0, 500.0];

export function useChickenGame(initialBalance = 10000) {
  const [state, setState] = useState<ChickenGameState>({
    lanes: Array.from({ length: 16 }, (_, i) => ({ id: i, safe: Math.random() > 0.3, revealed: false, chickenX: 0 })),
    currentLane: -1,
    betAmount: 100,
    multiplier: 1,
    potentialWin: 0,
    phase: "betting",
    balance: initialBalance,
    lastWin: 0,
    autoCashout: null,
  });
  const [chickenPosition, setChickenPosition] = useState(0);
  const animationRef = useRef<number | null>(null);
  const { trigger: triggerParticles } = useFullscreenParticles();

  const startGame = useCallback(() => {
    setState((prev) => {
      if (prev.balance < prev.betAmount) return prev;
      // Generate new lane pattern
      const lanes = Array.from({ length: 16 }, (_, i) => ({
        id: i,
        safe: Math.random() > 0.3,
        revealed: false,
        chickenX: 0,
      }));
      return {
        ...prev,
        lanes,
        currentLane: 0,
        multiplier: 1,
        potentialWin: Math.floor(prev.betAmount * CHICKEN_MULTIPLIERS[0]),
        phase: "playing",
        balance: prev.balance - prev.betAmount,
        lastWin: 0,
      };
    });
    setChickenPosition(0);
  }, []);

  const crossLane = useCallback((laneIndex: number) => {
    setState((prev) => {
      if (prev.phase !== "playing" || laneIndex !== prev.currentLane) return prev;

      const lane = prev.lanes[laneIndex];
      if (!lane) return prev;

      const safe = lane.safe;
      const newLanes = [...prev.lanes];
      newLanes[laneIndex] = { ...lane, revealed: true };

      if (!safe) {
        // Busted!
        return {
          ...prev,
          lanes: newLanes,
          phase: "busted",
          lastWin: 0,
        };
      }

      // Safe crossing
      const nextLane = laneIndex + 1;
      const nextMultiplier = nextLane < CHICKEN_MULTIPLIERS.length ? CHICKEN_MULTIPLIERS[nextLane] : CHICKEN_MULTIPLIERS[CHICKEN_MULTIPLIERS.length - 1];

      // Check auto cashout
      if (prev.autoCashout && nextMultiplier >= prev.autoCashout) {
        const win = Math.floor(prev.betAmount * nextMultiplier);
        return {
          ...prev,
          lanes: newLanes,
          currentLane: nextLane,
          multiplier: nextMultiplier,
          potentialWin: win,
          phase: "cashed",
          balance: prev.balance + win,
          lastWin: win,
        };
      }

      return {
        ...prev,
        lanes: newLanes,
        currentLane: nextLane,
        multiplier: nextMultiplier,
        potentialWin: Math.floor(prev.betAmount * nextMultiplier),
      };
    });
  }, []);

  const cashout = useCallback(() => {
    setState((prev) => {
      if (prev.phase !== "playing") return prev;
      const win = Math.floor(prev.betAmount * prev.multiplier);
      return {
        ...prev,
        phase: "cashed",
        balance: prev.balance + win,
        lastWin: win,
      };
    });
  }, []);

  const animateChicken = useCallback((laneIndex: number) => {
    setChickenPosition(0);
    const startTime = performance.now();
    const duration = 800;

    const animate = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setChickenPosition(eased);

      if (progress < 1) {
        animationRef.current = requestAnimationFrame(animate);
      } else {
        setChickenPosition(1);
        // Trigger lane crossing after animation
        setTimeout(() => crossLane(laneIndex), 100);
      }
    };

    animationRef.current = requestAnimationFrame(animate);
  }, [crossLane]);

  const nextLane = useCallback(() => {
    if (state.phase === "playing" && state.currentLane < 15) {
      animateChicken(state.currentLane);
    }
  }, [state.phase, state.currentLane, animateChicken]);

  return { state, startGame, nextLane, cashout, chickenPosition };
}

/**
 * Chicken Lane Visualization Component
 */
export interface ChickenLanesProps {
  lanes: ChickenLane[];
  currentLane: number;
  chickenPosition: number;
  className?: string;
  style?: React.CSSProperties;
}

export function ChickenLanes({ lanes, currentLane, chickenPosition, className = "", style = {} }: ChickenLanesProps) {
  return (
    <div className={`chicken-lanes ${className}`} style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "center", ...style }}>
      {lanes.map((lane, index) => (
        <div
          key={lane.id}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            width: "100%",
            maxWidth: 400,
            padding: 8,
            background: index === currentLane ? "rgba(34,211,238,0.1)" : "rgba(255,255,255,0.02)",
            border: `1px solid ${index === currentLane ? "rgba(34,211,238,0.3)" : "rgba(255,255,255,0.05)"}`,
            borderRadius: 8,
            transition: "all 0.2s",
          }}
        >
          <span style={{ width: 30, textAlign: "center", fontSize: 11, color: "rgba(255,255,255,0.5)", fontWeight: 600 }}>
            {lane.id + 1}
          </span>
          <div style={{ flex: 1, height: 40, position: "relative", background: "rgba(0,0,0,0.3)", borderRadius: 6, overflow: "hidden" }}>
            {/* Road markings */}
            <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, background: "repeating-linear-gradient(90deg, transparent, transparent 20px, rgba(255,255,255,0.1) 20px, rgba(255,255,255,0.1) 40px)" }} />

            {/* Chicken */}
            {index === currentLane && (
              <div
                style={{
                  position: "absolute",
                  top: "50%",
                  left: `${chickenPosition * 100}%`,
                  transform: "translate(-50%, -50%)",
                  width: 32,
                  height: 32,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 20,
                  animation: "chicken-walk 0.5s ease-in-out infinite",
                  zIndex: 10,
                }}
              >
                🐔
              </div>
            )}

            {/* Result indicator */}
            {lane.revealed && (
              <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", fontSize: 24 }}>
                {lane.safe ? "✅" : "💀"}
              </div>
            )}

            <style jsx>{`
              @keyframes chicken-walk {
                0%, 100% { transform: translate(-50%, -50%) rotate(-5deg); }
                50% { transform: translate(-50%, -50%) rotate(5deg); }
              }
            `}</style>
          </div>
          <span style={{ width: 50, textAlign: "right", fontFamily: "var(--font-mono, monospace)", fontSize: 11, color: index <= currentLane && lane.safe ? "#34d399" : "rgba(255,255,255,0.4)" }}>
            {index <= currentLane && lane.safe ? `×${CHICKEN_MULTIPLIERS[index]}` : "—"}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * TOWER - Floor progression visualization
 */
export interface TowerFloor {
  floor: number;
  multiplier: number;
  revealed: boolean;
  safe: boolean;
  gems: number; // 0-3 gems on this floor
}

export interface TowerGameState {
  floors: TowerFloor[];
  currentFloor: number;
  betAmount: number;
  multiplier: number;
  potentialWin: number;
  phase: "betting" | "climbing" | "cashed" | "busted";
  balance: number;
  lastWin: number;
  autoCashout: number | null;
}

const TOWER_MULTIPLIERS = [1.1, 1.2, 1.35, 1.5, 1.7, 2.0, 2.4, 2.9, 3.5, 4.3, 5.3, 6.5, 8.0, 10.0, 12.5, 15.5, 19.0, 23.5, 29.0, 36.0];

export function useTowerGame(initialBalance = 10000) {
  const [state, setState] = useState<TowerGameState>({
    floors: Array.from({ length: 20 }, (_, i) => ({
      floor: i + 1,
      multiplier: TOWER_MULTIPLIERS[i],
      revealed: false,
      safe: Math.random() > 0.15,
      gems: Math.floor(Math.random() * 3),
    })),
    currentFloor: 0,
    betAmount: 100,
    multiplier: 1,
    potentialWin: 0,
    phase: "betting",
    balance: initialBalance,
    lastWin: 0,
    autoCashout: null,
  });
  const [climbProgress, setClimbProgress] = useState(0);
  const animationRef = useRef<number | null>(null);
  const { trigger: triggerParticles } = useFullscreenParticles();

  const startGame = useCallback(() => {
    setState((prev) => {
      if (prev.balance < prev.betAmount) return prev;
      const floors = Array.from({ length: 20 }, (_, i) => ({
        floor: i + 1,
        multiplier: TOWER_MULTIPLIERS[i],
        revealed: false,
        safe: Math.random() > 0.15,
        gems: Math.floor(Math.random() * 3),
      }));
      return {
        ...prev,
        floors,
        currentFloor: 0,
        multiplier: 1,
        potentialWin: 0,
        phase: "climbing",
        balance: prev.balance - prev.betAmount,
        lastWin: 0,
      };
    });
    setClimbProgress(0);
  }, []);

  const climbFloor = useCallback(() => {
    setState((prev) => {
      if (prev.phase !== "climbing" || prev.currentFloor >= 20) return prev;

      const floor = prev.floors[prev.currentFloor];
      if (!floor) return prev;

      const safe = floor.safe;
      const newFloors = [...prev.floors];
      newFloors[prev.currentFloor] = { ...floor, revealed: true };

      if (!safe) {
        return {
          ...prev,
          floors: newFloors,
          phase: "busted",
          lastWin: 0,
        };
      }

      const nextFloor = prev.currentFloor + 1;
      const nextMultiplier = nextFloor < TOWER_MULTIPLIERS.length ? TOWER_MULTIPLIERS[nextFloor] : TOWER_MULTIPLIERS[TOWER_MULTIPLIERS.length - 1];

      if (prev.autoCashout && nextMultiplier >= prev.autoCashout) {
        const win = Math.floor(prev.betAmount * nextMultiplier);
        return {
          ...prev,
          floors: newFloors,
          currentFloor: nextFloor,
          multiplier: nextMultiplier,
          potentialWin: win,
          phase: "cashed",
          balance: prev.balance + win,
          lastWin: win,
        };
      }

      return {
        ...prev,
        floors: newFloors,
        currentFloor: nextFloor,
        multiplier: nextMultiplier,
        potentialWin: Math.floor(prev.betAmount * nextMultiplier),
      };
    });
  }, []);

  const cashout = useCallback(() => {
    setState((prev) => {
      if (prev.phase !== "climbing") return prev;
      const win = Math.floor(prev.betAmount * prev.multiplier);
      return {
        ...prev,
        phase: "cashed",
        balance: prev.balance + win,
        lastWin: win,
      };
    });
  }, []);

  const animateClimb = useCallback((floorIndex: number) => {
    setClimbProgress(0);
    const startTime = performance.now();
    const duration = 1000;

    const animate = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setClimbProgress(eased);

      if (progress < 1) {
        animationRef.current = requestAnimationFrame(animate);
      } else {
        setClimbProgress(1);
        setTimeout(() => climbFloor(), 200);
      }
    };

    animationRef.current = requestAnimationFrame(animate);
  }, [climbFloor]);

  const nextFloor = useCallback(() => {
    if (state.phase === "climbing" && state.currentFloor < 20) {
      animateClimb(state.currentFloor);
    }
  }, [state.phase, state.currentFloor, animateClimb]);

  return { state, startGame, nextFloor, cashout, climbProgress };
}

/**
 * Tower Visualization Component
 */
export interface TowerVisualizationProps {
  floors: TowerFloor[];
  currentFloor: number;
  climbProgress: number;
  className?: string;
  style?: React.CSSProperties;
}

export function TowerVisualization({ floors, currentFloor, climbProgress, className = "", style = {} }: TowerVisualizationProps) {
  return (
    <div className={`tower-visualization ${className}`} style={{ display: "flex", flexDirection: "column-reverse", gap: 4, alignItems: "center", ...style }}>
      {floors.slice().reverse().map((floor, reverseIndex) => {
        const index = floors.length - 1 - reverseIndex;
        const isCurrent = index === currentFloor;
        const isCompleted = index < currentFloor;

        return (
          <div
            key={floor.floor}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              width: "100%",
              maxWidth: 300,
              padding: 8,
              background: isCurrent ? "rgba(34,211,238,0.15)" : isCompleted ? "rgba(52,211,153,0.1)" : "rgba(255,255,255,0.02)",
              border: `1px solid ${isCurrent ? "rgba(34,211,238,0.5)" : isCompleted ? "rgba(52,211,153,0.3)" : "rgba(255,255,255,0.05)"}`,
              borderRadius: 8,
              transform: isCurrent ? `translateY(${(-climbProgress + 1) * 56}px)` : "none",
              transition: isCurrent ? "transform 1s cubic-bezier(0.25, 0.46, 0.45, 0.94)" : "all 0.2s",
            }}
          >
            <span style={{ width: 35, textAlign: "center", fontSize: 11, color: "rgba(255,255,255,0.5)", fontWeight: 600 }}>
              {floor.floor}F
            </span>
            <div style={{ flex: 1, height: 44, position: "relative", background: "rgba(0,0,0,0.3)", borderRadius: 6, overflow: "hidden" }}>
              {/* Tower structure */}
              <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, background: "linear-gradient(90deg, rgba(255,255,255,0.05) 0%, transparent 50%, rgba(255,255,255,0.05) 100%)" }} />

              {/* Gems */}
              {Array.from({ length: floor.gems }).map((_, i) => (
                <div
                  key={i}
                  style={{
                    position: "absolute",
                    top: 8 + i * 12,
                    left: "50%",
                    width: 16,
                    height: 16,
                    background: "linear-gradient(135deg, #a78bfa, #f472b6)",
                    borderRadius: "50% 50% 50% 0",
                    transform: "translateX(-50%) rotate(-45deg)",
                    animation: "gem-float 2s ease-in-out infinite",
                    animationDelay: `${i * 0.3}s`,
                  }}
                />
              ))}

              {/* Result */}
              {floor.revealed && (
                <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", fontSize: 20 }}>
                  {floor.safe ? "💎" : "💥"}
                </div>
              )}

              <style jsx>{`
                @keyframes gem-float {
                  0%, 100% { transform: translateX(-50%) rotate(-45deg) translateY(0); }
                  50% { transform: translateX(-50%) rotate(-45deg) translateY(-4px); }
                }
              `}</style>
            </div>
            <span style={{ width: 60, textAlign: "right", fontFamily: "var(--font-mono, monospace)", fontSize: 11, color: isCompleted ? "#34d399" : "rgba(255,255,255,0.4)" }}>
              {isCompleted ? `×${floor.multiplier}` : "—"}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * DRAGON TOWER - Dragon breathing fire animation
 */
export interface DragonTowerState {
  dragonPhase: "idle" | "breathing" | "attacking" | "defeated";
  dragonHealth: number;
  maxHealth: number;
  playerFloor: number;
  betAmount: number;
  multiplier: number;
  potentialWin: number;
  phase: "betting" | "climbing" | "cashed" | "busted";
  balance: number;
  lastWin: number;
}

export function useDragonTowerGame(initialBalance = 10000) {
  const [state, setState] = useState<DragonTowerState>({
    dragonPhase: "idle",
    dragonHealth: 100,
    maxHealth: 100,
    playerFloor: 0,
    betAmount: 100,
    multiplier: 1,
    potentialWin: 0,
    phase: "betting",
    balance: initialBalance,
    lastWin: 0,
  });
  const [fireParticles, setFireParticles] = useState<{ x: number; y: number; life: number }[]>([]);
  const { trigger: triggerParticles } = useFullscreenParticles();

  const startGame = useCallback(() => {
    setState((prev) => {
      if (prev.balance < prev.betAmount) return prev;
      return {
        ...prev,
        dragonPhase: "idle",
        dragonHealth: 100,
        playerFloor: 0,
        multiplier: 1,
        potentialWin: 0,
        phase: "climbing",
        balance: prev.balance - prev.betAmount,
        lastWin: 0,
      };
    });
  }, []);

  const attackDragon = useCallback(() => {
    setState((prev) => {
      if (prev.phase !== "climbing") return prev;

      // Player attacks
      const damage = 10 + Math.random() * 20;
      const newHealth = Math.max(0, prev.dragonHealth - damage);

      // Dragon breathes fire
      setFireParticles((prev) => [
        ...prev,
        { x: 0.7, y: 0.4, life: 1 },
        { x: 0.75, y: 0.35, life: 1 },
        { x: 0.8, y: 0.45, life: 1 },
      ]);

      if (newHealth <= 0) {
        // Dragon defeated - advance floor
        const nextFloor = prev.playerFloor + 1;
        const nextMultiplier = Math.pow(1.5, nextFloor);

        return {
          ...prev,
          dragonPhase: "defeated",
          dragonHealth: 0,
          playerFloor: nextFloor,
          multiplier: nextMultiplier,
          potentialWin: Math.floor(prev.betAmount * nextMultiplier),
        };
      }

      return {
        ...prev,
        dragonPhase: "breathing",
        dragonHealth: newHealth,
      };
    });

    // Dragon counter-attacks after delay
    setTimeout(() => {
      setState((prev) => {
        if (prev.phase !== "climbing" || prev.dragonHealth <= 0) return prev;

        // 20% chance dragon kills player
        if (Math.random() < 0.2) {
          return { ...prev, phase: "busted", lastWin: 0, dragonPhase: "attacking" };
        }

        return { ...prev, dragonPhase: "idle" };
      });
    }, 1500);
  }, []);

  const cashout = useCallback(() => {
    setState((prev) => {
      if (prev.phase !== "climbing") return prev;
      const win = Math.floor(prev.betAmount * prev.multiplier);
      return {
        ...prev,
        phase: "cashed",
        balance: prev.balance + win,
        lastWin: win,
      };
    });
  }, []);

  // Animate fire particles
  useEffect(() => {
    const animate = () => {
      setFireParticles((prev) =>
        prev
          .map((p) => ({ ...p, life: p.life - 0.02, y: p.y - 0.01 }))
          .filter((p) => p.life > 0)
      );
      requestAnimationFrame(animate);
    };
    animate();
  }, []);

  return { state, startGame, attackDragon, cashout, fireParticles };
}

/**
 * Dragon Tower Visualization Component
 */
export interface DragonTowerVisualizationProps {
  state: DragonTowerState;
  fireParticles: { x: number; y: number; life: number }[];
  className?: string;
  style?: React.CSSProperties;
}

export function DragonTowerVisualization({ state, fireParticles, className = "", style = {} }: DragonTowerVisualizationProps) {
  return (
    <div className={`dragon-tower ${className}`} style={{ position: "relative", width: "100%", maxWidth: 400, aspectRatio: "1/1.5", ...style }}>
      {/* Background tower */}
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, #1a0a0a, #2d1500)", borderRadius: 16, overflow: "hidden" }}>
        {/* Tower structure */}
        <div style={{ position: "absolute", bottom: 0, left: "50%", transform: "translateX(-50%)", width: "80%", height: "100%", background: "linear-gradient(to top, #3d1a1a, #1a0a0a)", clipPath: "polygon(20% 100%, 0 0, 100% 0, 80% 100%)" }} />

        {/* Floors */}
        {Array.from({ length: 10 }).map((_, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              bottom: `${i * 10}%`,
              left: "10%",
              right: "10%",
              height: "8%",
              background: "rgba(255,255,255,0.03)",
              borderTop: "1px solid rgba(255,255,255,0.05)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 10,
              color: "rgba(255,255,255,0.3)",
            }}
          >
            Floor {10 - i}
          </div>
        ))}

        {/* Player position */}
        <div
          style={{
            position: "absolute",
            bottom: `${state.playerFloor * 10}%`,
            left: "50%",
            transform: "translateX(-50%)",
            width: 40,
            height: 40,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 24,
            zIndex: 10,
            filter: "drop-shadow(0 0 10px #22d3ee)",
          }}
        >
          🧙
        </div>

        {/* Fire particles */}
        {fireParticles.map((p, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: `${p.x * 100}%`,
              top: `${p.y * 100}%`,
              width: 20,
              height: 20,
              background: `radial-gradient(circle, #ef4444, #f97316, transparent)`,
              borderRadius: "50%",
              opacity: p.life,
              pointerEvents: "none",
              animation: "fire-rise 1s ease-out forwards",
            }}
          />
        ))}
      </div>

      {/* Dragon */}
      <div
        style={{
          position: "absolute",
          top: "5%",
          left: "50%",
          transform: "translateX(-50%)",
          width: 120,
          height: 120,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 60,
          zIndex: 20,
          animation: state.dragonPhase === "breathing" ? "dragon-breathe 0.5s ease-in-out infinite" : state.dragonPhase === "attacking" ? "dragon-attack 0.3s ease-out" : state.dragonPhase === "defeated" ? "dragon-fall 1s ease-out forwards" : "none",
        }}
      >
        🐉
      </div>

      {/* Health bar */}
      <div style={{ position: "absolute", top: "130px", left: "50%", transform: "translateX(-50%)", width: "80%", height: 8, background: "rgba(0,0,0,0.5)", borderRadius: 4, overflow: "hidden", zIndex: 15 }}>
        <div
          style={{
            width: `${state.dragonHealth}%`,
            height: "100%",
            background: state.dragonHealth > 50 ? "linear-gradient(90deg, #ef4444, #f97316)" : "linear-gradient(90deg, #f97316, #f5c24b)",
            borderRadius: 4,
            transition: "width 0.3s ease-out",
          }}
        />
      </div>

      <style jsx>{`
        @keyframes dragon-breathe {
          0%, 100% { transform: translateX(-50%) scale(1); }
          50% { transform: translateX(-50%) scale(1.1); }
        }
        @keyframes dragon-attack {
          0% { transform: translateX(-50%) translateY(0); }
          50% { transform: translateX(-50%) translateY(-20px); }
          100% { transform: translateX(-50%) translateY(0); }
        }
        @keyframes dragon-fall {
          0% { transform: translateX(-50%) rotate(0deg); opacity: 1; }
          100% { transform: translateX(-50%) translateY(200px) rotate(90deg); opacity: 0; }
        }
        @keyframes fire-rise {
          0% { transform: translateY(0) scale(1); opacity: 1; }
          100% { transform: translateY(-100px) scale(0); opacity: 0; }
        }
      `}</style>
    </div>
  );
}

/**
 * FISHING - Multiplayer shared pond
 */
export interface Fish {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  type: "small" | "medium" | "large" | "boss" | "golden";
  value: number;
  caught: boolean;
  caughtBy?: string;
}

export interface FishingPlayer {
  userId: string;
  username: string;
  avatar?: string;
  x: number; // boat position
  cannonAngle: number;
  score: number;
  bullets: FishingBullet[];
}

export interface FishingBullet {
  id: string;
  x: number;
  y: number;
  angle: number;
  speed: number;
  power: number;
  ownerId: string;
}

export interface FishingGameState {
  fish: Fish[];
  players: FishingPlayer[];
  myPlayerId: string;
  balance: number;
  betPerShot: number;
  autoShoot: boolean;
  cannonLevel: number;
}

export function useFishingGame(initialBalance = 10000) {
  const { profile } = useAuth();
  const [state, setState] = useState<FishingGameState>({
    fish: [],
    players: [],
    myPlayerId: profile?.id || "",
    balance: initialBalance,
    betPerShot: 10,
    autoShoot: false,
    cannonLevel: 1,
  });
  const animationRef = useRef<number | null>(null);
  const { trigger: triggerParticles } = useFullscreenParticles();

  // Initialize fish
  useEffect(() => {
    const initialFish: Fish[] = Array.from({ length: 20 }, (_, i) => ({
      id: `fish_${i}`,
      x: Math.random(),
      y: 0.2 + Math.random() * 0.6,
      vx: (Math.random() - 0.5) * 0.01,
      vy: (Math.random() - 0.5) * 0.005,
      type: ["small", "medium", "large", "boss", "golden"][Math.floor(Math.random() * 5)] as Fish["type"],
      value: [10, 25, 50, 100, 500][Math.floor(Math.random() * 5)],
      caught: false,
    }));
    setState((prev) => ({ ...prev, fish: initialFish }));
  }, []);

  // Spawn new fish periodically
  useEffect(() => {
    const interval = setInterval(() => {
      setState((prev) => {
        if (prev.fish.filter((f) => !f.caught).length >= 30) return prev;
        const newFish: Fish = {
          id: `fish_${Date.now()}`,
          x: Math.random() < 0.5 ? -0.2 : 1.2,
          y: 0.2 + Math.random() * 0.6,
          vx: (Math.random() < 0.5 ? 1 : -1) * (0.005 + Math.random() * 0.01),
          vy: (Math.random() - 0.5) * 0.002,
          type: ["small", "medium", "large", "boss", "golden"][Math.floor(Math.random() * 5)] as Fish["type"],
          value: [10, 25, 50, 100, 500][Math.floor(Math.random() * 5)],
          caught: false,
        };
        return { ...prev, fish: [...prev.fish, newFish] };
      });
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  // Game loop
  useEffect(() => {
    const loop = () => {
      setState((prev) => {
        // Update fish positions
        const fish = prev.fish.map((f) => {
          if (f.caught) return f;
          let newX = f.x + f.vx;
          let newY = f.y + f.vy;

          // Bounce off walls
          if (newX < -0.2 || newX > 1.2) {
            newX = Math.max(-0.2, Math.min(1.2, newX));
            f.vx *= -1;
          }
          if (newY < 0.1 || newY > 0.9) {
            newY = Math.max(0.1, Math.min(0.9, newY));
            f.vy *= -1;
          }

          return { ...f, x: newX, y: newY };
        });

        // Update bullets
        const players = prev.players.map((p) => ({
          ...p,
          bullets: p.bullets
            .map((b) => ({
              ...b,
              x: b.x + Math.cos(b.angle) * b.speed,
              y: b.y + Math.sin(b.angle) * b.speed,
            }))
            .filter((b) => b.x > -0.2 && b.x < 1.2 && b.y > -0.2 && b.y < 1.2),
        }));

        // Check collisions
        let winnings = 0;
        players.forEach((p) => {
          p.bullets.forEach((bullet) => {
            fish.forEach((f) => {
              if (f.caught) return;
              const dx = bullet.x - f.x;
              const dy = bullet.y - f.y;
              const dist = Math.sqrt(dx * dx + dy * dy);
              const hitRadius = 0.03 + (f.type === "boss" ? 0.05 : f.type === "large" ? 0.03 : 0);

              if (dist < hitRadius) {
                f.caught = true;
                f.caughtBy = p.userId;
                // Award points
                const win = f.value * prev.betPerShot;
                winnings += win;
                triggerParticles("bigWin", bullet.x * window.innerWidth, bullet.y * window.innerHeight);
                haptics.success();
                sfx.cashout();
              }
            });
          });
        });

        return { ...prev, fish, players, balance: prev.balance + winnings };
      });
      animationRef.current = requestAnimationFrame(loop);
    };

    loop();
    return () => { if (animationRef.current) cancelAnimationFrame(animationRef.current); };
  }, [triggerParticles]);

  const shoot = useCallback((angle: number, power: number) => {
    if (!profile) return;
    const cost = state.betPerShot;
    if (state.balance < cost) return;

    setState((prev) => ({
      ...prev,
      balance: prev.balance - cost,
      players: prev.players.map((p) =>
        p.userId === profile.id
          ? {
              ...p,
              cannonAngle: angle,
              bullets: [
                ...p.bullets,
                {
                  id: uid(),
                  x: p.x,
                  y: 0.9,
                  angle,
                  speed: 0.02 * power,
                  power,
                  ownerId: p.userId,
                },
              ],
            }
          : p,
      ),
    }));
  }, [state.balance, state.betPerShot, profile]);

  const setCannonLevel = useCallback((level: number) => {
    setState((prev) => ({ ...prev, cannonLevel: level, betPerShot: level * 10 }));
  }, []);

  const toggleAutoShoot = useCallback(() => {
    setState((prev) => ({ ...prev, autoShoot: !prev.autoShoot }));
  }, []);

  return { state, shoot, setCannonLevel, toggleAutoShoot };
}

/**
 * Fishing Canvas Renderer
 */
export interface FishingCanvasProps {
  fish: Fish[];
  players: FishingPlayer[];
  myPlayerId: string;
  width: number;
  height: number;
  className?: string;
  style?: React.CSSProperties;
}

export function FishingCanvas({ fish, players, myPlayerId, width, height, className = "", style = {} }: FishingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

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

      // Water background
      const gradient = ctx.createLinearGradient(0, 0, 0, height);
      gradient.addColorStop(0, "#0a1a2f");
      gradient.addColorStop(0.5, "#0d2a4a");
      gradient.addColorStop(1, "#1a3a5c");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);

      // Water waves
      ctx.strokeStyle = "rgba(34,211,238,0.1)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 10; i++) {
        ctx.beginPath();
        const y = (height / 10) * i + Math.sin(Date.now() / 1000 + i) * 5;
        for (let x = 0; x <= width; x += 10) {
          const waveY = y + Math.sin(x * 0.02 + Date.now() / 500) * 3;
          if (x === 0) ctx.moveTo(x, waveY);
          else ctx.lineTo(x, waveY);
        }
        ctx.stroke();
      }

      // Draw fish
      fish.forEach((f) => {
        if (f.caught) return;
        const x = f.x * width;
        const y = f.y * height;
        const size = f.type === "boss" ? 60 : f.type === "large" ? 40 : f.type === "medium" ? 30 : f.type === "golden" ? 35 : 20;

        ctx.save();
        ctx.translate(x, y);
        if (f.vx < 0) ctx.scale(-1, 1);

        // Fish body
        const colors: Record<Fish["type"], string> = {
          small: "#22d3ee",
          medium: "#34d399",
          large: "#f5c24b",
          boss: "#ef4444",
          golden: "#f5c24b",
        };
        ctx.fillStyle = colors[f.type];
        ctx.beginPath();
        ctx.ellipse(0, 0, size * 0.6, size * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();

        // Tail
        ctx.fillStyle = colors[f.type] + "aa";
        ctx.beginPath();
        ctx.moveTo(-size * 0.6, 0);
        ctx.lineTo(-size, -size * 0.3);
        ctx.lineTo(-size, size * 0.3);
        ctx.closePath();
        ctx.fill();

        // Eye
        ctx.fillStyle = "white";
        ctx.beginPath();
        ctx.arc(size * 0.3, -size * 0.1, size * 0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "black";
        ctx.beginPath();
        ctx.arc(size * 0.3, -size * 0.1, size * 0.04, 0, Math.PI * 2);
        ctx.fill();

        // Golden sparkle
        if (f.type === "golden") {
          ctx.fillStyle = "rgba(255,255,255,0.8)";
          for (let i = 0; i < 5; i++) {
            const angle = (Date.now() / 200 + i) % (Math.PI * 2);
            const r = size * 0.5 + Math.sin(Date.now() / 100 + i) * 5;
            ctx.beginPath();
            ctx.arc(Math.cos(angle) * r, Math.sin(angle) * r, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        ctx.restore();
      });

      // Draw players (boats)
      players.forEach((p) => {
        const x = p.x * width;
        const y = height * 0.9;

        // Boat
        ctx.fillStyle = p.userId === myPlayerId ? "#22d3ee" : "#a78bfa";
        ctx.beginPath();
        ctx.moveTo(x - 30, y);
        ctx.lineTo(x - 15, y - 20);
        ctx.lineTo(x + 15, y - 20);
        ctx.lineTo(x + 30, y);
        ctx.closePath();
        ctx.fill();

        // Cannon
        ctx.strokeStyle = p.userId === myPlayerId ? "#22d3ee" : "#a78bfa";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x, y - 20);
        ctx.lineTo(x + Math.cos(p.cannonAngle) * 40, y - 20 + Math.sin(p.cannonAngle) * 40);
        ctx.stroke();

        // Bullets
        p.bullets.forEach((b) => {
          ctx.fillStyle = p.userId === myPlayerId ? "#22d3ee" : "#a78bfa";
          ctx.beginPath();
          ctx.arc(b.x * width, b.y * height, 4, 0, Math.PI * 2);
          ctx.fill();
        });
      });

      requestAnimationFrame(render);
    };

    render();
  }, [fish, players, myPlayerId, width, height]);

  return <canvas ref={canvasRef} width={width} height={height} className={className} style={style} />;
}

/**
 * PENALTY - Goalkeeper AI
 */
export interface PenaltyShot {
  id: string;
  direction: "left" | "center" | "right";
  height: "low" | "mid" | "high";
  power: number; // 0-1
  curve: number; // -1 to 1
  result: "goal" | "saved" | "post" | "miss" | null;
}

export interface GoalkeeperState {
  position: "left" | "center" | "right";
  height: "low" | "mid" | "high";
  diveDirection: "left" | "center" | "right" | null;
  diveHeight: "low" | "mid" | "high" | null;
  reactionTime: number; // 0-1, higher = faster
  difficulty: "easy" | "normal" | "hard" | "legendary";
}

export interface PenaltyGameState {
  shots: PenaltyShot[];
  currentShot: number;
  score: number;
  goalkeeper: GoalkeeperState;
  betAmount: number;
  multiplier: number;
  potentialWin: number;
  phase: "aiming" | "shooting" | "result" | "cashed" | "busted";
  balance: number;
  lastWin: number;
}

const PENALTY_MULTIPLIERS = [1.5, 2.0, 2.8, 4.0, 6.0, 9.0, 14.0, 22.0, 35.0, 55.0];

export function usePenaltyGame(initialBalance = 10000) {
  const [state, setState] = useState<PenaltyGameState>({
    shots: [],
    currentShot: 0,
    score: 0,
    goalkeeper: {
      position: "center",
      height: "mid",
      diveDirection: null,
      diveHeight: null,
      reactionTime: 0.5,
      difficulty: "normal",
    },
    betAmount: 100,
    multiplier: 1,
    potentialWin: 0,
    phase: "aiming",
    balance: initialBalance,
    lastWin: 0,
  });
  const { trigger: triggerParticles } = useFullscreenParticles();

  const setAim = useCallback((direction: "left" | "center" | "right", height: "low" | "mid" | "high", power: number, curve: number) => {
    setState((prev) => ({
      ...prev,
      shots: [
        ...prev.shots,
        {
          id: uid(),
          direction,
          height,
          power,
          curve,
          result: null,
        },
      ],
      phase: "shooting",
    }));
  }, []);

  const shoot = useCallback(() => {
    setState((prev) => {
      if (prev.phase !== "shooting" || prev.currentShot >= prev.shots.length) return prev;

      const shot = prev.shots[prev.currentShot];
      const gk = prev.goalkeeper;

      // Goalkeeper AI decision
      const gkReaction = gk.reactionTime;
      const gkGuessDirection = Math.random() < gkReaction ? shot.direction : (["left", "center", "right"] as const).filter((d) => d !== shot.direction)[Math.floor(Math.random() * 2)];
      const gkGuessHeight = Math.random() < gkReaction ? shot.height : (["low", "mid", "high"] as const).filter((h) => h !== shot.height)[Math.floor(Math.random() * 2)];

      // Determine result
      let result: PenaltyShot["result"] = "goal";

      // Check if saved
      if (gkGuessDirection === shot.direction && gkGuessHeight === shot.height) {
        result = "saved";
      } else if (gkGuessDirection === shot.direction && shot.power > 0.8) {
        // High power can beat correct guess
        result = Math.random() < 0.3 ? "saved" : "goal";
      } else if (shot.power < 0.3) {
        // Weak shot easier to save
        result = Math.random() < 0.4 ? "saved" : "goal";
      } else if (Math.abs(shot.curve) > 0.7) {
        // Curved shot harder to save
        result = "goal";
      }

      // Check post/miss
      if (result === "goal") {
        if (shot.power > 0.95 && Math.random() < 0.1) result = "post";
        if (shot.power < 0.2 && Math.random() < 0.2) result = "miss";
      }

      const newShots = [...prev.shots];
      newShots[prev.currentShot] = { ...shot, result };

      const isGoal = result === "goal";
      const newScore = prev.score + (isGoal ? 1 : 0);
      const nextShot = prev.currentShot + 1;
      const nextMultiplier = nextShot < PENALTY_MULTIPLIERS.length ? PENALTY_MULTIPLIERS[nextShot] : PENALTY_MULTIPLIERS[PENALTY_MULTIPLIERS.length - 1];

      let newPhase: PenaltyGameState["phase"] = "aiming";
      let newBalance = prev.balance;
      let newLastWin = 0;

      if (!isGoal) {
        newPhase = "busted";
        newLastWin = 0;
      } else if (nextShot >= 10) {
        // Max shots reached
        newPhase = "cashed";
        const win = Math.floor(prev.betAmount * prev.multiplier);
        newBalance = prev.balance + win;
        newLastWin = win;
      }

      return {
        ...prev,
        shots: newShots,
        currentShot: nextShot,
        score: newScore,
        multiplier: isGoal ? nextMultiplier : prev.multiplier,
        potentialWin: isGoal ? Math.floor(prev.betAmount * nextMultiplier) : 0,
        phase: newPhase,
        balance: newBalance,
        lastWin: newLastWin,
        goalkeeper: {
          ...gk,
          diveDirection: gkGuessDirection,
          diveHeight: gkGuessHeight,
        },
      };
    });
  }, []);

  const cashout = useCallback(() => {
    setState((prev) => {
      if (prev.phase !== "aiming" && prev.phase !== "result") return prev;
      const win = Math.floor(prev.betAmount * prev.multiplier);
      return {
        ...prev,
        phase: "cashed",
        balance: prev.balance + win,
        lastWin: win,
      };
    });
  }, []);

  const nextShot = useCallback(() => {
    setState((prev) => {
      if (prev.phase !== "result") return prev;
      return { ...prev, phase: "aiming" };
    });
  }, []);

  const setDifficulty = useCallback((difficulty: GoalkeeperState["difficulty"]) => {
    const reactionTimes = { easy: 0.3, normal: 0.5, hard: 0.7, legendary: 0.9 };
    setState((prev) => ({
      ...prev,
      goalkeeper: { ...prev.goalkeeper, difficulty, reactionTime: reactionTimes[difficulty] },
    }));
  }, []);

  return { state, setAim, shoot, cashout, nextShot, setDifficulty };
}

/**
 * Penalty Shootout Visualization
 */
export interface PenaltyVisualizationProps {
  state: PenaltyGameState;
  className?: string;
  style?: React.CSSProperties;
}

export function PenaltyVisualization({ state, className = "", style = {} }: PenaltyVisualizationProps) {
  const shot = state.shots[state.currentShot];
  const gk = state.goalkeeper;

  return (
    <div className={`penalty-visualization ${className}`} style={{ position: "relative", width: "100%", maxWidth: 400, aspectRatio: "4/3", ...style }}>
      {/* Field */}
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to bottom, #0a3d1a, #0d501f)", borderRadius: 16, overflow: "hidden" }}>
        {/* Grass pattern */}
        <div style={{ position: "absolute", inset: 0, backgroundImage: "url(\"data:image/svg+xml,%3Csvg width='20' height='20' viewBox='0 0 20 20' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0h20v20H0z' fill='%230d501f'/%3E%3Cpath d='M0 0h10v10H0zM10 10h10v10H10z' fill='%230a3d1a'/%3C/svg%3E\")" }} />

        {/* Goal */}
        <div style={{ position: "absolute", top: "5%", left: "50%", transform: "translateX(-50%)", width: "60%", height: "25%", border: "4px solid white", borderBottom: "none", borderRadius: "20px 20px 0 0", display: "flex", alignItems: "flex-end", justifyContent: "space-around", paddingBottom: "10px", boxSizing: "border-box" }}>
          <div style={{ width: "30%", height: "80%", background: gk.diveDirection === "left" ? "rgba(34,211,238,0.3)" : "transparent", borderRadius: "10px 0 0 0", display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.3s" }}>
            {gk.diveDirection === "left" && <div style={{ fontSize: 24 }}>🥅</div>}
          </div>
          <div style={{ width: "30%", height: "80%", background: gk.diveDirection === "center" ? "rgba(34,211,238,0.3)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.3s" }}>
            {gk.diveDirection === "center" && <div style={{ fontSize: 24 }}>🥅</div>}
          </div>
          <div style={{ width: "30%", height: "80%", background: gk.diveDirection === "right" ? "rgba(34,211,238,0.3)" : "transparent", borderRadius: "0 10px 0 0", display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.3s" }}>
            {gk.diveDirection === "right" && <div style={{ fontSize: 24 }}>🥅</div>}
          </div>
        </div>

        {/* Goalkeeper */}
        <div
          style={{
            position: "absolute",
            top: "25%",
            left: gk.diveDirection === "left" ? "20%" : gk.diveDirection === "right" ? "65%" : "45%",
            transform: "translateX(-50%)",
            width: 60,
            height: 100,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            transition: "all 0.5s ease-out",
            zIndex: 10,
          }}
        >
          <div style={{ fontSize: 40 }}>🧤</div>
          <div style={{ fontSize: 30, animation: gk.diveDirection ? "gk-dive 0.5s ease-out" : "none" }}>🧍</div>
        </div>

        {/* Ball */}
        {state.phase === "shooting" && shot && (
          <div
            style={{
              position: "absolute",
              top: "35%",
              left: shot.direction === "left" ? "25%" : shot.direction === "right" ? "60%" : "45%",
              transform: "translateX(-50%)",
              width: 30,
              height: 30,
              fontSize: 24,
              animation: "ball-flight 1s ease-out forwards",
              zIndex: 15,
            }}
          >
            ⚽
          </div>
        )}

        {/* Result indicator */}
        {state.phase === "result" && shot && shot.result && (
          <div
            style={{
              position: "absolute",
              top: "45%",
              left: "50%",
              transform: "translateX(-50%)",
              fontSize: 48,
              fontWeight: 900,
              color: shot.result === "goal" ? "#34d399" : "#ef4444",
              textShadow: "0 0 20px currentColor",
              animation: "result-pop 0.5s ease-out",
              zIndex: 20,
            }}
          >
            {shot.result === "goal" ? "GOAL! ⚽" : shot.result === "saved" ? "SAVED! 🧤" : shot.result === "post" ? "POST! 😱" : "MISSED! ❌"}
          </div>
        )}

        <style jsx>{`
          @keyframes gk-dive {
            0% { transform: translateX(-50%) translateY(0) rotate(0deg); }
            50% { transform: translateX(-50%) translateY(-30px) rotate(20deg); }
            100% { transform: translateX(-50%) translateY(0) rotate(0deg); }
          }
          @keyframes ball-flight {
            0% { transform: translateX(-50%) translateY(0) scale(1); }
            100% { transform: translateX(-50%) translateY(-150px) scale(0.5); }
          }
          @keyframes result-pop {
            0% { transform: translateX(-50%) scale(0.5); opacity: 0; }
            50% { transform: translateX(-50%) scale(1.2); }
            100% { transform: translateX(-50%) scale(1); opacity: 1; }
          }
        `}</style>
      </div>

      {/* Shot history */}
      <div style={{ position: "absolute", bottom: 16, left: 16, right: 16, display: "flex", gap: 8, justifyContent: "center" }}>
        {state.shots.map((s, i) => (
          <div
            key={s.id}
            style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              background: s.result === "goal" ? "rgba(52,211,153,0.3)" : s.result === "saved" ? "rgba(239,68,68,0.3)" : s.result === "post" ? "rgba(245,194,75,0.3)" : "rgba(255,255,255,0.1)",
              border: `2px solid ${s.result === "goal" ? "#34d399" : s.result === "saved" ? "#ef4444" : s.result === "post" ? "#f5c24b" : "rgba(255,255,255,0.2)"}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 16,
              opacity: i === state.currentShot && state.phase === "aiming" ? 1 : 0.7,
              transform: i === state.currentShot && state.phase === "aiming" ? "scale(1.2)" : "none",
              transition: "all 0.2s",
            }}
          >
            {s.result === "goal" ? "⚽" : s.result === "saved" ? "🧤" : s.result === "post" ? "😱" : s.result === "miss" ? "❌" : i === state.currentShot ? "🎯" : ""}
          </div>
        ))}
      </div>
    </div>
  );
}
