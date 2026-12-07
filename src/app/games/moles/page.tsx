import type { Metadata } from "next";
import { MolesGame } from "@/components/games/moles-game";

export const metadata: Metadata = {
  title: "Moles",
  description: "เจาะ 7 หลุม มีตุ่น 1–6 ตัว เก็บหลุมปลอดภัยให้ครบ ตัวคูณไต่ขึ้นตามจำนวนหลุมที่รอด ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <MolesGame />;
}
