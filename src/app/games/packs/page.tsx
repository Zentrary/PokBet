import type { Metadata } from "next";
import { PacksGame } from "@/components/games/packs-game";

export const metadata: Metadata = {
  title: "Packs",
  description: "เปิดซอง 5 ใบ มูลค่ารวมจากการ์ดทั้งซอง มีการ์ดระดับในตำนานและสเตค ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <PacksGame />;
}
