"use client";
import { motion } from "framer-motion";
import { useSlotStore } from "@/lib/slot/state-store";
export function JackpotTicker() {
  const { state, demo, bet } = useSlotStore();
  return (
    <div className="ag-jackpots" aria-label="Jackpot meters">
      {(
        [
          ["TEMPLE", state.jackpot],
          ["NETWORK", state.network],
          ["FIXED", bet * 500],
        ] as const
      ).map(([name, value], i) => (
        <div key={name}>
          <span>
            {name}{" "}
            {i < 2
              ? "· DEMO ONLY"
              : !demo && !state.config.enabled.includes(25)
                ? "· OFF"
                : ""}
          </span>
          <motion.strong
            key={value}
            initial={{ opacity: 0.6 }}
            animate={{ opacity: 1 }}
          >
            {!demo && (i < 2 || !state.config.enabled.includes(25))
              ? "—"
              : value.toLocaleString("en-US", { maximumFractionDigits: 2 })}
          </motion.strong>
        </div>
      ))}
    </div>
  );
}
