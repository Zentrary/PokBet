import type { Metadata } from "next";
import { SnakesGame } from "@/components/games/snakes-game";

export const metadata: Metadata = {
  title: "Snakes",
  description: "ทอยลูกเต๋าเดิน 11 ช่อง หลบงู สะสมตัวคูณ สูงสุด 5 ตา 5 ระดับความยาก ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <SnakesGame />;
}
