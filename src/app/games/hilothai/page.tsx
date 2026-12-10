import type { Metadata } from "next";
import { HiLoThaiGame } from "@/components/games/hilothai-game";

export const metadata: Metadata = {
  title: "ไฮโลไทย",
  description: "ไฮโลไทย เสื่อสาน ถ้วยมะพร้าว ลูกเต๋าสามลูก เดิมพันต่ำสูง คี่คู่ หน้าเดียว และแต้มรวม",
};

export default function Page() {
  return <HiLoThaiGame />;
}
