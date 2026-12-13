"use client";

import Image from "next/image";
import { Expand } from "lucide-react";
import { useState } from "react";
import { Modal } from "@/components/ui";
import { gameGuideVisuals } from "@/lib/game-guide-visuals";
import imageSizes from "@/lib/game-guide-image-sizes.json";

export function GameGuideWalkthrough({ id, title, th }: { id: string; title: string; th: boolean }) {
  const [expanded, setExpanded] = useState<number | null>(null);
  const steps = gameGuideVisuals[id] ?? [];
  const sizes = (imageSizes as Record<string, { width: number; height: number }[]>)[id] ?? [];
  const selected = expanded === null ? null : steps[expanded];
  return <section data-guide-walkthrough className="mt-8">
    <h2 className="font-display text-xl font-bold">{th ? "วิธีเล่นพร้อมภาพชี้ปุ่ม" : "Visual control walkthrough"}</h2>
    <p className="mt-2 text-xs leading-6 text-white/45">{th
      ? "ภาพหน้าจอจากโหมดทดลอง/ข้อมูลจำลอง · กรอบทองชี้ตำแหน่งที่อธิบาย · แตะภาพเพื่อขยาย ราคาและสถานะจริงให้ดูที่หน้าเกม"
      : "Captured from demo/fixture data. Gold outlines locate the controls. Tap to enlarge. Check the live game for current prices and availability."}</p>
    <ol className="mt-4 grid gap-5 md:grid-cols-2">
      {steps.map((step, i) => <li key={i} className="overflow-hidden rounded-2xl border border-white/10 bg-[#101218]">
        <button type="button" className="group relative block w-full cursor-zoom-in bg-black/20 text-left focus-visible:outline-2 focus-visible:outline-gold" onClick={() => setExpanded(i)} aria-label={th ? `ขยายภาพขั้นตอน ${i + 1}: ${step.title[0]}` : `Enlarge step ${i + 1}: ${step.title[1]}`}>
          <Image src={`/guides/${id}/step-${i + 1}.webp`} width={sizes[i]?.width ?? 560} height={sizes[i]?.height ?? 300} alt={`${title} · ${i + 1} · ${step.title[th ? 0 : 1]}`} className="h-auto w-full" sizes="(min-width: 768px) 480px, 100vw" />
          <span aria-hidden className="absolute bottom-2 right-2 rounded-lg bg-black/75 p-2 text-white/80"><Expand className="h-4 w-4" /></span>
        </button>
        <div className="p-4 sm:p-5">
          <h3 className="flex items-start gap-2.5 font-bold text-white"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold text-xs text-black">{i + 1}</span>{step.title[th ? 0 : 1]}</h3>
          <p className="mt-2 text-sm leading-7 text-white/65">{step.body[th ? 0 : 1]}</p>
        </div>
      </li>)}
    </ol>
    <Modal wide label={selected?.title[th ? 0 : 1]} open={selected !== null} onClose={() => setExpanded(null)}>
      {selected && expanded !== null && <div className="p-3 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3 pr-10">
          <h3 className="font-bold">{expanded + 1}. {selected.title[th ? 0 : 1]}</h3>

        </div>
        {/* audit-ignore: the screenshots are 560px wide on purpose so the detail stays readable;
            on a phone the player pans left/right instead of squinting at a shrunk image. */}
        <div className="overflow-x-auto rounded-xl bg-black/30">
          {/* audit-ignore: 560px min width keeps the screenshot readable; phones pan it */}
          <Image src={`/guides/${id}/step-${expanded + 1}.webp`} width={sizes[expanded]?.width ?? 560} height={sizes[expanded]?.height ?? 300} alt={selected.title[th ? 0 : 1]} className="h-auto min-w-[560px]" sizes="100vw" />
        </div>
        <p className="mt-3 text-sm leading-7 text-white/70">{selected.body[th ? 0 : 1]}</p>
      </div>}
    </Modal>
  </section>;
}
