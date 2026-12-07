import type { Metadata } from "next";
import { LootboxHall } from "@/components/lootbox-hall";
import { getLiveBoxes } from "@/lib/server-data";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "กล่องสุ่ม",
  description:
    "รวมกล่องสุ่มทุกกล่องไว้ที่เดียว เลือกกล่อง เปิดด้วยพอยต์ ลุ้นไอเทมระดับตำนาน แล้วแลกคืนเป็นพอยต์ได้ทันที",
  alternates: { canonical: "/lootbox" },
  openGraph: {
    type: "website",
    title: "TCGBet | กล่องสุ่ม",
    description:
      "รวมกล่องสุ่มทุกกล่องไว้ที่เดียว เลือกกล่อง เปิดด้วยพอยต์ ลุ้นไอเทมระดับตำนาน แล้วแลกคืนเป็นพอยต์ได้ทันที",
    url: "/lootbox",
  },
};

export default async function LootboxPage() {
  // Fetched on the server so the first paint already carries the real boxes —
  // the old /games/lootbox route was a client redirect that flashed empty.
  const boxes = await getLiveBoxes();
  return <LootboxHall initialBoxes={boxes} />;
}
