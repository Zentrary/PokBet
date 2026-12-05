import type { Metadata } from "next";
import { VaultView } from "./vaultview";

export const metadata: Metadata = {
  title: "คลังการ์ดของฉัน",
  description: "การ์ดที่คุณเปิดได้ ขายคืน และขอรับการ์ดจริง",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <VaultView />;
}
