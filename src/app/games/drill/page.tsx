import type { Metadata } from "next";
import { DrillGame } from "@/components/games/drill-game";

export const metadata: Metadata = {
  title: "Drill Rig",
  description: "แท่นเจาะสามดอก ตั้งเป้าความลึก ดอกที่ถึงเป้าจ่ายตามเป้าที่ตั้ง ผลตอบแทนคงที่ 98% ทุกเป้า",
};

export default function Page() {
  return <DrillGame />;
}
