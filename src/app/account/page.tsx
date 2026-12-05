import type { Metadata } from "next";
import { WalletView } from "./walletview";

export const metadata: Metadata = {
  title: "กระเป๋าพอยต์",
  description: "กระเป๋าพอยต์ของคุณ",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <WalletView />;
}
