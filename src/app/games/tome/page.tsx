import type { Metadata } from "next";
import { TomeGame } from "@/components/games/tome-game";

export const metadata: Metadata = {
  title: "Herbal Tome",
  description: "สล็อตคัมภีร์สมุนไพร ห้าวงล้อเส้นจ่ายยี่สิบ ตัวฮีลเลอร์เปิดฟรีสปินคูณสาม",
};

export default function Page() {
  return <TomeGame />;
}
