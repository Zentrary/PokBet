import type { Feature, Config } from "./types";
const definitions: [string, Feature["group"], string][] = [
  [
    "Feature Buy / Buy Free Spins",
    "entry",
    "Purchase a 10-spin sequence for 100× stake.",
  ],
  ["Bonus Buy", "entry", "Purchase the Hold & Win round for 80× stake."],
  ["Ante Bet", "entry", "Pay 25% extra for doubled scatter weighting."],
  [
    "Cascading Reels / Tumble",
    "pays",
    "Remove winning symbols, drop survivors, refill and evaluate up to six times.",
  ],
  [
    "Cluster Pays",
    "pays",
    "Alternative mode: orthogonally connected groups of at least five pay.",
  ],
  [
    "Megaways",
    "pays",
    "Alternative mode: each reel has two to six independently drawn rows.",
  ],
  [
    "Pay Anywhere",
    "pays",
    "Alternative mode: eight or more matching symbols anywhere pay.",
  ],
  [
    "Scatter Pays",
    "pays",
    "Three, four or five Sun Stones award scatter prizes.",
  ],
  [
    "Multiway",
    "pays",
    "Alternative mode: adjacent matching reels pay all combinations.",
  ],
  ["Expanding Wilds", "wild", "A Mask expands to fill its reel."],
  ["Sticky Wilds", "wild", "Masks stay fixed for the remaining free spins."],
  ["Walking Wilds", "wild", "Masks move one reel left on the next spin."],
  ["Multiplier Wilds", "wild", "A winning Mask applies a 2× wild multiplier."],
  ["Random Wilds", "wild", "Turn three random cells into Masks."],
  [
    "Mystery Symbols",
    "modifier",
    "A mystery group reveals as one shared regular symbol.",
  ],
  ["Free Spins", "bonus", "Three Sun Stones start ten free spins."],
  [
    "Respins",
    "bonus",
    "Two Sun Stones award one no-cost respin with matching symbols locked.",
  ],
  [
    "Hold and Win",
    "bonus",
    "Lock Coin positions for three respins; new Coins reset the counter.",
  ],
  ["Cash Collect", "bonus", "A Mask collects the value of visible Coins."],
  [
    "Expanding Reels",
    "modifier",
    "Sun Stones extend the visible board to four rows before evaluation.",
  ],
  ["Symbol Drop", "modifier", "One extra paying symbol drops onto each reel."],
  [
    "Win Both Ways",
    "pays",
    "Evaluate paylines from both edges; identical cell wins pay once.",
  ],
  [
    "Gamble Feature",
    "bonus",
    "Risk the previous credited win on a red/black double-or-nothing choice.",
  ],
  [
    "Progressive Jackpot",
    "bonus",
    "A demo meter receives stake contributions; five Coins collect it.",
  ],
  [
    "Fixed Jackpot",
    "bonus",
    "Five Eagles on the middle payline award 500× stake.",
  ],
  ["Bonus Wheel", "bonus", "Spin an eight-segment multiplier wheel."],
  [
    "Random Feature Trigger",
    "modifier",
    "Draw and activate one extra modifier from the feature pool.",
  ],
  [
    "Link & Win",
    "bonus",
    "Orthogonally linked Coins boost a Hold & Win collection.",
  ],
  [
    "Multi-Level Bonus",
    "bonus",
    "A Hold & Win round with six locked Coins advances to a richer level.",
  ],
  [
    "X-Multiplier System",
    "multiplier",
    "A persistent counter increases with successive winning cascades.",
  ],
  [
    "xWays",
    "modifier",
    "Duplicate a regular symbol into its vertically adjacent cell.",
  ],
  [
    "xNudge",
    "modifier",
    "A near-match nudges the fifth reel to complete a middle line.",
  ],
  [
    "xSplit",
    "modifier",
    "Split a regular symbol into two paying positions by extending its reel.",
  ],
  [
    "xBomb",
    "modifier",
    "A bomb removes a symbol type and upgrades replacements to Eagles.",
  ],
  [
    "xBet",
    "entry",
    "Double the stake cost and evaluate with a double unit stake.",
  ],
  ["xPayout", "multiplier", "Multiply the final evaluated win by two."],
  ["xGod", "modifier", "Transform a three-by-three region into Eagles."],
  [
    "Spin Modifier",
    "modifier",
    "Apply one of wild conversion, nudge, or symbol upgrade per spin.",
  ],
  [
    "Dual Reels",
    "pays",
    "Alternative mode: evaluate two independent 5×3 boards.",
  ],
  [
    "Expandable Reels",
    "modifier",
    "Add a fifth row to each reel before evaluation.",
  ],
  [
    "Spotlight Feature",
    "multiplier",
    "One randomly selected reel boosts wins touching it by three.",
  ],
  [
    "Split Symbols",
    "modifier",
    "Split a symbol into an additional position on every reel.",
  ],
  [
    "Symbol Upgrade",
    "modifier",
    "Upgrade one chosen symbol type to the next paytable tier.",
  ],
  ["Symbol Transform", "modifier", "Transform all J symbols into Jaguars."],
  [
    "Persistent Wilds",
    "wild",
    "Keep a bounded set of Mask positions between paid spins.",
  ],
  [
    "Sticky Respins",
    "wild",
    "Lock Masks and award two additional no-cost respins.",
  ],
  ["Symbol Expansion", "modifier", "Copy a chosen symbol across a full reel."],
  ["Random Multiplier", "multiplier", "Roll 2×, 3×, 5× or 10× for this round."],
  [
    "Global Multiplier",
    "multiplier",
    "Apply the configured 2× global boost after local win multipliers.",
  ],
  [
    "Free Spin Multiplier",
    "multiplier",
    "Free spins multiply evaluated wins by three.",
  ],
  [
    "Multiplier Ladder",
    "multiplier",
    "Consecutive paying rounds climb a five-rung multiplier ladder.",
  ],
  [
    "Pick & Click Bonus",
    "bonus",
    "Pick three of nine concealed multiplier tablets.",
  ],
  [
    "Trail Bonus",
    "bonus",
    "Advance one trail node each spin; every fifth node awards a prize.",
  ],
  [
    "Ladder Bonus",
    "bonus",
    "Climb up to five rungs, with a risk of losing the unbanked bonus.",
  ],
  [
    "Cashout Feature",
    "bonus",
    "Bank the accumulated ladder or hold bonus without another risk.",
  ],
  [
    "Double Chance",
    "entry",
    "Pay 50% extra to double scatter weighting before the spin.",
  ],
  [
    "Re-trigger Free Spins",
    "bonus",
    "Three more Sun Stones add five spins, up to a bounded total.",
  ],
  [
    "Super Free Spins",
    "bonus",
    "Purchase eight enhanced free spins with a guaranteed Mask per spin.",
  ],
  [
    "Expanding Scatter",
    "modifier",
    "One Sun Stone expands its reel into Sun Stones.",
  ],
  [
    "Tournament System",
    "progress",
    "Daily demo tournament: one point per win/stake ratio unit.",
  ],
  [
    "Leaderboard System",
    "progress",
    "Server-ranked tournament scores with a daily reset and top twenty.",
  ],
  [
    "VIP Level System",
    "progress",
    "Wagering XP unlocks tiers and a credited level-up reward.",
  ],
  [
    "Daily Mission / Quest System",
    "progress",
    "Complete ten spins and claim a one-time daily credit reward.",
  ],
  [
    "Jackpot Network",
    "bonus",
    "Shared demo network pool: contributions and six-Coin collections.",
  ],
  [
    "Feature Drop",
    "modifier",
    "Every fifth spin drops a random modifier before evaluation.",
  ],
  [
    "Level Up Progression",
    "progress",
    "Earn XP from stake and bonus play; each new level awards credits.",
  ],
  [
    "Volatility Tiering",
    "pays",
    "Low, medium and high tiers use different actual reel-strip compositions.",
  ],
  [
    "RTP Variant",
    "pays",
    "Select STANDARD or BONUS_BUY target models; targets are not certified results.",
  ],
  [
    "Hit Frequency Tuning",
    "pays",
    "The 5–45% development control rebuilds weighted strips server-side.",
  ],
  [
    "Max Win Cap",
    "pays",
    "All awards in a round and a complete free-spin sequence are capped at 25,000×.",
  ],
];
export const FEATURES: Feature[] = definitions.map(
  ([name, group, description], i) => ({ id: i + 1, name, group, description }),
);
export const has = (config: Config, id: number) =>
  config.force === id || config.enabled.includes(id);
export function sanitizeConfig(value: unknown): Config {
  const c = value as Partial<Config> | null;
  const modes = [
    "lines",
    "cluster",
    "megaways",
    "anywhere",
    "multiway",
    "dual",
  ];
  const enabled = Array.isArray(c?.enabled)
    ? [
        ...new Set(
          c.enabled.filter((n) => Number.isInteger(n) && n >= 1 && n <= 70),
        ),
      ]
    : [];
  return {
    mode: modes.includes(c?.mode ?? "") ? c!.mode! : "lines",
    variant: c?.variant === "BONUS_BUY" ? "BONUS_BUY" : "STANDARD",
    volatility:
      c?.volatility === "low" || c?.volatility === "medium"
        ? c.volatility
        : "high",
    hitFrequency: Math.min(45, Math.max(5, Number(c?.hitFrequency) || 25)),
    enabled,
    force:
      Number.isInteger(c?.force) && c!.force! >= 1 && c!.force! <= 70
        ? c!.force!
        : null,
    ante: c?.ante === true,
  };
}
