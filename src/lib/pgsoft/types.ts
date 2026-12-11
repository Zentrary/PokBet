/**
 * PG Soft seamless-wallet bridge — shared types and the public game catalogue.
 * Real games are served by the provider's own domain; this app only builds the
 * documented launch URL and answers the wallet callbacks. See
 * docs/pgsoft-integration.md and the PGSoft Integration Guide (Seamless Mode).
 */
export const PGSOFT_VERSION = 1;

export type PgsoftMode = "demo" | "real";
export type PgsoftConfig = {
  revision: number;
  enabled: boolean;
  demo_enabled: boolean;
  mode: "sandbox" | "live";
  max_stake: number;
};

export type PgsoftSessionRow = {
  id: string;
  user_id: string;
  game_id: string;
  mode: PgsoftMode;
  player_session: string;
  status: "open" | "closed";
  expires_at: string;
};

/** Wallet callback actions accepted only from the authenticated live provider. */
export type PgsoftAction = "get_balance" | "debit" | "credit" | "rollback";

/**
 * Launchable targets. Game ids are the provider's public identifiers used in
 * the launch URL path ({PgSoftPublicDomain}/{GameId}/). Titles are displayed
 * in the operator lobby only; the game itself is rendered by the provider.
 */
export type PgsoftGame = {
  gameId: string;
  title: string;
  titleTh: string;
  rtpLabel: string;
};
export const PGSOFT_GAMES: PgsoftGame[] = [
  {
    gameId: "fortune-tiger",
    title: "Fortune Tiger",
    titleTh: "เสือแห่งโชคลาภ",
    rtpLabel: "96.81%",
  },
  {
    gameId: "fortune-rabbit",
    title: "Fortune Rabbit",
    titleTh: "กระต่ายแห่งโชคลาภ",
    rtpLabel: "96.75%",
  },
  {
    gameId: "wild-bandito",
    title: "Wild Bandito",
    titleTh: "ไวลด์ แบนดิโต",
    rtpLabel: "96.73%",
  },
  {
    gameId: "mahjong-ways-2",
    title: "Mahjong Ways 2",
    titleTh: "มาจอง เวย์ 2",
    rtpLabel: "96.95%",
  },
];

export function findGame(gameId: string): PgsoftGame | null {
  return PGSOFT_GAMES.find((g) => g.gameId === gameId) ?? null;
}
