import type { Metadata } from "next";
import { GamesHub } from "@/components/games-hub";

export const metadata: Metadata = {
  title: "Games",
  description: "43 arcade, casino and card games — provably fair, playable in demo or for points.",
};

export default function GamesPage() {
  return (
    <>
      {/* the featured banner is the LCP element on this route: fetch it with the document */}
      <link rel="preload" as="image" href="/games/chicken.jpg" fetchPriority="high" />
      <GamesHub />
    </>
  );
}
