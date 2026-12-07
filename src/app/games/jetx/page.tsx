import type { Metadata } from "next";
import { NewGamesCrash } from "@/components/games/new-games-crash";

export const metadata: Metadata = {
  title: "JetX",
  description: "เจ็ทเอ็กซ์ — ตัวคูณพุ่งขึ้นทีละขั้น ถอนก่อนเครื่องบินหายไป ใช้พอยต์ในการเล่น",
};

export default function Page() {
  return <NewGamesCrash game="jetx" />;
}
