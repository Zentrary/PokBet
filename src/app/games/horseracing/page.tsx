import type { Metadata } from "next";
import { NewCasinoGame } from "@/components/games/new-casino-game";
export const metadata: Metadata = { title: "Simulated Horse Racing", description: "แข่งม้าจำลองเดิมพันพอยต์" };
export default function Page() { return <NewCasinoGame game="horse" />; }
