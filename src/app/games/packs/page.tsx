import type { Metadata } from "next";
import { PacksGame } from "@/components/games/packs-game";

export const metadata: Metadata = {
  title: "Card Packs",
  description: "เปิดซองการ์ดห้าใบ ผลรวมตัวคูณคือเงินรางวัล มีการ์ดสเตคจ่ายหมื่นเท่า และการ์ดในตำนาน",
};

export default function Page() {
  return <PacksGame />;
}
