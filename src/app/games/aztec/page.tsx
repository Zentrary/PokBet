import type { Metadata } from "next";
import { AztecGame } from "@/components/games/aztec-game";

export const metadata: Metadata = {
  title: "Treasures of Aztec",
  description:
    "สล็อต 5×3 สิบไลน์ ไวลด์คูณ ×2 ×3 ×5 ในฟรีสปิน พร้อมซื้อฟรีสปิน — จ่ายผลทุกตาฝั่งเซิร์ฟเวอร์",
};

export default function Page() {
  return <AztecGame />;
}
