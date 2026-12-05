import { redirect } from "next/navigation";

/** Lottery settings moved to /admin/lottery (Round 90) — keep the old route working. */
export default function AdminGamesLotteryRedirect() {
  redirect("/admin/lottery");
}
