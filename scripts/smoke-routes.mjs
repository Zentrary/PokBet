#!/usr/bin/env node
/**
 * Route smoke test.
 *
 * Walks every static route under src/app and, when given slugs, the dynamic pack and loot
 * box pages too, then reports anything that is not 200. Redirects are reported separately
 * because a 307 is usually intentional (the old /games/lootbox path redirects).
 *
 * Usage: node scripts/smoke-routes.mjs [baseUrl] [--packs slug1,slug2] [--boxes slug1]
 *   default baseUrl is http://127.0.0.1:3000
 */
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const args = process.argv.slice(2);
const base = args.find((a) => a.startsWith("http")) ?? "http://127.0.0.1:3000";
const packsArg = args.find((a) => a.startsWith("--packs="))?.split("=")[1] ?? "";
const boxesArg = args.find((a) => a.startsWith("--boxes="))?.split("=")[1] ?? "";

const APP = new URL("../src/app/", import.meta.url).pathname;

/** @param {string} dir @returns {string[]} */
function pages(dir) {
  /** @type {string[]} */
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...pages(full));
    else if (entry === "page.tsx") out.push(join(dir, entry));
  }
  return out;
}

const routes = pages(APP)
  .map((file) => "/" + relative(APP, file).replace(/\/?page\.tsx$/, ""))
  .filter((route) => !route.includes("["));

for (const slug of packsArg.split(",").filter(Boolean)) routes.push(`/packs/${slug}`);
for (const slug of boxesArg.split(",").filter(Boolean)) routes.push(`/games/lootbox/${slug}`);

const bad = [];
const redirected = [];

for (const route of routes) {
  let status = 0;
  try {
    const res = await fetch(base + (route === "/" ? "/" : route), { redirect: "manual" });
    status = res.status;
  } catch (error) {
    bad.push(`${route} — request failed: ${error.message}`);
    continue;
  }
  if (status === 200) continue;
  if (status >= 300 && status < 400) redirected.push(`${status} ${route}`);
  else bad.push(`${status} ${route}`);
}

console.log(`checked ${routes.length} routes on ${base}`);
if (redirected.length) {
  console.log("\nredirects (fine when intentional):");
  for (const line of redirected) console.log(`  ${line}`);
}
if (bad.length) {
  console.log("\nBROKEN:");
  for (const line of bad) console.log(`  ${line}`);
  process.exit(1);
}
console.log("\nall routes answered 200");
