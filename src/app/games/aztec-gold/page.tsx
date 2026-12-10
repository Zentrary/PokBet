import type { Metadata } from "next";
import { SlotGate } from "@/components/slot-gate";
import SlotMachine from "@/components/slot/SlotMachine";
export const metadata: Metadata = {
  title: "Aztec Gold",
  description:
    "An original server-authoritative temple slot with a free demo laboratory. RTP figures are unverified design targets, not certified returns.",
};
export default function AztecGoldPage() {
  return (
    <SlotGate>
      <SlotMachine />
    </SlotGate>
  );
}
