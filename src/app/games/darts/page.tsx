import type { Metadata } from "next";
import { DartsGame } from "@/components/games/darts-game";

export const metadata: Metadata = {
  title: "Darts",
  description: "กระดานลูกดอกซิสซัลหกวง สี่ระดับความยาก วงในสุดจ่ายสูงสุด ปาให้ถึงเป้าที่ตั้งไว้",
};

export default function Page() {
  return <DartsGame />;
}
