import type { Metadata } from "next";
import { PenaltyGame } from "@/components/games/penalty-game";

export const metadata: Metadata = {
  title: "ยิงจุดโทษ",
  description: "ยิงจุดโทษห้าลูก ผู้รักษาประตูพุ่งเซฟจริง ตัวคูณไต่บันไดสูงถึง 5.99 เท่า",
};

export default function Page() {
  return <PenaltyGame />;
}
