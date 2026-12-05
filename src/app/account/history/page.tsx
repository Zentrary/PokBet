import type { Metadata } from "next";
import { HistoryView } from "./historyview";

export const metadata: Metadata = {
  title: "ประวัติพอยต์",
  description: "ประวัติพอยต์ทั้งหมด",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <HistoryView />;
}
