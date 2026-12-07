/**
 * Game lobby catalogue.
 *
 * Only games that actually exist as routes belong here. Pack opening is part of the main site
 * navigation (`/packs`), so it is deliberately not a game tile.
 *
 * Adding the next game later: one entry with an `href` pointing at its route + a cover in
 * `public/games/`. Nothing else changes — the first entry is the wide banner, the rest fill the
 * shelf, and the labels live next to the tile component.
 */
export type GameEntry = {
  id: string;
  href: string;
  image: string;
  /** background-position, so a wide banner crop keeps the cover's subject in frame */
  focus: string;
  /** banner accent, used for the play button glow and the status dot */
  accent: "violet" | "gold" | "cyan" | "pink";
  /** what the round is staked with — drives the hub's shelves */
  category: "cards" | "points" | "boxes";
};

export const games: GameEntry[] = [
  {
    id: "upgrade",
    href: "/games/upgrade",
    image: "/games/upgrade.webp",
    focus: "center 45%",
    accent: "violet",
    category: "cards",
  },
  {
    id: "tradeup",
    href: "/games/tradeup",
    image: "/games/tradeup.webp",
    focus: "center 52%",
    accent: "gold",
    category: "cards",
  },
  {
    id: "casebreak",
    href: "/games/casebreak",
    image: "/games/casebreak.webp",
    focus: "center 50%",
    accent: "cyan",
    category: "cards",
  },
  {
    id: "crash",
    href: "/games/crash",
    image: "/games/crash.webp",
    focus: "center 55%",
    accent: "cyan",
    category: "points",
  },
  {
    id: "mines",
    href: "/games/mines",
    image: "/games/mines.png",
    focus: "center 50%",
    accent: "pink",
    category: "points",
  },
  // CHANGED (Round 52): the arcade pack — ten points-only games modelled on the
  // BC.Game / Stake originals and the CSGO500 classics shelf.
  { id: "plinko", href: "/games/plinko", image: "/games/plinko.jpg", focus: "center 50%", accent: "cyan", category: "points" },
  { id: "limbo", href: "/games/limbo", image: "/games/limbo.jpg", focus: "center 50%", accent: "violet", category: "points" },
  { id: "dice", href: "/games/dice", image: "/games/dice.jpg", focus: "center 50%", accent: "gold", category: "points" },
  { id: "wheel", href: "/games/wheel", image: "/games/wheel.jpg", focus: "center 50%", accent: "pink", category: "points" },
  // CHANGED: casino pack, first cabinet — European single-zero roulette.
  { id: "roulette", href: "/games/roulette", image: "/games/roulette.jpg", focus: "center 50%", accent: "gold", category: "points" },
  // CHANGED: casino pack, second cabinet — three-dice Sic Bo.
  { id: "sicbo", href: "/games/sicbo", image: "/games/sicbo.jpg", focus: "center 50%", accent: "pink", category: "points" },
  // CHANGED: casino pack, third cabinet — two-dice 7 Up 7 Down.
  { id: "updown", href: "/games/updown", image: "/games/updown.jpg", focus: "center 50%", accent: "cyan", category: "points" },
  // CHANGED: casino pack, fourth cabinet — Pok Deng.
  { id: "pokdeng", href: "/games/pokdeng", image: "/games/pokdeng.jpg", focus: "center 50%", accent: "cyan", category: "points" },
  // CHANGED: casino pack, fifth cabinet — Video Poker.
  { id: "videopoker", href: "/games/videopoker", image: "/games/videopoker.jpg", focus: "center 50%", accent: "violet", category: "points" },
  // CHANGED: casino pack, sixth cabinet — Bingo 75.
  { id: "bingo", href: "/games/bingo", image: "/games/bingo.jpg", focus: "center 50%", accent: "gold", category: "points" },
  // CHANGED: casino pack, seventh cabinet — fish-shooting arcade.
  { id: "fishing", href: "/games/fishing", image: "/games/fishing.jpg", focus: "center 50%", accent: "cyan", category: "points" },
  { id: "keno", href: "/games/keno", image: "/games/keno.jpg", focus: "center 50%", accent: "gold", category: "points" },
  { id: "hilo", href: "/games/hilo", image: "/games/hilo.jpg", focus: "center 50%", accent: "violet", category: "points" },
  { id: "tower", href: "/games/tower", image: "/games/tower.jpg", focus: "center 50%", accent: "cyan", category: "points" },
  { id: "blackjack", href: "/games/blackjack", image: "/games/blackjack.jpg", focus: "center 50%", accent: "gold", category: "points" },
  { id: "coinflip", href: "/games/coinflip", image: "/games/coinflip.jpg", focus: "center 50%", accent: "pink", category: "points" },
  { id: "chicken", href: "/games/chicken", image: "/games/chicken.jpg", focus: "center 50%", accent: "cyan", category: "points" },
  // CHANGED (Round 64): Baccarat joins the points shelf. Loot boxes are NOT in
  // this static catalogue at all: every box is its own game with its own page
  // (/games/lootbox/<slug>), so the hub renders the boxes shelf live from
  // tcg_loot_boxes — an admin-created box appears here the moment it goes on
  // sale, no deploy needed.
  { id: "baccarat", href: "/games/baccarat", image: "/games/baccarat.jpg", focus: "center 50%", accent: "gold", category: "points" },
  { id: "fantan", href: "/games/fantan", image: "/games/fantan-v2.jpg", focus: "center 50%", accent: "gold", category: "points" },
  { id: "horseracing", href: "/games/horseracing", image: "/games/horseracing-v2.jpg", focus: "center 50%", accent: "cyan", category: "points" },
  // CHANGED: second wave of casino cabinets — four instant boards and four crash ladders, each
  // with a 16:9 cover in public/games/ framed on the right like the rest of the shelf.
  { id: "craps", href: "/games/craps", image: "/games/craps.jpg", focus: "center 55%", accent: "gold", category: "points" },
  { id: "crazytime", href: "/games/crazytime", image: "/games/crazytime.jpg", focus: "center 45%", accent: "pink", category: "points" },
  { id: "bigsix", href: "/games/bigsix", image: "/games/bigsix.jpg", focus: "center 50%", accent: "gold", category: "points" },
  { id: "slots", href: "/games/slots", image: "/games/slots.jpg", focus: "center 55%", accent: "violet", category: "points" },
  { id: "jetx", href: "/games/jetx", image: "/games/jetx.jpg", focus: "center 50%", accent: "cyan", category: "points" },
  { id: "pump", href: "/games/pump", image: "/games/pump.jpg", focus: "center 50%", accent: "pink", category: "points" },
  { id: "spaceman", href: "/games/spaceman", image: "/games/spaceman.jpg", focus: "center 45%", accent: "violet", category: "points" },
  { id: "goal", href: "/games/goal", image: "/games/goal.jpg", focus: "center 50%", accent: "cyan", category: "points" },
  // CHANGED: Dragon Slot and Fruit Reels were removed at the owner's request.
];
