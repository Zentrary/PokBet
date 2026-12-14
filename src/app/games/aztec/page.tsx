import type { Metadata } from "next";
import { AztecGame } from "@/components/games/aztec-game";

export const metadata: Metadata = {
  title: "Treasures of Aztec",
  description:
    "สล็อต 6 รีล 5 แถว แบบ ways 2,025–32,400 วิธี พร้อม cascade และตัวคูณสะสมในฟรีสปิน — จ่ายผลทุกตาฝั่งเซิร์ฟเวอร์",
};

export default function Page() {
  return (
    <>
      {/* the cabinet paints its own logo, but the page still needs a heading for screen readers */}
      <h1 className="sr-only">Treasures of Aztec</h1>
      <AztecGame />
    </>
  );
}
