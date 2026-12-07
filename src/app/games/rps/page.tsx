import type { Metadata } from "next";
import { RpsGame } from "@/components/games/rps-game";

export const metadata: Metadata = {
  title: "RPS",
  description: "ค้อนกรรไกรกระดาษแบบต่อเนื่อง ชนะสะสมตัวคูณ เสมอผลัก แพ้จบรอบ สูงสุด 20 ตา ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <RpsGame />;
}
