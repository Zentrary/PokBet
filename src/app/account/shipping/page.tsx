import type { Metadata } from "next";
import { ShippingView } from "./shippingview";

export const metadata: Metadata = {
  title: "การจัดส่ง",
  description: "ขอรับการ์ดจริงและติดตามพัสดุ",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ShippingView />;
}
