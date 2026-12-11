import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SlotGate } from "@/components/slot-gate";
import { DemoSlotPlayer } from "@/components/games/demo-slots/demo-slot-player";
import { getDemoSlot } from "@/lib/demo-slots";

type Props = { params: Promise<{ gameId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { gameId } = await params;
  const game = getDemoSlot(gameId);
  if (!game) {
    return { title: "Demo slot · not found" };
  }
  return {
    title: `${game.name} · ${game.provider} · Demo Slot`,
    description: `ทดลองเล่น ${game.name} (${game.provider}) โหมดเดโมในหน้าเว็บ · Play ${game.name} by ${game.provider} in demo mode, in-site.`,
  };
}

export default async function DemoSlotGamePage({ params }: Props) {
  const { gameId } = await params;
  const game = getDemoSlot(gameId);
  if (!game) notFound();

  return (
    <SlotGate>
      <main>
        <DemoSlotPlayer key={game.id} game={game} />
      </main>
    </SlotGate>
  );
}
