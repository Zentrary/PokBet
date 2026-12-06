import type { Metadata } from "next";
import { LotteryView } from "@/components/lottery-view";

export const metadata: Metadata = {
  title: "หวย",
  description: "หวย 6 ตัว ออกหลายรอบต่อวัน เวลาไทย — ซื้อสลากด้วยพอยต์ สุ่มเอง",
};

export default function LotteryPage() {
  return <LotteryView />;
}
