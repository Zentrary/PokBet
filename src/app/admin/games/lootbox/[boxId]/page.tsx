import { redirect } from "next/navigation";

export default async function LegacyBox({ params }: { params: Promise<{ boxId: string }> }) {
  const { boxId } = await params;
  redirect(`/admin/lootbox/${encodeURIComponent(boxId)}`);
}
