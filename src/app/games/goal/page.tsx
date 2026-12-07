import type { Metadata } from "next";
import { NewGamesCrash } from "@/components/games/new-games-crash";

export const metadata: Metadata = {
  title: "Goal",
  description: "โกล — ลูกบอลไต่ขึ้นทีละจังหวะพร้อมตัวคูณ ถอนก่อนเกมจบ ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <NewGamesCrash game="goal" />;
}
