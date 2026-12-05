import type { Metadata } from "next";
import { WithdrawView } from "./withdrawview";

export const metadata: Metadata = {
  title: "ถอนเงิน",
  description: "ถอนเงินจากพอยต์",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <WithdrawView />;
}
