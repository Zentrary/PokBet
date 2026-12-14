import type { Metadata } from "next";
import { SnakesGame } from "@/components/games/snakes-game";

export const metadata: Metadata = {
  title: "กระดานงู · Snakes & Ladders",
  description: "กระดานงู 11 ช่องมีเลขกำกับ ทอยลูกเต๋า 3 มิติเดินตามช่อง ตัวคูณเพิ่มตามระยะทาง งูคือระดับความยาก จบรอบอัตโนมัติเมื่อทอยครบห้าตา",
};

export default function Page() {
  return <SnakesGame />;
}
