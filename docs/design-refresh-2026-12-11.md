# Design refresh + seasonal themes — 2026-12-11

Follow-up on the owner's second review pass. Seven items, all on the same branch
(`arena/0c1b30aa-pokbet`).

## 1. Legal label shortened

The sidebar and drawer row is now **“ความโปร่งใส / Provably Fair”** only — the
“เล่นอย่างมีสติ / Fair Play & Responsible” half is gone. The page at `/legal` is unchanged, so the
responsible-gambling content is still one tap away.

## 2. New home hero

The first card on `/` was rebuilt around a real hierarchy instead of a small headline and one button:

- ambient `bc-hero` surface: layered radial light, a faint 44px grid that fades out, two slow
  blurred orbs (transform-only animation), inner hairline highlight;
- two badges — live “TCGBet · เปิดซองออนไลน์” with a pulsing dot, and “Base Set 1999 → ชุดล่าสุด”;
- headline 32 → 46px, with the accent word in brand green;
- a one-line value proposition instead of the old terse fragment;
- two CTAs: primary “สมัครสมาชิกฟรี” (gradient + glow) and ghost “ดูซองทั้งหมด”;
- a trust row (server-rolled · free, no card · live card count from `tcg_public_stats`);
- pack stage on the right: pointer-tilt card, floating “ซองแนะนำ” chip, pedestal glow, pack name and
  card count underneath. Stacks under the copy on phones.

## 3. Sidebar icon alignment (final)

Every sidebar row now renders through `SideLink`, which puts the glyph in a **fixed 16×16 box** and
never leaves whitespace text nodes behind. The only two remaining custom rows (the Casino group
button and the collapse control) use the same box. In the collapsed rail, `.bc-rail` forces
`justify-content: center; padding-inline: 0; gap: 0`, so all icons sit on one axis.

The collapse control also moved out of the brand row: the rail header is now a single centred
button, so there is no right-aligned element to break the icon column.

## 4. Brand sits in the top bar (bc.fun-style)

The logo and wordmark were removed from the collapsible sidebar and now live permanently in the top
bar: gradient “T” mark (or the admin-uploaded `logo_url`), a glow-filtered wordmark, and a divider.
The sidebar header only carries the collapse / expand button (`PanelLeftClose` / `PanelLeftOpen`).
On viewports under 380px the wordmark hides so the balance chip and menu keep their room.

## 5. Visual system

New shared classes in `globals.css` (all additive, no page-specific hacks):

| class | what it does |
|-------|--------------|
| `.bc-sidebar` | vertical gradient shell, hairline border, accent glow at the top |
| `.bc-sidebar-item` | bordered 12px-radius row, hover fill + border, shine sweep, active gradient with a glowing left bar |
| `.bc-topbar` | near-opaque gradient bar with an accent hairline (no backdrop blur → no iPad repaint cost) |
| `.bc-brand-mark` | gradient wordmark with a soft green glow |
| `.bc-panel`, `.bc-panel-hover` | elevated surface with inner highlight and hover lift |
| `.glass` | upgraded for every existing card in the app |
| `.bc-hero` / `.bc-hero-orb` | the hero surface + slow ambient light |
| `.bc-btn-primary` / `.bc-btn-ghost` | gradient primary with glow, bordered ghost |
| `.bc-auth-bg` / `.bc-auth-card` | ambient auth background, gradient-bordered card |
| `.bc-admin-nav-item` / `.bc-admin-rail` | admin navigation rows, rail centring |

`Button` (`ui.tsx`) now uses the new primary/ghost variants, so every call site upgrades at once.
`GameTile` and `PackCard` got the same hover lift + green edge glow.

## 6. Seasonal themes (admin-controlled)

- **Setting:** `tcg_settings.site_theme` (`default | christmas | newyear | halloween | songkran`) and
  `site_fx_enabled`. Migration `20261212090000_site_season_themes.sql` seeds both, adds
  `tcg_site_theme_config()` (clamps unknown names to `default`), and exposes the pair through
  `tcg_games_public_config()` so guests read it in the existing round trip.
- **Admin UI:** Admin → Settings → *ธีมตามเทศกาล* — five preview cards, an effects switch and a save
  button; the panel previews instantly in the current tab through `setSiteThemeCache`.
- **Effects:** `SeasonalFx` renders one `<canvas>` (DPR capped at 1.5) with theme-specific particles —
  drifting snow, gold confetti + firework bursts, bats + rising embers, water droplets + blooms.
  It stops when the tab is hidden, is `pointer-events: none` / `aria-hidden`, and does nothing when
  `prefers-reduced-motion` is set.
- **Accents:** `html[data-season]` swaps `--bc-accent-rgb`, which tints the top-bar hairline, the
  sidebar glow, the hero orb and the pack stage. Brand green stays the action colour so contrast and
  brand recognition do not change.
- **Nobody can override it locally:** the value comes from the server setting; there is no user
  toggle anywhere in the shell.

## 7. Admin on iPad

- From **768px** the backoffice now shows a **68px icon rail** (labels become `title` tooltips) and
  only expands to the 228px sidebar at **1280px** — the awkward 1024px squeeze is gone.
- The tablet menu bar is hidden from `md` upward (it is only needed on phones now), which removes the
  double sticky header on iPad.
- Nav rows use `.bc-admin-nav-item` (44px tap targets, active gradient), the shell is 1440px wide with
  `xl` padding, and the stat grids moved from `lg:grid-cols-4` to `xl:grid-cols-4` so iPad portrait
  and landscape keep two comfortable columns.
- The 44px scroll-reset fix from the previous round still applies.

## Verification

- `npx tsc --noEmit` clean
- `npx vitest run` — 35 files / **244 tests** pass
- `npx next build` clean
- SSR curl checks: `/`, `/login`, `/register`, `/games` all 200 with the new hero/brand markup,
  and `/` still lists only non-slot games while the slot shelf is closed
