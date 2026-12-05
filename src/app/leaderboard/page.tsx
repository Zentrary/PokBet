import type { Metadata } from "next";
import { LeaderboardView } from "./leaderboardview";

export const metadata: Metadata = {
  title: "กระดานผู้นำ",
  description: "อันดับสมาชิกตามมูลค่าคลัง จำนวนการ์ด ซีเคร็ต และซองที่เปิด",
};

export default function Page() {
  return <LeaderboardView />;
}
