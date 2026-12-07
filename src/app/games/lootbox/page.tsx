import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "กล่องสุ่ม",
  robots: { index: false, follow: true },
};

/**
 * The loot box hall moved to /lootbox so the boxes sit next to the packs in the
 * main nav instead of inside the card-game lobby. Old bookmarks, links and the
 * `/games/lootbox` entry in the admin registry still land somewhere useful.
 */
export default function Page() {
  redirect("/lootbox");
}
