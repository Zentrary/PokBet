import type { Metadata } from "next";
import { NewGamesCrash } from "@/components/games/new-games-crash";

export const metadata: Metadata = {
  title: "Spaceman",
  description: "สเปซแมน — นักบินอวกาศลอยขึ้นพร้อมตัวคูณ ถอนก่อนถึงจุดระเบิด ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <NewGamesCrash game="spaceman" />;
}
