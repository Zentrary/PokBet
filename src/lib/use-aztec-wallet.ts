"use client";
import { useSlotWallet } from "./use-slot-wallet";
import { parseWalletConfig } from "./aztec-wallet";
import type { Session } from "./aztec";
export function useAztecWallet() {
  return useSlotWallet<ReturnType<typeof parseWalletConfig>, Session>(
    "aztec",
    parseWalletConfig,
  );
}
