import type { Metadata } from "next";
import { BarsGame } from "@/components/games/bars-game";

export const metadata: Metadata = {
  title: "Bar Gauge",
  description: "กริดแท่งไม้ห้าแถวหกแท่ง เลือกได้หนึ่งถึงห้าแท่ง ความสูงของแท่งคือตัวคูณที่ได้รับ",
};

export default function Page() {
  return <BarsGame />;
}
