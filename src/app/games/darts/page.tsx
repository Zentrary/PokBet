import type { Metadata } from "next";
import { DartsGame } from "@/components/games/darts-game";

export const metadata: Metadata = {
  title: "Darts",
  description: "โยนลูกดอกเข้ากระดาน 6 วง 4 ระดับความยาก ตัวคูณตามวงที่โดน ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <DartsGame />;
}
