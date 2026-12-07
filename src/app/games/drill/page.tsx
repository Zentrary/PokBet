import type { Metadata } from "next";
import { DrillGame } from "@/components/games/drill-game";

export const metadata: Metadata = {
  title: "Drill",
  description: "เจาะสว่านเลือก 1 จาก 3 สว่าน ตั้งเป้าตัวคูณ ชนะเมื่อสว่านไปถึงเป้า ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <DrillGame />;
}
