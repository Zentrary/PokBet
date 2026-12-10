import type { Metadata } from "next";
import { SlotGate } from "@/components/slot-gate";
import { AyutthayaGame } from "@/components/games/ayutthaya/ayutthaya-game";

export const metadata: Metadata = {
  title: "สมบัติอยุธยา · Ayutthaya Gold",
  description:
    "Ayutthaya Gold — สล็อต 3×3 ห้าแถว พร้อม Golden Respin ×10 ทดลองฟรีหรือเล่นด้วยกระเป๋าเว็บ · An original 3×3 five-line slot with the Golden Respin chain. Demo or site wallet.",
};

export default function AyutthayaPage() {
  return (
    <SlotGate>
      <main>
        <AyutthayaGame />
      </main>
    </SlotGate>
  );
}
