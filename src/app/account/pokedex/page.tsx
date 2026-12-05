import type { Metadata } from "next";
import { CollectionBookView } from "./collectionbookview";

export const metadata: Metadata = {
  title: "ความคืบหน้าคอลเลกชัน",
  description: "สะสมชุดไหนไปกี่ %",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <CollectionBookView />;
}
