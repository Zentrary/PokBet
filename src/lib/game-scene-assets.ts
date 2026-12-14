import { games, type GameEntry } from "@/lib/games";

export type PointGameScene = GameEntry & {
  /** One-based shelf position, useful for a tiny in-game series marker. */
  rank: number;
  total: number;
  /** Original gameplay environment, kept separate from the lobby cover. */
  sceneArt: string;
  /** Additional scene artwork used during play, beyond the catalogue cover. */
  preloadAssets: readonly string[];
  accentHex: string;
  accentRgb: string;
};

/** Game-specific accents keep a shared presentation layer from feeling templated. */
const SCENE_ACCENTS: Record<string, string> = {
  crash: "#48d9f2",
  mines: "#ed79b4",
  plinko: "#49d7f4",
  limbo: "#aa86ff",
  dice: "#f1c55b",
  wheel: "#f177a8",
  roulette: "#e57567",
  sicbo: "#f49ab5",
  updown: "#5acbea",
  pokdeng: "#69c997",
  videopoker: "#ad91ff",
  bingo: "#f3ce72",
  fishing: "#59cbe8",
  keno: "#e6c36d",
  hilo: "#ad91ff",
  tower: "#6bd4e6",
  blackjack: "#ebc466",
  coinflip: "#ec87ad",
  chicken: "#efbd69",
  baccarat: "#dfba70",
  fantan: "#e4b86b",
  horseracing: "#65c99a",
  drill: "#e67cb7",
  moles: "#d6b761",
  dragontower: "#bd8bff",
  snakes: "#95bf62",
  slide: "#63c9e9",
  darts: "#73d4e4",
  bars: "#b38bff",
  packs: "#e2bf6b",
  rps: "#f0789c",
  tome: "#b492ef",
  fpc: "#e8c372",
  hilothai: "#77c6de",
  shell: "#bc9aff",
  craps: "#69d3a6",
  penalty: "#e97d9b",
  aztec: "#e0b666",
};

const SCENE_ART: Partial<Record<string, string>> = {
  crash: "/games/scenes/points-crash.jpg",
  mines: "/games/scenes/points-mines.jpg",
  plinko: "/games/scenes/points-plinko.jpg",
  dice: "/games/scenes/points-dice.jpg",
  coinflip: "/games/scenes/points-coinflip.jpg",
  aztec: "/games/aztec/bg-portrait.webp",
};

/** Art that is visible in a play scene and should be warm in the cache at entry. */
const EXTRA_SCENE_ASSETS: Partial<Record<string, readonly string[]>> = {
  chicken: ["/games/chicken-roasted.webp", "/games/chicken-token.webp"],
  fishing: [
    "/games/fish/reef.webp",
    "/games/fish/clown.webp",
    "/games/fish/dragon.webp",
    "/games/fish/puffer.webp",
    "/games/fish/ray.webp",
    "/games/fish/sardine.webp",
    "/games/fish/shark.webp",
    "/games/fish/turtle.webp",
    "/games/fish/whale.webp",
  ],
  horseracing: ["/games/horse-racer.webp"],
  aztec: ["/games/aztec/s-wild.webp", "/games/aztec/s-scatter.webp", "/games/aztec/s-lady.webp"],
};

function colorToRgb(hex: string) {
  const value = hex.replace("#", "");
  return [0, 2, 4].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16)).join(", ");
}

const pointsGames = games.filter((game) => game.category === "points");

/**
 * One real, game-specific art pack per Points game. The catalogue cover doubles
 * as that game's ambient scene art; unique play sprites are warmed on entry.
 */
export const POINT_GAME_SCENES: Record<string, PointGameScene> = Object.fromEntries(
  pointsGames.map((game, index) => {
    const accentHex = SCENE_ACCENTS[game.id] ?? "#8d85f5";
    return [
      game.id,
      {
        ...game,
        rank: index + 1,
        total: pointsGames.length,
        sceneArt: SCENE_ART[game.id] ?? game.image,
        preloadAssets: EXTRA_SCENE_ASSETS[game.id] ?? [],
        accentHex,
        accentRgb: colorToRgb(accentHex),
      },
    ];
  }),
);

export function getPointGameScene(gameId?: string): PointGameScene | null {
  return gameId ? POINT_GAME_SCENES[gameId] ?? null : null;
}
