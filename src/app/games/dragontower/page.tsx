import type { Metadata } from "next";
import { DragonTowerGame } from "@/components/games/dragontower-game";

export const metadata: Metadata = {
  title: "Dragon's Nest",
  description: "รังมังกรห้าตะกร้าไข่ เก็บทีละฟองหลบกะโหลก ตัวคูณไต่ทุกชั้น เก็บหรือไปต่อได้ทุกจุด",
};

export default function Page() {
  return <DragonTowerGame />;
}
