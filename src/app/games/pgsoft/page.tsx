import type { Metadata } from "next";
import { SlotGate } from "@/components/slot-gate";
import { PgsoftLobby } from "@/components/games/pgsoft/pgsoft-lobby";

export const metadata: Metadata = {
  title: "คลังเกมผู้ให้บริการ · Provider Games",
  description:
    "คลังเกมสล็อตจากผู้ให้บริการผ่านสัญญา Seamless Wallet — ทดลองเล่นฟรีหรือเล่นด้วยพอยต์กระเป๋าเว็บ เกมทั้งหมดโหลดจากเซิร์ฟเวอร์ของผู้ให้บริการ · Provider-served slot lobby with demo and site-wallet play.",
};

export default function PgsoftPage() {
  return (
    <SlotGate>
      <main>
        <PgsoftLobby />
      </main>
    </SlotGate>
  );
}
