import type { Metadata } from "next";
import { LoginView } from "./loginview";

export const metadata: Metadata = {
  title: "เข้าสู่ระบบ",
  description: "เข้าสู่ระบบ TCGBet เพื่อเลือกซอง เก็บการ์ด และจัดการคลังของคุณ",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <LoginView />;
}
