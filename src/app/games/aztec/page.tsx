import type { Metadata } from "next";
import { SlotGate } from "@/components/slot-gate";
import { AztecGame } from "@/components/games/aztec/aztec-game";
export const metadata: Metadata = {
  title: "สมบัติแห่งแอซเทก · Treasures of Aztec",
  description:
    "ระบบเกมอิสระ มีโหมดทดลองและกระเป๋าเว็บเมื่อเปิดให้บริการ ไม่ใช่เกมทางการของ PG SOFT",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <SlotGate>
      <AztecGame />
    </SlotGate>
  );
}
