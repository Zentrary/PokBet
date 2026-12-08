import type { Metadata } from "next";
import { MolesGame } from "@/components/games/moles-game";

export const metadata: Metadata = {
  title: "Whack-a-Mole",
  description: "ทุบตุ่น 10 หลุมเรียงเป็นวง มีตุ่นซ่อน 1-6 ตัว ทุบโดนตุ่นตัวคูณขึ้น ทุบหลุมว่างจบรอบ เก็บกำไรได้ทุกเมื่อ",
};

export default function Page() {
  return <MolesGame />;
}
