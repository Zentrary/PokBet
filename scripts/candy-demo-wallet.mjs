#!/usr/bin/env node
/**
 * Candy Wonderland — demo wallet sidecar.
 *
 * The page is a standalone demo cabinet: it keeps its own play-money balance in localStorage and
 * never touches the Supabase ledger. That is deliberate — the game module must be runnable in a
 * brand-new Next.js project with no database. This script exists so the RTP harness, CI and any
 * future server-authoritative deployment can reuse the exact same paytable constants.
 *
 *   node scripts/candy-demo-wallet.mjs --bet=2 --spins=1000
 *
 * It prints the ledger summary a real wallet would produce (debits, credits, net) by driving the
 * TypeScript engine through tsx. It is intentionally tiny: the maths lives in one place only.
 */

import { spawnSync } from "node:child_process";

const args = process.argv.slice(2).reduce((acc, arg) => {
  const [key, value] = arg.replace(/^--/, "").split("=");
  acc[key] = value ?? "true";
  return acc;
}, {});

const bet = Number(args.bet ?? 2);
const spins = Math.max(1, Number(args.spins ?? 1000));

const script = `
import { runtimeConfig } from "./src/features/candy-wonder/lib/math-model";
import { spinRound } from "./src/features/candy-wonder/lib/tumble-logic";
let seed = 123456789;
const rng = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const config = runtimeConfig("standard", false, 1);
let balance = 10000, staked = 0, won = 0;
for (let i = 0; i < ${spins}; i += 1) {
  if (balance < ${bet}) { console.log("insufficient funds at spin " + i); break; }
  balance -= ${bet};
  staked += ${bet};
  const result = spinRound({ bet: ${bet}, config, rolls: [rng(), rng(), rng(), rng()], seed: i });
  balance += result.totalWin;
  won += result.totalWin;
}
console.log(JSON.stringify({ spins: ${spins}, bet: ${bet}, staked, won: Math.round(won * 100) / 100, balance: Math.round(balance * 100) / 100, rtp: Math.round((won / staked) * 10000) / 100 }, null, 2));
`;

const result = spawnSync("npx", ["tsx", "--eval", script], { encoding: "utf8" });
process.stdout.write(result.stdout ?? "");
process.stderr.write(result.stderr ?? "");
process.exitCode = result.status ?? 0;
