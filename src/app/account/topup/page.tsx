import type { Metadata } from "next";
import { TopupView } from "./topupview";

export const metadata: Metadata = {
  title: "เติมพอยต์",
  description: "เติมพอยต์ด้วย PromptPay หรือ TrueMoney Angpao",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <TopupView />;
}
