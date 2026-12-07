import type { Metadata } from "next";
import { NewGamesInstant } from "@/components/games/new-games-instant";

export const metadata: Metadata = {
  title: "Big Six",
  description: "บิ๊กซิกซ์ วงล้อเงิน 54 ช่อง — เดาหน้าที่เข็มจะหยุด ตั้งแต่ 1:1 ไปจนถึง 40:1 ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <NewGamesInstant game="bigsix" />;
}
