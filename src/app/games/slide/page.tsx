import type { Metadata } from "next";
import { SlideGame } from "@/components/games/slide-game";

export const metadata: Metadata = {
  title: "Carousel",
  description: "รางเลื่อนตัวคูณ ตั้งเป้าแล้วปล่อยให้รางเลื่อนหยุด ตัวคูณสูงขึ้นเมื่อเป้าสูงขึ้น",
};

export default function Page() {
  return <SlideGame />;
}
