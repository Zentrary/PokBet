import type { Metadata } from "next";
import { GameGuideView } from "./gameguideview";

export const metadata: Metadata = {
  title: "คู่มือเกม",
  description: "วิธีเล่นเบื้องต้นของเกมทั้งหมด",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <GameGuideView />;
}
