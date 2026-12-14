import type { Metadata } from "next";
import { NewCasinoGame } from "@/components/games/new-casino-game";
export const metadata: Metadata = { title: "Fan Tan", description: "กำถั่ว — ทายเศษถั่วที่เหลือจากการนับครั้งละ 4 เม็ด" };
export default function Page() { return <NewCasinoGame game="fantan" />; }
