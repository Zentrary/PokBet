import type { Metadata } from "next";
import { FpcGame } from "@/components/games/fpc-game";

export const metadata: Metadata = {
  title: "น้ำเต้า ปู ปลา",
  description: "น้ำเต้า ปู ปลา ลูกเต๋าสามลูกใต้ฝาทองเหลือง วางชิปได้ทุกหน้า จ่ายตามจำนวนลูกที่ออก",
};

export default function Page() {
  return <FpcGame />;
}
