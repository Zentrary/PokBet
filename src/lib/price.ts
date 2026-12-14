/**
 * Provenance of the prices shown to players.
 *
 * Every catalogue card in this shop carries a `market_price_thb`, but only the cards the
 * nightly sync could actually read from tcgdex carry a *real* price — the rest still hold
 * a curve placeholder from the seed. A placeholder must never be presented as a market
 * value, so anything that prints "มูลค่าตลาด / ฿" has to ask this module first.
 *
 * The tag written by `tcg_price_sync_apply` is `tcgdex market YYYY-MM-DD`; the same sync
 * writes `tcgdex unavailable YYYY-MM-DD` when the source has no price at all.
 *
 * Two other tags are just as real: `referee YYYY-MM-DD` (the second source agreed on a number and
 * we adopted it) and `manual YYYY-MM-DD` (a human set it). All three mirror the SQL helper
 * `tcg_price_is_live()`; if one side learns a new tag, the other has to learn it too.
 */

export const LIVE_PRICE_SOURCE = "tcgdex market";
export const REFEREE_PRICE_SOURCE = "referee";
export const MANUAL_PRICE_SOURCE = "manual";

const LIVE_PREFIXES = [LIVE_PRICE_SOURCE, REFEREE_PRICE_SOURCE, MANUAL_PRICE_SOURCE];

/** True for a price a source or a human actually stands behind. */
export function isLivePrice(source: string | null | undefined): boolean {
  if (typeof source !== "string") return false;
  return LIVE_PREFIXES.some((prefix) => source.startsWith(prefix));
}

/** True when the source answered but has no market price for the card. */
export function isUnpricedAtSource(source: string | null | undefined): boolean {
  return typeof source === "string" && source.startsWith("tcgdex unavailable");
}

/**
 * The market value of a card, or 0 when the number is only a placeholder.
 * Use this instead of `card.market_price_thb ?? 0` before summing or printing.
 */
export function liveValue(source: string | null | undefined, price: number | null | undefined): number {
  if (!isLivePrice(source)) return 0;
  const value = Number(price ?? 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** `฿1,234` — rounded, Thai baht, no decimals (card prices are never shown to satang). */
export function formatBaht(value: number | null | undefined): string {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount)) return "฿0";
  return `฿${Math.round(amount).toLocaleString("en-US")}`;
}
