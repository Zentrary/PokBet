import type { Metadata } from "next";
import { DragonTowerGame } from "@/components/games/dragontower-game";

export const metadata: Metadata = {
  title: "Dragon Tower",
  description: "ไต่หอคอย 9 ชั้น หลบกะโหลก เก็บไข่มังกร 5 ระดับความยาก ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <DragonTowerGame />;
}
