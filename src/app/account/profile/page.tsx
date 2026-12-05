import type { Metadata } from "next";
import { ProfileView } from "./profileview";

export const metadata: Metadata = {
  title: "โปรไฟล์ของฉัน",
  description: "โปรไฟล์และการตั้งค่าส่วนตัว",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ProfileView />;
}
