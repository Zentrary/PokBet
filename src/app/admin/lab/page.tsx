"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Beaker, Check, ExternalLink, Loader2, PlayCircle, Rocket, Square, Undo2 } from "lucide-react";
import { GAMES } from "@/components/admin/games-registry";
import { usePageTitle } from "@/components/page-title";
import { useAuth, useToast } from "@/components/providers";
import { Badge, Button, Card, Input, Skeleton } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { games as lobbyGames } from "@/lib/games";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

/**
 * Admin → สนามทดสอบ (test arena).
 *
 * The owner's rule: nothing reaches players until it has been played and signed off in the back
 * office. A game enters this page disabled, gets a checklist (plays through, pays out correctly,
 * works on a phone, no broken artwork), and only when all four are ticked does the publish button
 * unlock — it flips the game's own `*_enabled` setting and marks the row live. "ถอดออก" does the
 * reverse in one click, so a game that turns out to be broken disappears from the lobby without a
 * deploy.
 *
 * State lives in `tcg_game_lab` (admin-only), so the checklist and the reason a game was held back
 * are kept in one place instead of in a chat thread.
 */

type LabRow = {
  game_id: string;
  game_name: string;
  status: "testing" | "approved" | "live" | "pulled";
  checks: { playable?: boolean; money?: boolean; mobile?: boolean; art?: boolean };
  note: string | null;
  tested_at: string | null;
  published_at: string | null;
};

const CHECKS: { key: keyof LabRow["checks"]; th: string; en: string; hint: string }[] = [
  { key: "playable", th: "เล่นจบรอบได้จริง", en: "Plays a full round", hint: "เดิมพัน–สุ่มผล–จ่ายเงิน ครบวงจร" },
  { key: "money", th: "ยอดจ่ายตรงกับที่ประกาศ", en: "Payout matches the stated odds", hint: "ตัวคูณ/แต้มที่ได้ ตรงกับหน้าคู่มือ" },
  { key: "mobile", th: "ใช้บนมือถือได้", en: "Works on a phone", hint: "ปุ่มกดถึง ไม่ล้นจอ ไม่ต้องซูม" },
  { key: "art", th: "รูปและข้อความครบ", en: "Artwork and copy complete", hint: "ไม่มีรูปแตก ไม่มีคำอังกฤษค้างในโหมดไทย" },
];

const NOT_A_GAME = new Set(["buyback"]);

const STATUS_STYLE: Record<LabRow["status"], string> = {
  testing: "border-amber-400/30 bg-amber-500/[0.10] text-amber-200",
  approved: "border-cyan-400/30 bg-cyan-500/[0.10] text-cyan-200",
  live: "border-[#33ff88]/30 bg-[#33ff88]/[0.10] text-[#8dffb8]",
  pulled: "border-white/[0.12] bg-white/[0.04] text-white/50",
};

export default function AdminTestArena() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  usePageTitle(th ? "สนามทดสอบ" : "Test arena");

  const [lab, setLab] = useState<Record<string, LabRow>>({});
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<"held" | "all">("held");
  const [pick, setPick] = useState("");

  /**
   * Every game the back office can switch on belongs here — including the loot-box shelf, which
   * used to be filtered out and could therefore never be tested or pulled from this page.
   * `buyback` is the one exception: it is a vault fee, not a game, so it has no enable flag to
   * flip and a "pull" button on it would silently change what a card sells back for.
   */
  const games = useMemo(() => GAMES.filter((game) => !NOT_A_GAME.has(game.id)), []);
  const enabledKeys = useMemo(
    () => games.map((game) => game.keys.find((key) => key.endsWith("_enabled"))).filter(Boolean) as string[],
    [games],
  );

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [labRes, setRes] = await Promise.all([
        supabase.from("tcg_game_lab").select("game_id,game_name,status,checks,note,tested_at,published_at"),
        supabase.from("tcg_settings").select("key,value").in("key", enabledKeys),
      ]);
      if (!alive) return;
      if (labRes.error) push(labRes.error.message, "error");
      if (setRes.error) push(setRes.error.message, "error");
      const map: Record<string, LabRow> = {};
      ((labRes.data as LabRow[] | null) ?? []).forEach((row) => {
        map[row.game_id] = { ...row, checks: row.checks ?? {} };
      });
      const flags: Record<string, boolean> = {};
      ((setRes.data as { key: string; value: unknown }[] | null) ?? []).forEach((row) => {
        flags[row.key] = row.value === true || String(row.value) === "1" || String(row.value) === "true";
      });
      setLab(map);
      setEnabled(flags);
      setLoading(false);
    };
    void load();
    return () => {
      alive = false;
    };
  }, [enabledKeys, push]);

  const rowFor = (id: string): LabRow => lab[id] ?? {
    game_id: id,
    game_name: "",
    status: "testing",
    checks: {},
    note: null,
    tested_at: null,
    published_at: null,
  };

  const allChecked = (row: LabRow) => CHECKS.every((check) => row.checks[check.key] === true);

  const save = async (gameId: string, name: string, row: LabRow, next: Partial<LabRow>, message: string) => {
    setBusy(gameId);
    const merged = { ...row, ...next };
    const status = allChecked(merged) ? (merged.status === "live" ? "live" : "approved") : "testing";
    const { error } = await supabase.rpc("tcg_game_lab_upsert", {
      p_game_id: gameId,
      p_game_name: name,
      p_status: status,
      p_checks: merged.checks,
      p_note: merged.note ?? null,
    });
    setBusy(null);
    if (error) {
      push(error.message, "error");
      return;
    }
    setLab((old) => ({ ...old, [gameId]: { ...merged, game_id: gameId, game_name: name, status } }));
    push(message, "success");
  };

  const publish = async (gameId: string, enabledKey: string, publishGame: boolean) => {
    setBusy(gameId);
    const { error } = await supabase.rpc("tcg_lab_publish", {
      p_game_id: gameId,
      p_enabled_key: enabledKey,
      p_publish: publishGame,
    });
    setBusy(null);
    if (error) {
      push(
        error.message.includes("LAB_CHECKS_INCOMPLETE")
          ? th ? "ยังเผยแพร่ไม่ได้ — ติ๊กให้ครบทั้ง 4 ข้อก่อน" : "Cannot publish — tick all four checks first"
          : error.message,
        "error",
      );
      return;
    }
    setEnabled((old) => ({ ...old, [enabledKey]: publishGame }));
    setLab((old) => ({
      ...old,
      [gameId]: {
        ...rowFor(gameId),
        ...old[gameId],
        status: publishGame ? "live" : "pulled",
        checks: old[gameId]?.checks ?? rowFor(gameId).checks,
      },
    }));
    push(publishGame ? (th ? "เผยแพร่แล้ว — เกมขึ้นในล็อบบี้" : "Published — the game is in the lobby") : th ? "ถอดออกจากเว็บแล้ว" : "Pulled from the site", "success");
  };

  /**
   * The arena is a queue, not an inventory.
   *
   * It lists a game only when someone put it there on purpose (a `tcg_game_lab` row) or when the
   * game is switched off in the lobby. The 40 games already published are deliberately absent —
   * they are managed on /admin/games, not re-tested here, and seeing them in a test queue was
   * noise that read like they had never been released.
   */
  const decorated = games.map((game) => {
    const enabledKey = game.keys.find((key) => key.endsWith("_enabled")) ?? "";
    const row = rowFor(game.id);
    const cover = lobbyGames.find((entry) => entry.id === game.id)?.image ?? game.image ?? "/games/lootbox.jpg";
    // A game with no setting row is visible in the lobby, so only an explicit false switches it off.
    const live = enabledKey ? enabled[enabledKey] !== false : true;
    return { game, enabledKey, row, cover, live, registered: Boolean(lab[game.id]) };
  });

  const arena = decorated.filter((item) => item.registered || !item.live);
  const held = arena.filter((item) => !item.live);
  // With nothing held back, the "held" tab is empty — fall through to the full arena so the page
  // never greets the owner with a blank screen.
  const effectiveTab = tab === "held" && held.length > 0 ? "held" : "all";
  const shown = effectiveTab === "held" ? held : arena;
  const readyCount = held.filter((item) => allChecked(item.row)).length;
  /** Published games that are not in the queue yet — the only way a game enters the arena. */
  const addable = decorated.filter((item) => item.live && !item.registered).sort((a, b) => a.game.id.localeCompare(b.game.id));

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6">
      <Link
        href="/admin"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/55 transition hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {th ? "กลับแดชบอร์ด" : "Back to dashboard"}
      </Link>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-xl font-extrabold text-white">
            <Beaker className="h-5 w-5 text-cyan-300" /> {th ? "สนามทดสอบ" : "Test arena"}
          </h1>
          <p className="mt-1 max-w-2xl text-[12px] leading-5 text-white/45">
            {th
              ? "เกมทุกเกมต้องผ่านสนามนี้ก่อนขึ้นให้ผู้เล่น เก็บผลตรวจและเหตุผลที่ยังไม่ปล่อยไว้ที่เดียว กดเผยแพร่ได้เมื่อติ๊กครบ 4 ข้อ — ไม่ต้องรอ deploy"
              : "Every game clears this page before players see it. The checklist and the reason it is still held live here; publishing unlocks once all four are ticked — no deploy needed."}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "held" as const, th: `รอตรวจ ${held.length}`, en: `Held ${held.length}` },
            { id: "all" as const, th: `ในสนาม ${arena.length}`, en: `In arena ${arena.length}` },
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setTab(chip.id)}
              className={cn(
                "rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition",
                effectiveTab === chip.id
                  ? "border-[#33ff88]/30 bg-[#33ff88]/[0.12] text-[#8dffb8]"
                  : "border-white/[0.08] bg-white/[0.03] text-white/55 hover:bg-white/[0.06]",
              )}
            >
              {th ? chip.th : chip.en}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-white/40">
        <Badge className="border-cyan-400/25 bg-cyan-500/[0.08] text-cyan-100">
          {th ? `พร้อมเผยแพร่ ${readyCount}` : `${readyCount} ready`}
        </Badge>
        <span>
          {th
            ? "สนามนี้เก็บเฉพาะเกมที่ยังไม่ขึ้นเว็บหรือเกมที่ถูกถอดออก — เกมที่เผยแพร่แล้วดูและสั่งถอดได้ที่หน้าจัดการเกม"
            : "This queue only holds games that are not on the site, or were pulled. Published games are managed on the games page."}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2">
        <span className="text-[11px] font-semibold text-white/55">
          {th ? "เพิ่มเกมเข้าสนามทดสอบ" : "Add a game to the queue"}
        </span>
        <select
          value={pick}
          onChange={(event) => setPick(event.target.value)}
          aria-label={th ? "เลือกเกมที่ต้องการทดสอบ" : "Choose a game to test"}
          className="h-8 min-w-[10rem] flex-1 rounded-lg border border-white/[0.10] bg-[#151920] px-2 text-[11px] text-white/80"
        >
          <option value="">{th ? "— เลือกเกม —" : "— pick a game —"}</option>
          {addable.map((item) => (
            <option key={item.game.id} value={item.game.id}>
              {th ? item.game.label[0] : item.game.label[1]}
            </option>
          ))}
        </select>
        <Button
          className="h-8 text-[11px]"
          disabled={!pick || busy === pick}
          onClick={() => {
            const item = addable.find((entry) => entry.game.id === pick);
            if (!item) return;
            void save(item.game.id, th ? item.game.label[0] : item.game.label[1], rowFor(item.game.id), {}, th ? "เพิ่มเข้าสนามแล้ว" : "Added to the queue").then(() => setPick(""));
          }}
        >
          {th ? "เพิ่มเข้าสนาม" : "Add"}
        </Button>
        <span className="w-full text-[10px] leading-4 text-white/30 sm:w-auto">
          {th
            ? "เกมที่เผยแพร่แล้วจะไม่ถูกดึงกลับมาที่นี่เอง — ต้องเลือกเพิ่มเองเท่านั้น"
            : "Published games are never pulled back in automatically; you add them yourself."}
        </span>
      </div>

      {loading ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Card className="p-3"><Skeleton className="h-40 w-full" /></Card>
          <Card className="p-3"><Skeleton className="h-40 w-full" /></Card>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {shown.length === 0 && (
            <Card className="col-span-full p-6 text-center">
              <Beaker className="mx-auto h-6 w-6 text-white/25" />
              <p className="mt-2 text-sm font-bold text-white/70">
                {th ? "ยังไม่มีเกมในสนาม" : "Nothing in the arena"}
              </p>
              <p className="mx-auto mt-1 max-w-md text-[11px] leading-5 text-white/40">
                {th
                  ? "เกมที่เผยแพร่แล้วจะไม่อยู่ที่นี่ตามปกติ — เลือกเกมด้านบนเพื่อเพิ่มเข้าคิวทดสอบ หรือเปิด/ปิดเกมที่หน้า “จัดการเกม”"
                  : "Games that are already published stay out of this queue. Add one above to test it, or switch it on the games page."}
              </p>
            </Card>
          )}
          {shown.map(({ game, enabledKey, row, cover, live: isLive }) => {
            const Icon = game.icon;
            const checked = CHECKS.every((check) => row.checks[check.key] === true);
            const working = busy === game.id;
            return (
              <Card key={game.id} className="overflow-hidden p-0">
                <div className="flex items-start gap-3 p-3">
                  <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-[#191c21]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={cover} alt="" className="h-full w-full object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Icon className="h-3.5 w-3.5 shrink-0 text-white/45" />
                      <h2 className="truncate font-display text-sm font-extrabold text-white">
                        {th ? game.label[0] : game.label[1]}
                      </h2>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className={cn("rounded-md border px-1.5 py-0.5 text-[10px] font-bold", isLive ? STATUS_STYLE.live : STATUS_STYLE.testing)}>
                        {isLive ? (th ? "อยู่ในล็อบบี้" : "In the lobby") : th ? "ยังไม่ขึ้นเว็บ" : "Not on the site"}
                      </span>
                      {row.status === "approved" && !isLive && (
                        <span className="rounded-md border border-cyan-400/30 bg-cyan-500/[0.10] px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
                          {th ? "ผ่านผลตรวจ" : "Checks passed"}
                        </span>
                      )}
                      {row.status === "pulled" && (
                        <span className="rounded-md border border-white/[0.12] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-bold text-white/45">
                          {th ? "ถอดออกแล้ว" : "Pulled"}
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <Link
                        href={game.route}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-white/[0.10] bg-white/[0.04] px-1.5 py-1 text-[10px] font-bold text-white/65 hover:bg-white/[0.08] hover:text-white"
                      >
                        <PlayCircle className="h-3 w-3" /> {th ? "เปิดลอง" : "Open"}
                      </Link>
                      <Link
                        href={`/admin/games/${game.id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-white/[0.10] bg-white/[0.04] px-1.5 py-1 text-[10px] font-bold text-white/65 hover:bg-white/[0.08] hover:text-white"
                      >
                        <ExternalLink className="h-3 w-3" /> {th ? "ตัวคูณ/เรท" : "Settings"}
                      </Link>
                    </div>
                  </div>
                </div>

                <div className="grid gap-1 border-t border-white/[0.06] px-3 py-2">
                  {CHECKS.map((check) => {
                    const on = row.checks[check.key] === true;
                    return (
                      <button
                        key={check.key}
                        type="button"
                        onClick={() => void save(game.id, th ? game.label[0] : game.label[1], row, { checks: { ...row.checks, [check.key]: !on } }, th ? "บันทึกผลตรวจแล้ว" : "Check saved")}
                        className="flex items-center gap-2 rounded-lg px-1 py-1 text-left transition hover:bg-white/[0.03]"
                      >
                        <span
                          className={cn(
                            "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                            on ? "border-[#33ff88]/60 bg-[#33ff88]/20 text-[#8dffb8]" : "border-white/20 bg-white/[0.02] text-transparent",
                          )}
                        >
                          <Check className="h-3 w-3" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={cn("block truncate text-[11px] font-semibold", on ? "text-white/85" : "text-white/55")}>
                            {th ? check.th : check.en}
                          </span>
                          <span className="block truncate text-[10px] leading-3 text-white/30">{check.hint}</span>
                        </span>
                      </button>
                    );
                  })}
                  <Input
                    className="mt-1 h-7 text-[11px] text-white/80"
                    defaultValue={row.note ?? ""}
                    placeholder={th ? "บันทึกสิ่งที่ยังไม่โอเค (ถ้ามี)" : "What still needs work (optional)"}
                    aria-label={th ? "บันทึกผลทดสอบ" : "Test note"}
                    onBlur={(event) => {
                      const value = event.target.value.trim();
                      if (value === (row.note ?? "")) return;
                      void save(game.id, th ? game.label[0] : game.label[1], row, { note: value }, th ? "บันทึกโน้ตแล้ว" : "Note saved");
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] px-3 py-2.5">
                  <Button
                    className={cn("h-8 text-[11px]", checked ? "bg-[#33ff88] text-[#07160f] hover:bg-[#5dffa5]" : "bg-white/[0.06] text-white/40")}
                    disabled={!checked || working || !enabledKey}
                    onClick={() => void publish(game.id, enabledKey, true)}
                  >
                    {working ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Rocket className="mr-1.5 h-3.5 w-3.5" />}
                    {th ? "เผยแพร่ให้ผู้เล่น" : "Publish to players"}
                  </Button>
                  {isLive && (
                    <Button
                      variant="ghost"
                      className="h-8 text-[11px] text-red-200/80 hover:bg-red-500/10 hover:text-red-100"
                      disabled={working}
                      onClick={() => void publish(game.id, enabledKey, false)}
                    >
                      <Square className="mr-1.5 h-3 w-3" /> {th ? "ถอดออกจากเว็บ" : "Pull from site"}
                    </Button>
                  )}
                  {isLive && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-white/35">
                      <Undo2 className="h-3 w-3" /> {th ? "ถอดแล้วเกมหยุดรับทันที" : "Pull stops it instantly"}
                    </span>
                  )}
                  {profile?.username && (
                    <span className="ml-auto text-[10px] text-white/25">{profile.username}</span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
