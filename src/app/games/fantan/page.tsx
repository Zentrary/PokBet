import type { Metadata } from "next";
import { NewCasinoGame } from "@/components/games/new-casino-game";
export const metadata: Metadata = { title: "Fan Tan", description: "เดิมพันทายเศษลูกปัด 1–4" };
export default function Page() { return <NewCasinoGame game="fantan" />; }
