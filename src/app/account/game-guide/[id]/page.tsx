import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideDetailView } from "./guidedetailview";
import { guideEntryById } from "@/lib/game-guide";

export const revalidate = 300;

type Props = { params: Promise<{ id: string }> };

/**
 * Detailed per-game guide — the cover page (/account/game-guide) links here. Resolving the slug
 * on the server lets the tab and the link preview carry the game's own name, the client then
 * keeps `document.title` in sync while the player switches language.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const entry = guideEntryById(id);
  if (!entry) return { title: "คู่มือเกม" };
  return {
    title: `คู่มือเกม · ${entry.title}`,
    description: entry.summary[0],
    alternates: { canonical: `/account/game-guide/${entry.id}` },
    robots: { index: false, follow: false },
  };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const entry = guideEntryById(id);
  if (!entry) notFound();
  return <GuideDetailView entry={entry} />;
}
