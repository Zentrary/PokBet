import type { Metadata } from "next";
import { SlotGate } from "@/components/slot-gate";
import { DemoSlotsLobby } from "@/components/games/demo-slots/demo-slots-lobby";

export const metadata: Metadata = {
  title: "สล็อตเดโม · ค่ายพันธมิตร · Demo Slots",
  description:
    "คลังสล็อตโหมดทดลอง 100 เกมจาก PG Soft, Pragmatic Play, JILI และ BGaming — เล่นฟรีในหน้าเว็บผ่าน iframe ไม่ใช้พอยต์กระเป๋าเว็บ · 100 fun-mode demo slots from partner providers, played in-site.",
};

export default function DemoSlotsPage() {
  return (
    <SlotGate>
      <main>
        <DemoSlotsLobby />
      </main>
    </SlotGate>
  );
}
