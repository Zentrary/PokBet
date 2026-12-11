import type { Metadata } from "next";
import { ShellGame } from "@/components/games/shell-game";

export const metadata: Metadata = {
  title: "ถ้วยสลับ",
  description: "ถ้วยสลับ วางเดิมพันก่อน ดูถ้วยเปิดโชว์ลูกบอลสีแดง ปิดแล้วสลับเร็ว แล้วค่อยเลือกถ้วย จ่ายสูงถึง 2.85 เท่า",
};

export default function Page() {
  return <ShellGame />;
}
