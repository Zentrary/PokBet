import type { Metadata } from "next";
import { NewGamesCrash } from "@/components/games/new-games-crash";

export const metadata: Metadata = {
  title: "Pump",
  description: "พัมพ์ — สูบลูกโป่งให้ตัวคูณโตถึง 100× ถอนก่อนมันแตก ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <NewGamesCrash game="pump" />;
}
