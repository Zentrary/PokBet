import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every RPC the browser calls must exist in the live database.
 *
 * This is the check that was missing when five games shipped against functions that had never
 * been created in production: the client compiled, the RPC name only lived in a string, and
 * nothing compared the two sides.
 *
 * `supabase/live-functions.txt` is a snapshot of every public.tcg_* function in the PokBet
 * project; regenerate it (the SQL is at the top of that file) after applying migrations. A name
 * called from src/ but missing from the snapshot is either a typo or a migration that has not
 * been applied — both of them break real players while demo mode keeps working.
 */

const ROOT = process.cwd();

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const info = statSync(full);
    if (info.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function calledRpcs(): Map<string, string[]> {
  const calls = new Map<string, string[]>();
  for (const file of walk(join(ROOT, "src"))) {
    if (!/\.(ts|tsx)$/.test(file)) continue;
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/\.rpc\(\s*"([a-z0-9_]+)"/g)) {
      const name = match[1];
      const where = calls.get(name) ?? [];
      where.push(file.replace(`${ROOT}/`, ""));
      calls.set(name, where);
    }
  }
  return calls;
}

function liveRpcs(): Set<string> {
  const text = readFileSync(join(ROOT, "supabase", "live-functions.txt"), "utf8");
  const names = new Set<string>();
  for (const line of text.split("\n")) {
    const name = line.trim();
    if (!name || name.startsWith("#")) continue;
    names.add(name.toLowerCase());
  }
  return names;
}

describe("RPC coverage", () => {
  const calls = calledRpcs();
  const live = liveRpcs();

  it("finds the RPC calls at all (the audit must not silently pass on zero)", () => {
    expect(calls.size).toBeGreaterThan(100);
    expect(live.size).toBeGreaterThan(100);
  });

  it("finds every called RPC in the live database snapshot", () => {
    const missing = [...calls.entries()]
      .filter(([name]) => !live.has(name.toLowerCase()))
      .map(([name, where]) => `${name} — called from ${where.slice(0, 3).join(", ")}`)
      .sort();
    expect(missing).toEqual([]);
  });
});
