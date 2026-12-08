import { COINS, amount, type Bet, type RecordEntry } from "./aztec";
export function betChoices(real = false, max = 180): Bet[] {
  return COINS.flatMap((coin) =>
    Array.from({ length: 10 }, (_, i) => ({ coin, level: i + 1 })),
  )
    .filter((b) => !real || (Number.isInteger(amount(b)) && amount(b) <= max))
    .sort((a, b) => amount(a) - amount(b));
}
export function betForTotal(total: number, current: Bet, choices: Bet[]): Bet {
  return (
    choices
      .filter((b) => amount(b) === total)
      .sort(
        (a, b) =>
          Number(b.coin === current.coin) - Number(a.coin === current.coin) ||
          Math.abs(a.level - current.level) - Math.abs(b.level - current.level),
      )[0] ?? current
  );
}
export const bangkokDay = (at: string | number = Date.now()) =>
  new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
export type HistoryRange = "today" | "week" | "custom";
export function historyView(
  records: RecordEntry[],
  range: HistoryRange,
  from: string,
  to: string,
  now = Date.now(),
) {
  const day = bangkokDay(now);
  const end = Date.parse(`${range === "custom" ? to : day}T23:59:59.999+07:00`);
  const start =
    range === "custom"
      ? Date.parse(`${from}T00:00:00+07:00`)
      : Date.parse(`${day}T00:00:00+07:00`) -
        (range === "week" ? 6 * 86400000 : 0);
  const valid = Number.isFinite(start) && Number.isFinite(end) && start <= end;
  const rows = valid
    ? records.filter((r) => {
        const at = Date.parse(r.at);
        return at >= start && at <= end;
      })
    : [];
  return {
    valid,
    rows,
    cost: rows.reduce((n, r) => n + r.cost, 0),
    profit: rows.reduce((n, r) => n + r.payout - r.cost, 0),
  };
}
