import type { SlotTuning } from "./operator-config";
export const SYMBOLS = [
  "10",
  "J",
  "Q",
  "K",
  "A",
  "Snake",
  "Jaguar",
  "Eagle",
  "Mask",
  "Sun",
  "Coin",
] as const;
export type SymbolId = (typeof SYMBOLS)[number];
export type Grid = SymbolId[][];
export type Random = () => number;
export type Mode =
  | "lines"
  | "cluster"
  | "megaways"
  | "anywhere"
  | "multiway"
  | "dual";
export type Variant = "STANDARD" | "BONUS_BUY";
export type Volatility = "low" | "medium" | "high";
export type Feature = {
  id: number;
  name: string;
  group:
    | "entry"
    | "pays"
    | "wild"
    | "bonus"
    | "modifier"
    | "multiplier"
    | "progress";
  description: string;
};
export type Config = {
  tuning?: SlotTuning;
  mode: Mode;
  variant: Variant;
  volatility: Volatility;
  hitFrequency: number;
  enabled: number[];
  force: number | null;
  ante: boolean;
};
export type Win = {
  cells: [number, number][];
  symbol: SymbolId;
  amount: number;
  kind: string;
};
export type Frame = {
  grid: Grid;
  wins: Win[];
  multiplier: number;
  label: string;
};
export type HoldCell = { reel: number; row: number; value: number };
export type Bonus = {
  type: "pick" | "hold" | "wheel" | "ladder";
  remaining: number;
  level: number;
  total: number;
  held: HoldCell[];
  picked: number[];
  prizes: number[];
  stake: number;
};
export type Mission = {
  spins: number;
  wins: number;
  bonus: number;
  claimed: boolean;
};
export type GameState = {
  version: 1;
  operatorRevision?: number;
  balance: number;
  seq: number;
  roundWin: number;
  capStake: number;
  freeSpins: number;
  freeAwarded: number;
  freeStake: number;
  freeWin: number;
  superSpins: boolean;
  bank: number;
  xp: number;
  level: number;
  vip: number;
  trail: number;
  ladder: number;
  jackpot: number;
  network: number;
  day: string;
  mission: Mission;
  sticky: [number, number][];
  walking: [number, number][];
  respins: number;
  respinAwarded: number;
  lastGrid: Grid | null;
  lastStake: number;
  bonus: Bonus | null;
  tournament: { points: number; rounds: number; best: number };
  gambleCount: number;
  lastWin: number;
  config: Config;
};
export type Action =
  | "spin"
  | "feature-buy"
  | "bonus-buy"
  | "pick"
  | "respin"
  | "wheel"
  | "climb"
  | "cashout"
  | "gamble"
  | "mission"
  | "configure";
export type Request = {
  userId?: string;
  action: Action;
  bet: number;
  choice?: number;
  config?: Config;
  requestId: string;
  token?: string;
  demo: boolean;
};
export type Event = { feature: number; text: string; amount?: number };
export type Round = {
  state: GameState;
  frames: Frame[];
  events: Event[];
  cost: number;
  payout: number;
  capped: boolean;
  activeFeatures: number[];
};
export const DEFAULT_CONFIG: Config = {
  mode: "lines",
  variant: "STANDARD",
  volatility: "high",
  hitFrequency: 25,
  enabled: [4, 8, 10, 16, 30, 49, 50, 57, 70],
  force: null,
  ante: false,
};
export function initialState(): GameState {
  return {
    version: 1,
    balance: 10000,
    seq: 0,
    roundWin: 0,
    capStake: 10,
    freeSpins: 0,
    freeAwarded: 0,
    freeStake: 0,
    freeWin: 0,
    superSpins: false,
    bank: 0,
    xp: 0,
    level: 1,
    vip: 0,
    trail: 0,
    ladder: 0,
    jackpot: 1000,
    network: 5000,
    day: new Date().toISOString().slice(0, 10),
    mission: { spins: 0, wins: 0, bonus: 0, claimed: false },
    sticky: [],
    walking: [],
    respins: 0,
    respinAwarded: 0,
    lastGrid: null,
    lastStake: 0,
    bonus: null,
    tournament: { points: 0, rounds: 0, best: 0 },
    gambleCount: 0,
    lastWin: 0,
    config: structuredClone(DEFAULT_CONFIG),
  };
}
export const money = (n: number) =>
  Math.round((n + Number.EPSILON) * 100) / 100;

// Exploratory line-pay normalisation. These are calibration inputs, not proof
// that optional modes, feature purchases or the full model meet the RTP target.
export const MODEL_SCALE = { STANDARD: 0.317985, BONUS_BUY: 0.286597 } as const;
