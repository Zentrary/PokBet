import type { Metadata } from "next";
import { SlideGame } from "@/components/games/slide-game";

export const metadata: Metadata = {
  title: "Slide",
  description: "การ์ดตัวคูณเลื่อนผ่าน ตั้งเป้า ชนะเมื่อหยุดที่หรือเกินเป้า ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <SlideGame />;
}
