"use client";

import { SlotGate } from "@/components/slot-gate";

/**
 * Naga Fortune — route entry.
 *
 * Owns exactly one `GameController`, mounts the Pixi stage inside the UI shell's flexible middle
 * cell, and keeps the page a single non-scrolling viewport so the cabinet behaves like a kiosk.
 */

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SlotUI } from "@/features/naga-fortune/components/SlotUI";
import {
  GameController,
  type ControllerHost,
} from "@/features/naga-fortune/lib/game-controller";
import { useFsm, useGame } from "@/features/naga-fortune/lib/fsm";
import { audio } from "@/features/naga-fortune/lib/audio-manager";
import { selfTest } from "@/features/naga-fortune/lib/engine";
import { validateModel } from "@/features/naga-fortune/lib/math-model";

const GameCanvas = dynamic(() => import("@/features/naga-fortune/components/GameCanvas"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full w-full place-items-center">
      <div className="flex flex-col items-center gap-2">
        <span className="text-4xl">🐉</span>
        <p className="text-[10px] font-black uppercase tracking-[0.25em] text-teal-200/70">
          ปลุกพญานาค… · waking the naga
        </p>
      </div>
    </div>
  ),
});

function NagaFortuneGame() {
  const controllerRef = useRef<GameController | null>(null);
  const [booted, setBooted] = useState(false);
  const phase = useFsm((state) => state.phase);
  const busy = phase !== "IDLE";
  const autoSpins = useGame((state) => state.autoSpins);
  const autoRunning = useRef(false);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previous = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      bodyHeight: body.style.height,
    };
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.height = "100dvh";

    if (process.env.NODE_ENV !== "production") {
      const problems = [...validateModel(), ...selfTest()];
      if (problems.length) console.error("[naga-fortune] model problems", problems);
    }
    useGame.getState().hydrate();
    if (!useGame.getState().soundOn) audio.setMuted(true);

    return () => {
      html.style.overflow = previous.htmlOverflow;
      body.style.overflow = previous.bodyOverflow;
      body.style.height = previous.bodyHeight;
      controllerRef.current?.cancel();
      controllerRef.current = null;
      audio.suspend();
    };
  }, []);

  const onReady = useCallback((host: ControllerHost) => {
    const controller = new GameController({ host });
    controllerRef.current = controller;
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __naga?: unknown }).__naga = {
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
    void controllerRef.current?.spin();
  }, []);

  const handleBuy = useCallback(() => {
    audio.unlock();
    void controllerRef.current?.buyFreeSpins();
  }, []);

  /**
   * Auto-spin runs as a small loop rather than a chain of effects: a spin can resolve a whole
   * free-spin session, and the loop simply asks whether the player still has spins left afterwards.
   */
  const runAuto = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller || autoRunning.current) return;
    autoRunning.current = true;
    try {
      while (useGame.getState().autoSpins > 0) {
        await controller.spin();
        await new Promise<void>((resolve) => window.setTimeout(resolve, 240));
      }
    } finally {
      autoRunning.current = false;
    }
  }, []);

  useEffect(() => {
    if (autoSpins > 0 && phase === "IDLE" && booted) void runAuto();
  }, [autoSpins, phase, booted, runAuto]);

  return (
    <>
      <SlotUI onSpin={handleSpin} onBuy={handleBuy} busy={busy} booted={booted}>
        <GameCanvas onReady={onReady} onBoot={onBoot} />
      </SlotUI>
      <noscript>
        <p className="p-6 text-center text-sm text-teal-100">
          เกมนี้ต้องใช้ JavaScript · Naga Fortune needs JavaScript.{" "}
          <Link href="/games" className="underline">
            กลับล็อบบี้
          </Link>
        </p>
      </noscript>
    </>
  );
}

/** Published route: the whole shelf can be closed from Admin → Games without deleting the game. */
export default function Page() {
  return (
    <SlotGate>
      <NagaFortuneGame />
    </SlotGate>
  );
}
