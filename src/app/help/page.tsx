import type { Metadata } from "next";
import { HelpView } from "./helpview";

export const metadata: Metadata = {
  title: "ศูนย์ช่วยเหลือ",
  description: "คำถามที่พบบ่อย: เติมพอยต์ เปิดซอง ขายคืน และขอรับการ์ดจริง",
};

export default function Page() {
  return <HelpView />;
}
