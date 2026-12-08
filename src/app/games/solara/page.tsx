import type { Metadata } from "next";
import { SolaraGame } from "@/components/games/solara/solara-game";

export const metadata: Metadata = {
  title: "Solara · วิหารสุริยัน",
  description:
    "สำรวจวิหารสุริยัน สล็อตต้นฉบับ 5 วงล้อ พร้อมสัญลักษณ์ร่วง ตัวคูณ และฟรีสปิน ทดลองเล่นด้วยเครดิตฟรี ไม่มีมูลค่าเงินจริง",
};

export default function Page() {
  return <SolaraGame />;
}
