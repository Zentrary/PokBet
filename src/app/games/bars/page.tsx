import type { Metadata } from "next";
import { BarsGame } from "@/components/games/bars-game";

export const metadata: Metadata = {
  title: "Bars",
  description: "กริด 5×6 เลือก 1–5 แท่ง ความสูงของแท่งกำหนดตัวคูณ รวมทุกแท่งที่เลือก ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <BarsGame />;
}
