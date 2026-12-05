import type { Metadata } from "next";
import { RegisterView } from "./registerview";

export const metadata: Metadata = {
  title: "สมัครสมาชิก",
  description: "สร้างบัญชี TCGBet ฟรี แล้วเริ่มเปิดซองคาร์ดโปเกมอน",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <RegisterView />;
}
