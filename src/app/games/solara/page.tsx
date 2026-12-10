import type { Metadata } from "next";
import { SlotGate } from "@/components/slot-gate";
import { SolaraGame } from "@/components/games/solara/solara-game";

export const metadata: Metadata = {
  title: "วิหารสุริยัน · Solara",
  description:
    "สำรวจวิหารสุริยัน สล็อตต้นฉบับ 5 วงล้อ พร้อมสัญลักษณ์ร่วง ตัวคูณ และฟรีสปิน เลือกบัญชีทดลองหรือบัญชีกระเป๋าเว็บเมื่อเปิดให้บริการ",
};

export default function Page() {
  return (
    <SlotGate>
      <SolaraGame />
    </SlotGate>
  );
}
