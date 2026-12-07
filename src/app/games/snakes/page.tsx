import type { Metadata } from "next";
import { SnakesGame } from "@/components/games/snakes-game";

export const metadata: Metadata = {
  title: "Snakes & Ladders",
  description: "กระดานงูบันไดวงแหวน 11 ช่อง ทอยสองลูกเต๋าเดินหลบงู สะสมตัวคูณห้าตา ห้าระดับความยาก เก็บกำไรได้ทุกตา",
};

export default function Page() {
  return <SnakesGame />;
}
