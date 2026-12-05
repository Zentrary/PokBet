import type { Metadata } from "next";
import { LegalView } from "./legalview";

export const metadata: Metadata = {
  title: "กติกาและนโยบาย",
  description: "ข้อกำหนดการใช้งาน พอยต์ การเปิดซอง การขายคืนและการจัดส่ง",
};

export default function Page() {
  return <LegalView />;
}
