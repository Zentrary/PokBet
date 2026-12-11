import type { Metadata } from "next";
import { TomeGame } from "@/components/games/tome-game";

export const metadata: Metadata = {
  title: "Herbal Tome",
  description: "สล็อตคัมภีร์สมุนไพร ห้าวงล้อ 20 เส้นจ่าย ฮีลเลอร์ 3 ตัวขึ้นไปเปิดฟรีสปิน 8 ตา",
};

export default function Page() {
  return <TomeGame />;
}
