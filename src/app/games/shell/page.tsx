import type { Metadata } from "next";
import { ShellGame } from "@/components/games/shell-game";

export const metadata: Metadata = {
  title: "ถ้วยสลับ",
  description: "ถ้วยสลับ หาลูกมุกใต้ถ้วยทองเหลือง เลือกถ้วยก่อนสลับ จ่ายสูงถึง 2.85 เท่า",
};

export default function Page() {
  return <ShellGame />;
}
