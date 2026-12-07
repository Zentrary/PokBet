import type { Metadata } from "next";
import { RpsGame } from "@/components/games/rps-game";

export const metadata: Metadata = {
  title: "RPS Chain",
  description: "เป่ายิ้งฉุบต่อเนื่อง ชนะต่อกันสะสมตัวคูณ เสมอผลัก แพ้จบ เก็บได้ทุกตา สูงสุดยี่สิบตา",
};

export default function Page() {
  return <RpsGame />;
}
