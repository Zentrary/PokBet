import type { Metadata } from "next";
import { SlotGate } from "@/components/slot-gate";
import { MahjongGame } from "@/components/games/mahjong/mahjong-game";

export const metadata: Metadata = {
  title: "มาจองสยาม · Mahjong Siam",
  description:
    "Mahjong Siam — สล็อต 2000 วิธี แบบกระเบื้องล้ม กรอบทองเปลี่ยนเป็น WILD ตัวคูณ x1-x5 / ฟรีสปิน x2-x10 · An original 2,000-ways tumbling mahjong slot. Demo or site wallet.",
};

export default function MahjongPage() {
  return (
    <SlotGate>
      <main>
        <MahjongGame />
      </main>
    </SlotGate>
  );
}
