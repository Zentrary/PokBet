"use client";

import { SlotGate } from "@/components/slot-gate";

/**
 * Candy Wonderland — route entry.
 *
 * Owns exactly one `GameController`, mounts the Pixi stage inside the UI shell's flexible middle
 * cell, and keeps the browser chrome out of the way: the page is a single 100dvh viewport with no
 * body scroll (see the effect below), so the candy cabinet behaves like a native kiosk.
 */

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { SlotUI } from "@/features/candy-wonder/components/SlotUI";
import { GameController, type ControllerHost } from "@/features/candy-wonder/lib/game-controller";
import { useFsm, useGame } from "@/features/candy-wonder/lib/fsm";
import { audio } from "@/features/candy-wonder/lib/audio-manager";
import { validateModel } from "@/features/candy-wonder/lib/math-model";

const GameCanvas = dynamic(() => import("@/features/candy-wonder/components/GameCanvas"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full w-full place-items-center">
      <div className="flex flex-col items-center gap-2">
        <span className="text-4xl">🍭</span>
        <p className="text-[11px] font-black uppercase tracking-widest text-[#b04a78]">Warming the candy…</p>
      </div>
    </div>
  ),
});

function CandyWonderGame() {
  const controllerRef = useRef<GameController | null>(null);
  const hostRef = useRef<ControllerHost | null>(null);
  const [booted, setBooted] = useState(false);
  const phase = useFsm((s) => s.phase);
  const busy = phase !== "IDLE";
  const autoSpins = useGame((s) => s.autoSpins);
  const autoRunning = useRef(false);

  // The page must never scroll on mobile: lock the document while the cabinet is mounted.
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtml = html.style.overflow;
    const prevBody = body.style.overflow;
    const prevHeight = body.style.height;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.height = "100dvh";

    if (process.env.NODE_ENV !== "production") {
      const problems = validateModel();
      if (problems.length) console.error("[candy-wonder] math model invalid", problems);
    }
    useGame.getState().hydrate();

    return () => {
      html.style.overflow = prevHtml;
      body.style.overflow = prevBody;
      body.style.height = prevHeight;
      controllerRef.current?.cancel();
      controllerRef.current = null;
      audio.suspend();
    };
  }, []);

  const onReady = useCallback((host: ControllerHost) => {
    hostRef.current = host;
    const controller = new GameController({
      host,
      onBoard: () => {
        // The controller already pushes boards into the canvas; this hook is where a future
        // spectator feed or server reconciliation would read the authoritative grid.
      },
      onRound: (result) => {
        if (result.capped) {
          useGame.getState().setToast({ text: "MAX WIN 25,000× — the candy jar is empty!", tone: "win" });
          audio.play("jackpot");
        }
      },
    });
    controllerRef.current = controller;
    // Dev-only handle: lets the game be driven from the console / a smoke test without Playwright
    // (the browser download is blocked in this sandbox). Never exposed in production builds.
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __candy?: unknown }).__candy = {
        controller,
        spin: () => controller.spin(),
        buy: () => controller.buyFreeSpins(),
        state: () => ({ fsm: useFsm.getState().phase, game: useGame.getState() }),
      };
    }
  }, []);

  const onBoot = useCallback(() => setBooted(true), []);

  const handleSpin = useCallback(() => {
    audio.unlock();
    const controller = controllerRef.current;
    if (!controller) return;
    if (useGame.getState().isFreeRun) return;
    void controller.spin();
  }, []);

  const handleBuy = useCallback(() => {
    audio.unlock();
    void controllerRef.current?.buyFreeSpins();
  }, []);

  const handleAuto = useCallback(() => {
    const controller = controllerRef.current;
    if (!controller || autoRunning.current) return;
    autoRunning.current = true;
    void controller.autoSpin().finally(() => {
      autoRunning.current = false;
    });
  }, []);

  // Auto-spin is driven from React so the loop survives canvas re-renders, but only one runner
  // may exist at a time (guarded by autoRunning).
  useEffect(() => {
    if (autoSpins > 0 && phase === "IDLE" && !useGame.getState().isFreeRun) handleAuto();
  }, [autoSpins, phase, handleAuto]);

  const handleGamble = useCallback((flips: number) => {
    return controllerRef.current?.gamble(flips) ?? { won: false, amount: 0 };
  }, []);

  const handlePick = useCallback((id: number) => {
    const game = useGame.getState();
    const prize = game.revealPick(id);
    if (!prize) return;
    const value = prize.kind === "multiplier" ? prize.value : prize.value * game.bet;
    if (value > 0) {
      game.credit(value);
      useGame.getState().setToast({ text: `+${value.toFixed(2)} candy credits`, tone: "win" });
    }
  }, []);

  return (
    <SlotUI
      onSpin={handleSpin}
      onBuy={handleBuy}
      onGamble={handleGamble}
      onPick={handlePick}
      busy={busy}
      booted={booted}
    >
      <GameCanvas onReady={onReady} onBoot={onBoot} />
    </SlotUI>
  );
}

/** Published route: the whole shelf can be closed from Admin → Games without deleting the game. */
export default function Page() {
  return (
    <SlotGate>
      <CandyWonderGame />
    </SlotGate>
  );
}
