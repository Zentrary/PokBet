import type { Metadata } from "next";
import { CrapsGame } from "@/components/games/craps-game";

export const metadata: Metadata = {
  title: "แครปส์",
  description: "แครปส์ ทอยลูกเต๋าสองลูก เดิมพัน pass line, don't pass, field และช่องพิเศษ พร้อมพัคแต้มเป้า",
};

export default function Page() {
  return <CrapsGame />;
}
