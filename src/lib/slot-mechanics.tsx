"use client";

/**
 * Expanding Wilds & Cluster Pays Mechanics
 *
 * Advanced slot features for Naga Fortune, Candy Wonder, and other games
 */

import { useEffect, useRef, useState, useCallback } from "react";
import * as React from "react";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { animations, haptics } from "@/lib/game-framework";
import { useBonusBuy } from "@/lib/enhanced-slots";

export interface ExpandingWildState {
  active: boolean;
  reel: number;
  row: number;
  direction: "up" | "down" | "both" | "full_reel";
  progress: number; // 0-1
  multiplier: number;
  symbol: string;
}

export interface ClusterPayState {
  clusters: Cluster[];
  cascading: boolean;
  cascadeCount: number;
  multiplier: number;
  winningSymbols: Set<string>;
}

export interface Cluster {
  id: string;
  symbol: string;
  positions: { reel: number; row: number }[];
  size: number;
  payout: number;
}

export interface ReelPosition {
  reel: number;
  row: number;
  symbol: string;
  wild: boolean;
  expanding?: boolean;
  multiplier?: number;
}

/**
 * Expanding Wild Animation Controller
 */
export function useExpandingWilds(
  reelCount: number,
  rowCount: number,
  onExpansionComplete?: (wilds: ExpandingWildState[]) => void
) {
  const [wilds, setWilds] = useState<ExpandingWildState[]>([]);
  const animatingRef = useRef(false);
  const { trigger: triggerParticles } = useFullscreenParticles();

  const triggerExpansion = useCallback((
    reel: number,
    row: number,
    symbol: string,
    config: {
      direction: "up" | "down" | "both" | "full_reel";
      multiplier: number;
      duration: number;
    }
  ) => {
    if (animatingRef.current) return;

    const newWild: ExpandingWildState = {
      active: true,
      reel,
      row,
      direction: config.direction,
      progress: 0,
      multiplier: config.multiplier,
      symbol,
    };

    setWilds((prev) => [...prev, newWild]);
    animatingRef.current = true;

    // Animate expansion
    const startTime = performance.now();
    const animate = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / config.duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);

      setWilds((prev) =>
        prev.map((w) =>
          w === newWild ? { ...w, progress: eased } : w
        )
      );

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        // Expansion complete
        setWilds((prev) =>
          prev.map((w) =>
            w === newWild ? { ...w, progress: 1, active: false } : w
          )
        );
        animatingRef.current = false;

        // Trigger particles
        const x = (reel / reelCount) * window.innerWidth;
        const y = (row / rowCount) * window.innerHeight;
        triggerParticles("multiplierReveal", x, y);

        // Haptic feedback
        haptics.success();

        onExpansionComplete?.([newWild]);
      }
    };

    requestAnimationFrame(animate);
  }, [reelCount, rowCount, triggerParticles, onExpansionComplete]);

  const clearWilds = useCallback(() => {
    setWilds([]);
  }, []);

  return { wilds, triggerExpansion, clearWilds };
}

/**
 * Cluster Pays Detection & Animation
 */
export function useClusterPays(
  grid: ReelPosition[][],
  config: {
    minClusterSize: number;
    symbols: string[];
    wildSymbol: string;
    cascadeEnabled: boolean;
    maxCascades: number;
    multiplierPerCascade: number;
  },
  onClusterWin?: (clusters: Cluster[], totalPayout: number) => void
) {
  const [state, setState] = useState<ClusterPayState>({
    clusters: [],
    cascading: false,
    cascadeCount: 0,
    multiplier: 1,
    winningSymbols: new Set(),
  });
  const { trigger: triggerParticles } = useFullscreenParticles();

  const detectClusters = useCallback((): Cluster[] => {
    const clusters: Cluster[] = [];
    const visited = new Set<string>();
    const rows = grid.length;
    const cols = rows > 0 ? grid[0].length : 0;

    const getKey = (r: number, c: number) => `${r},${c}`;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const key = getKey(r, c);
        if (visited.has(key)) continue;

        const pos = grid[r][c];
        if (!config.symbols.includes(pos.symbol) && pos.symbol !== config.wildSymbol) continue;

        // BFS to find connected cluster
        const cluster: { reel: number; row: number }[] = [];
        const queue = [{ r, c }];
        const targetSymbol = pos.symbol === config.wildSymbol ? null : pos.symbol;

        while (queue.length > 0) {
          const { r: cr, c: cc } = queue.shift()!;
          const ckey = getKey(cr, cc);
          if (visited.has(ckey)) continue;

          const cpos = grid[cr][cc];
          const matches = targetSymbol === null
            ? config.symbols.includes(cpos.symbol) || cpos.symbol === config.wildSymbol
            : cpos.symbol === targetSymbol || cpos.symbol === config.wildSymbol;

          if (!matches) continue;

          visited.add(ckey);
          cluster.push({ reel: cc, row: cr });

          // Check neighbors (horizontal and vertical)
          const neighbors = [
            { r: cr - 1, c: cc },
            { r: cr + 1, c: cc },
            { r: cr, c: cc - 1 },
            { r: cr, c: cc + 1 },
          ];

          for (const n of neighbors) {
            if (n.r >= 0 && n.r < rows && n.c >= 0 && n.c < cols) {
              queue.push(n);
            }
          }
        }

        if (cluster.length >= config.minClusterSize) {
          clusters.push({
            id: `cluster_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
            symbol: targetSymbol || pos.symbol,
            positions: cluster,
            size: cluster.length,
            payout: 0, // Will be calculated by game logic
          });
        }
      }
    }

    return clusters;
  }, [grid, config]);

  const processCascade = useCallback(async () => {
    const clusters = detectClusters();
    if (clusters.length === 0) {
      setState((prev) => ({ ...prev, cascading: false }));
      return;
    }

    setState((prev) => ({
      ...prev,
      clusters,
      cascading: true,
      cascadeCount: prev.cascadeCount + 1,
      multiplier: prev.multiplier + config.multiplierPerCascade,
      winningSymbols: new Set(clusters.flatMap((c) => c.positions.map((p) => `${p.reel},${p.row}`))),
    }));

    // Trigger win particles for each cluster
    clusters.forEach((cluster) => {
      const centerReel = cluster.positions.reduce((sum, p) => sum + p.reel, 0) / cluster.positions.length;
      const centerRow = cluster.positions.reduce((sum, p) => sum + p.row, 0) / cluster.positions.length;
      const x = (centerReel / (grid[0]?.length || 1)) * window.innerWidth;
      const y = (centerRow / (grid.length || 1)) * window.innerHeight;
      triggerParticles("bigWin", x, y);
    });

    // Haptic feedback
    haptics.success();

    // Wait for cascade animation
    await new Promise((resolve) => setTimeout(resolve, 800));

    // Remove winning symbols (game logic would handle gravity/refill)
    // For now, just continue if more cascades allowed
    if (state.cascadeCount + 1 < config.maxCascades && config.cascadeEnabled) {
      // Game would refill grid here, then we'd call processCascade again
      // This is handled by the game component
    } else {
      setState((prev) => ({ ...prev, cascading: false }));
    }

    const totalPayout = clusters.reduce((sum, c) => sum + c.payout, 0);
    onClusterWin?.(clusters, totalPayout);
  }, [detectClusters, grid, config, state.cascadeCount, triggerParticles, onClusterWin]);

  const reset = useCallback(() => {
    setState({
      clusters: [],
      cascading: false,
      cascadeCount: 0,
      multiplier: 1,
      winningSymbols: new Set(),
    });
  }, []);

  return { state, detectClusters, processCascade, reset };
}

/**
 * Expanding Wild Reel Component
 */
export interface ExpandingWildReelProps {
  reel: number;
  rows: number;
  symbols: string[];
  wildSymbol: string;
  expandingWilds: ExpandingWildState[];
  onSymbolClick?: (reel: number, row: number, symbol: string) => void;
  className?: string;
  style?: React.CSSProperties;
}

export function ExpandingWildReel({
  reel,
  rows,
  symbols,
  wildSymbol,
  expandingWilds,
  onSymbolClick,
  className = "",
  style = {},
}: ExpandingWildReelProps) {
  const wildsForReel = expandingWilds.filter((w) => w.reel === reel);

  return (
    <div
      className={`expanding-wild-reel ${className}`}
      style={{
        display: "flex",
        flexDirection: "column-reverse",
        gap: 2,
        ...style,
      }}
    >
      {symbols.map((symbol, row) => {
        const wild = wildsForReel.find((w) => w.row === row);
        const isExpanding = wild && wild.active;
        const progress = wild?.progress || 0;

        return (
          <div
            key={row}
            className="reel-symbol"
            style={{
              position: "relative",
              width: 64,
              height: 64,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 8,
              overflow: "hidden",
              transform: isExpanding ? `scaleY(${1 + progress * 2})` : "scale(1)",
              transformOrigin: wild?.direction === "up" ? "bottom" : "top",
              transition: "transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)",
              cursor: onSymbolClick ? "pointer" : "default",
            }}
            onClick={() => onSymbolClick?.(reel, row, symbol)}
          >
            {/* Symbol */}
            <span style={{ fontSize: 32, zIndex: 2, position: "relative" }}>
              {symbol}
            </span>

            {/* Expansion effect */}
            {isExpanding && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background: `linear-gradient(${wild.direction === "up" ? "to top" : "to bottom"}, #a78bfa, #f472b6, #f5c24b)`,
                  opacity: 0.6,
                  animation: "wild-expand 0.5s ease-out",
                  zIndex: 1,
                }}
              />
            )}

            {/* Multiplier badge */}
            {wild && wild.multiplier > 1 && (
              <div
                style={{
                  position: "absolute",
                  top: -8,
                  right: -8,
                  background: "#f5c24b",
                  color: "#0d1117",
                  fontSize: 10,
                  fontWeight: 700,
                  fontFamily: "var(--font-mono, monospace)",
                  padding: "2px 6px",
                  borderRadius: 10,
                  zIndex: 3,
                  boxShadow: "0 0 10px #f5c24b",
                }}
              >
                ×{wild.multiplier}
              </div>
            )}

            <style jsx>{`
              @keyframes wild-expand {
                0% { opacity: 0; transform: scaleY(0); }
                50% { opacity: 0.8; }
                100% { opacity: 0.6; transform: scaleY(1); }
              }
            `}</style>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Cluster Highlight Overlay
 */
export interface ClusterHighlightProps {
  clusters: Cluster[];
  gridWidth: number;
  gridHeight: number;
  cellWidth: number;
  cellHeight: number;
  className?: string;
  style?: React.CSSProperties;
}

export function ClusterHighlight({
  clusters,
  gridWidth,
  gridHeight,
  cellWidth,
  cellHeight,
  className = "",
  style = {},
}: ClusterHighlightProps) {
  return (
    <div
      className={`cluster-highlight ${className}`}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: gridWidth,
        height: gridHeight,
        pointerEvents: "none",
        zIndex: 10,
        ...style,
      }}
    >
      {clusters.map((cluster) => (
        <div
          key={cluster.id}
          style={{
            position: "absolute",
            left: Math.min(...cluster.positions.map((p) => p.reel)) * cellWidth,
            top: (gridHeight - (Math.max(...cluster.positions.map((p) => p.row)) + 1) * cellHeight),
            width: (Math.max(...cluster.positions.map((p) => p.reel)) - Math.min(...cluster.positions.map((p) => p.reel)) + 1) * cellWidth,
            height: (Math.max(...cluster.positions.map((p) => p.row)) - Math.min(...cluster.positions.map((p) => p.row)) + 1) * cellHeight,
            border: "3px solid #a78bfa",
            borderRadius: 8,
            background: "rgba(167,139,250,0.15)",
            boxShadow: "0 0 20px #a78bfa, inset 0 0 20px rgba(167,139,250,0.2)",
            animation: "cluster-pulse 1s ease-in-out infinite",
          }}
        >
          <div style={{ position: "absolute", top: -24, left: "50%", transform: "translateX(-50%)", fontSize: 12, fontWeight: 700, color: "#a78bfa", whiteSpace: "nowrap" }}>
            {cluster.size}× {cluster.symbol}
          </div>
          <style jsx>{`
            @keyframes cluster-pulse {
              0%, 100% { box-shadow: 0 0 20px #a78bfa, inset 0 0 20px rgba(167,139,250,0.2); }
              50% { box-shadow: 0 0 30px #a78bfa, inset 0 0 30px rgba(167,139,250,0.4); }
            }
          `}</style>
        </div>
      ))}
    </div>
  );
}

/**
 * Cascade Animation Component
 */
export interface CascadeAnimationProps {
  active: boolean;
  cascadeCount: number;
  multiplier: number;
  onComplete?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export function CascadeAnimation({
  active,
  cascadeCount,
  multiplier,
  onComplete,
  className = "",
  style = {},
}: CascadeAnimationProps) {
  const [phase, setPhase] = useState<"falling" | "exploding" | "refilling" | "done">("falling");

  useEffect(() => {
    if (!active) {
      setPhase("falling");
      return;
    }

    const phases: Array<{ phase: typeof phase; duration: number }> = [
      { phase: "falling", duration: 400 },
      { phase: "exploding", duration: 300 },
      { phase: "refilling", duration: 500 },
      { phase: "done", duration: 0 },
    ];

    let currentIndex = 0;
    const runPhases = () => {
      if (currentIndex >= phases.length) {
        onComplete?.();
        return;
      }
      setPhase(phases[currentIndex].phase);
      if (phases[currentIndex].duration > 0) {
        setTimeout(() => {
          currentIndex++;
          runPhases();
        }, phases[currentIndex].duration);
      } else {
        currentIndex++;
        runPhases();
      }
    };

    runPhases();
  }, [active, onComplete]);

  if (!active) return null;

  return (
    <div
      className={`cascade-animation ${className}`}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        zIndex: 9999,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      {phase === "exploding" && (
        <div style={{ fontSize: 48, fontWeight: 900, fontFamily: "var(--font-display, monospace)", color: "#a78bfa", textShadow: "0 0 40px #a78bfa", animation: "cascade-pop 0.3s ease-out" }}>
          CASCADE {cascadeCount}!
        </div>
      )}

      {multiplier > 1 && (
        <div style={{ marginTop: 16, fontSize: 36, fontWeight: 700, fontFamily: "var(--font-mono, monospace)", color: "#f5c24b", textShadow: "0 0 30px #f5c24b", animation: "multiplier-pulse 0.5s ease-in-out infinite" }}>
          MULTIPLIER ×{multiplier}
        </div>
      )}

      <style jsx>{`
        @keyframes cascade-pop {
          0% { transform: scale(0.5); opacity: 0; }
          50% { transform: scale(1.2); }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes multiplier-pulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.05); }
        }
      `}</style>
    </div>
  );
}

/**
 * Naga Fortune - Dragon Expanding Wilds
 */
export function useNagaFortuneWilds(
  reelCount: number,
  rowCount: number,
  onWildTriggered?: (reel: number, rows: number[]) => void
) {
  const handleExpansionComplete = useCallback((expandedWilds: ExpandingWildState[]) => {
    const wild = expandedWilds[expandedWilds.length - 1];
    if (!wild) return;
    const rows = wild.direction === "full_reel"
      ? Array.from({ length: rowCount }, (_, index) => index)
      : [wild.row];
    onWildTriggered?.(wild.reel, rows);
  }, [onWildTriggered, rowCount]);
  const { wilds, triggerExpansion, clearWilds } = useExpandingWilds(reelCount, rowCount, handleExpansionComplete);

  const tryTriggerDragonWild = useCallback((
    reel: number,
    row: number,
    chance: number = 0.15
  ) => {
    if (Math.random() < chance) {
      // Dragon wild expands full reel
      const rows = Array.from({ length: rowCount }, (_, i) => i);
      triggerExpansion(reel, row, "🐉", {
        direction: "full_reel",
        multiplier: 3,
        duration: 800,
      });
      return true;
    }
    return false;
  }, [reelCount, rowCount, triggerExpansion]);

  const tryTriggerGoldenDragon = useCallback((
    reel: number,
    row: number,
    chance: number = 0.03
  ) => {
    if (Math.random() < chance) {
      // Golden dragon - expands with 5x multiplier
      triggerExpansion(reel, row, "🐉", {
        direction: "full_reel",
        multiplier: 5,
        duration: 1000,
      });
      return true;
    }
    return false;
  }, [reelCount, rowCount, triggerExpansion]);

  return { wilds, tryTriggerDragonWild, tryTriggerGoldenDragon, clearWilds };
}

/**
 * Candy Wonder - Cluster Pays
 */
export function useCandyWonderClusters(
  grid: ReelPosition[][],
  onClusterWin?: (clusters: Cluster[], totalPayout: number) => void
) {
  const config = {
    minClusterSize: 5,
    symbols: ["🍬", "🍭", "🍫", "🍩", "🍪", "🧁", "🍦", "🍨"],
    wildSymbol: "⭐",
    cascadeEnabled: true,
    maxCascades: 10,
    multiplierPerCascade: 1,
  };

  return useClusterPays(grid, config, onClusterWin);
}

/**
 * Solara - Bonus Buy Integration
 */
export function useSolaraBonusBuy(
  betAmount: number,
  userId?: string,
  onFeatureTriggered?: (feature: string, config: any) => void
) {
  const { options, purchaseCounts, canPurchase, purchase } = useBonusBuy("solara", userId);

  const buyFreeSpins = useCallback(async () => {
    const option = options.find((o) => o.id === "solara-free-spins");
    if (!option) return;
    const result = await purchase(option.id, betAmount);
    onFeatureTriggered?.("free_spins", result.featureConfig);
    return result;
  }, [options, betAmount, purchase, onFeatureTriggered]);

  const buySuperFreeSpins = useCallback(async () => {
    const option = options.find((o) => o.id === "solara-super-free-spins");
    if (!option) return;
    const result = await purchase(option.id, betAmount);
    onFeatureTriggered?.("super_free_spins", result.featureConfig);
    return result;
  }, [options, betAmount, purchase, onFeatureTriggered]);

  const buyGuaranteedWin = useCallback(async () => {
    const option = options.find((o) => o.id === "solara-guaranteed-win");
    if (!option) return;
    const result = await purchase(option.id, betAmount);
    onFeatureTriggered?.("guaranteed_win", result.featureConfig);
    return result;
  }, [options, betAmount, purchase, onFeatureTriggered]);

  return { options, purchaseCounts, canPurchase, buyFreeSpins, buySuperFreeSpins, buyGuaranteedWin };
}
