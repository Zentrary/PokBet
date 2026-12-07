import type { Metadata } from "next";
import { NewGamesInstant } from "@/components/games/new-games-instant";

export const metadata: Metadata = {
  title: "Slots",
  description: "สล็อต 5 วงรีล 20 เส้นจ่าย — เรียงสัญลักษณ์เดียวกัน 3–5 ตัวจากซ้าย ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <NewGamesInstant game="slots" />;
}
