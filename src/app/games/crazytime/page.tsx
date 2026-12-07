import type { Metadata } from "next";
import { NewGamesInstant } from "@/components/games/new-games-instant";

export const metadata: Metadata = {
  title: "Crazy Time",
  description: "เครซี่ ไทม์ วงล้อ 54 ช่อง กับ 4 รอบโบนัส Coin Flip, Cash Hunt, Pachinko และ Crazy Time ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <NewGamesInstant game="crazytime" />;
}
