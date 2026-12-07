import type { Metadata } from "next";
import { NewGamesInstant } from "@/components/games/new-games-instant";

export const metadata: Metadata = {
  title: "Craps",
  description: "คราปส์สองลูกเต๋า — เดิมพันผ่าน (Pass line) หรือไม่ผ่าน (Don't pass) ทอยจนกว่าจะรู้ผล ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <NewGamesInstant game="craps" />;
}
