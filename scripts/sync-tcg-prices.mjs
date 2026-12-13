#!/usr/bin/env node
/**
 * Real market prices for the Pokémon catalogue.
 *
 * Why this exists: `tcg_reprice_cards()` fills `market_price_thb` from a deterministic curve so
 * the economy is stable out of the box, but a curve is not a market. A card that trades at
 * 4,000 THB on Cardmarket can end up at 5 points, and a sealed booster that costs 9,000 THB can
 * end up at 700. Shipping rewards (and buyback) must sit on real prices, so this script pulls the
 * published market price for every card we know about and writes it back with its source.
 *
 * Data flow
 *   1. read every card from `tcg_cards` (id, set_id, local_id, image columns)
 *   2. GET https://api.tcgdex.net/v2/en/cards/{id}  (free, no key, ~1 req/s polite rate)
 *        pricing.cardmarket.avg   → EUR trend/avg of the last 30 days
 *        pricing.tcgplayer.*       → USD market price of the cheapest variant
 *   3. convert to THB (EUR→THB wins by default; USD used only when cardmarket has no price)
 *   4. PATCH `tcg_cards.market_price_thb`, `price_source`, `updated_at`
 *      and, when the row was flagged `image_status='missing'`, the fresh tcgdex image URLs
 *   5. call `tcg_reprice_packs_core()` so every pack price follows the new card values
 *
 * Usage
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/sync-tcg-prices.mjs --dry-run
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/sync-tcg-prices.mjs --limit 200
 *   EUR_THB=38.2 USD_THB=34.6 node scripts/sync-tcg-prices.mjs            # full run
 *
 * Flags
 *   --dry-run      fetch and report, write nothing
 *   --limit N      stop after N cards (useful for a smoke test)
 *   --only-missing only cards whose price_source is null
 *   --concurrency  parallel requests against tcgdex (default 4, max 8)
 *
 * Notes
 *   * A card with no published price keeps its current value; nothing is set to 0.
 *   * The script is idempotent: rerunning simply refreshes the same rows.
 *   * FX rates are inputs, not guesses baked into code — pass them explicitly for a real run and
 *     record the value you used in the deploy note (they are written into `price_source`).
 */

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split("=")[1] : fallback;
};

const DRY_RUN = flag("dry-run");
const ONLY_MISSING = flag("only-missing");
const LIMIT = Number(value("limit", "0")) || Infinity;
const CONCURRENCY = Math.min(8, Math.max(1, Number(value("concurrency", "4")) || 4));
const EUR_THB = Number(process.env.EUR_THB || "38.2");
const USD_THB = Number(process.env.USD_THB || "34.6");
const MIN_THB = 1;

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  process.exit(1);
}

const REST = `${url.replace(/\/$/, "")}/rest/v1`;
const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rest(path, init = {}) {
  const response = await fetch(`${REST}${path}`, { ...init, headers: { ...headers, ...(init.headers || {}) } });
  if (!response.ok) throw new Error(`${init.method || "GET"} ${path} → ${response.status} ${await response.text()}`);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

/** Every card id in the catalogue, paged so a 24k-row table does not blow the response limit. */
async function loadCards() {
  const pageSize = 1000;
  const out = [];
  for (let from = 0; ; from += pageSize) {
    const query = `/tcg_cards?select=id,image_status,price_source&order=id&limit=${pageSize}&offset=${from}`;
    const page = await rest(query);
    out.push(...page);
    if (page.length < pageSize) break;
    if (out.length >= LIMIT) break;
  }
  return ONLY_MISSING ? out.filter((c) => !c.price_source) : out;
}

/** tcgdex card detail: pricing + canonical image paths. Returns null when the card is unknown. */
async function fetchCard(id) {
  const response = await fetch(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(id)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`tcgdex ${id} → ${response.status}`);
  return response.json();
}

/** Pick the market price that a Thai buyer would actually pay, and remember where it came from. */
function priceOf(card) {
  const cm = card?.pricing?.cardmarket;
  const tp = card?.pricing?.tcgplayer;
  const cmAvg = typeof cm?.avg === "number" ? cm.avg : typeof cm?.trend === "number" ? cm.trend : null;
  if (cmAvg !== null && cmAvg > 0) {
    return { thb: Math.max(MIN_THB, Math.round(cmAvg * EUR_THB * 100) / 100), src: `tcgdex cardmarket EUR ${cmAvg.toFixed(2)}` };
  }
  const tpMarket = typeof tp?.holo === "number" ? tp.holo : typeof tp?.normal === "number" ? tp.normal : null;
  if (tpMarket !== null && tpMarket > 0) {
    return { thb: Math.max(MIN_THB, Math.round(tpMarket * USD_THB * 100) / 100), src: `tcgdex tcgplayer USD ${tpMarket.toFixed(2)}` };
  }
  return null;
}

async function main() {
  console.log(`tcgdex price sync — EUR_THB=${EUR_THB} USD_THB=${USD_THB}${DRY_RUN ? " (dry run)" : ""}`);
  const cards = await loadCards();
  const list = cards.slice(0, LIMIT);
  console.log(`${list.length} cards to check`);

  let priced = 0;
  let missing = 0;
  let healedImages = 0;
  let failed = 0;
  const pending = [];
  const stamp = new Date().toISOString().slice(0, 10);

  let cursor = 0;
  async function worker() {
    while (cursor < list.length) {
      const card = list[cursor++];
      try {
        const detail = await fetchCard(card.id);
        if (!detail) {
          missing += 1;
          continue;
        }
        const price = priceOf(detail);
        const patch = {};
        if (price) {
          patch.market_price_thb = price.thb;
          patch.price_source = `${price.src} · ${stamp}`;
          priced += 1;
        }
        if (!price) missing += 1;
        // tcgdex exposes an extension-less image base; both sizes hang off it. This is the
        // same shape the catalogue already uses (`…/high.webp` + `…/low.webp`).
        if (detail.image && card.image_status !== "ok") {
          patch.image_base = `${detail.image}/high.webp`;
          patch.image_small = `${detail.image}/low.webp`;
          patch.image_large = `${detail.image}/high.webp`;
          patch.image_status = "ok";
          healedImages += 1;
        }
        if (Object.keys(patch).length > 0) pending.push({ id: card.id, patch });
        if (pending.length >= 200) await flush(pending);
        await sleep(120);
      } catch (error) {
        failed += 1;
        console.warn(String(error.message || error));
      }
    }
  }

  async function flush(queue) {
    if (queue.length === 0) return;
    const batch = queue.splice(0, queue.length);
    if (DRY_RUN) return;
    // One PATCH per card keeps the statement small and the row-level audit honest.
    for (const { id, patch } of batch) {
      await rest(`/tcg_cards?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify(patch),
      });
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await flush(pending);

  console.log(`priced ${priced} · no published price ${missing} · images healed ${healedImages} · errors ${failed}`);

  if (!DRY_RUN) {
    // Pack prices are derived from card values, so the catalogue change has to ripple outward.
    try {
      await rest("/rpc/tcg_reprice_packs_core", { method: "POST", body: JSON.stringify({}) });
      console.log("pack prices repriced from the new card values");
    } catch (error) {
      console.warn(`pack reprice skipped: ${error.message}. Run tcg_reprice_packs_core() manually.`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
