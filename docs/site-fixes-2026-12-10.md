# Site fixes — 2026-12-10

Eight owner-reported issues, all fixed on the public site and the backoffice.

## 1. The whole slot shelf can be hidden from the backoffice

- **Switch:** Admin → Games → *“สล็อตทั้งหมวด (แสดง/ซ่อนบนหน้าเว็บ)”* (`src/components/admin/slot-shelf-panel.tsx`).
  It writes `tcg_settings.slots_public_enabled` through the existing `tcg_admin_upsert_settings` RPC.
- **Default:** hidden. Migration `20261211100000_slots_public_visibility.sql` seeds `"0"` and adds
  `slots_public_enabled` to `tcg_games_public_config()` so guests can read it.
- **Lobby:** `GamesHub` drops the whole “Slots” shelf while the switch is off.
- **Direct URLs:** every slot route is wrapped in `<SlotGate>` (`src/components/slot-gate.tsx`):
  `aztec-gold`, `aztec`, `solara`, `ayutthaya`, `mahjong`, `pgsoft`, `candy-wonder`, `naga-fortune`.
  A closed shelf shows a “slots are being polished” panel and never mounts the cabinet.
- **Nothing is deleted.** Art, math, engine, tests and routes stay in the build; flipping the switch
  back on restores the shelf immediately.
- **Failure behaviour:** if the flag cannot be read, the shelf stays hidden (safe default).
- **Read path:** `src/lib/slot-visibility.ts` — one cached RPC per page load, with a
  `tcg_settings` fallback for deployments that have not run the new migration yet.
- Slot slugs were also removed from `sitemap.xml` while the shelf is closed.

## 2. “VIP Club” renamed

The menu entry (sidebar, mobile drawer, footer) now uses the existing i18n key `nav.leaderboard` —
**กระดานผู้นำ / Leaderboard**, keeping the gold trophy. No “VIP” wording remains on the site.

## 3. Every “Soon” placeholder removed

Promotions, Referral, Forum and Blog are gone from the sidebar and the drawer, along with the
`soon()` toast helper. Support (`/help`) was added to the sidebar so the help entry point that used
to live in the removed block is still one tap away.

## 4. One legal entry point

Provably Fair and Responsible Gambling both pointed at `/legal`. They are now a single row:
**“ความโปร่งใส & เล่นอย่างมีสติ / Fair Play & Responsible” → `/legal`**, in both the sidebar and the
drawer.

## 5. iPad backoffice

- The tablet menu bar now sticks at `top: 56px` (under the site header) with a lower z-index instead
  of fighting the header at `top: 0`.
- The admin sidebar is `sticky top-[72px]` with `max-h: calc(100svh - 5.5rem)` and
  `overscroll-contain`; `100svh` stops the height from changing while Safari’s toolbars collapse.
- Leaving the admin drawer no longer restores the *previous* page’s scroll offset after a route
  change (that was why the screen looked empty after tapping a settings link). Every navigation now
  resets the scroll — in the admin layout and in `AppShell`.
- The full-width `backdrop-blur-xl` was removed from the site header, and fixed blurred bars fall
  back to an opaque background on coarse pointers (`globals.css`), which removes the per-frame
  re-blur that made scrolling feel “jumpy”.
- `html, body` use `max-width: 100%` instead of `100vw` (no scrollbar-induced horizontal wobble).

## 6. Collapsed sidebar icon alignment

Cause: rows carried literal JSX whitespace (`{" "}`) between the icon and conditional labels; those
text nodes became flex items with the 10px gap of `.bc-sidebar-item`, so rows with more badges were
pushed further right — visible only once the labels were hidden. Every sidebar row now goes through
one `SideLink` component: a fixed 16px icon box, no stray text nodes, `justify-center` when
collapsed, plus `title`/`aria-label` for accessibility.

## 7. YouTube keeps playing

`src/lib/sound.ts` used to prime audio on the **first tap anywhere** by playing a silent
`<audio>` element and creating an `AudioContext`. On iPadOS that takes the audio session away from
whatever else is playing, so YouTube paused.

- The silent media primer is gone entirely.
- Page audio now declares `navigator.audioSession.type = "ambient"` where supported, so game sound
  mixes with YouTube/music instead of interrupting it.
- Global gesture listeners only *resume* an already-created context; they no longer create one on
  every tap.

## 8. Responsive sweep

Checked the lobby, leaderboard, legal, help, account, packs and the admin tables for overflow:
tables are wrapped in `overflow-x-auto`, the wide guide screenshots scroll inside their modal, and
fixed-width elements are `max-w-*`. Tap targets in the admin nav and the slot-shelf switch are at
least 44–48px, the mobile tab bar keeps its 64px spacer, and the legal/leaderboard pages stack on
phones.

## Verification

- `npx tsc --noEmit` clean
- `npx vitest run` → **244/244**
- `npx next build` clean
- `curl` on the running dev server: `/games` no longer contains any slot title, `Soon` or
  “VIP Club”; `/games/naga-fortune` serves the gate instead of the cabinet.
