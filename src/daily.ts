import { rotN, type Puzzle } from "./puzzle.ts";

export const TIERS = ["easy", "medium", "hard", "full"] as const;
export type Tier = (typeof TIERS)[number];

export const tierName = (t: Tier) => t[0]!.toUpperCase() + t.slice(1);

/** One board as the schedule stores it and the build ships it. */
export interface DailyBoard {
  kind: "" | "vault" | "full";
  w: number;
  h: number;
  s: number;
  t: number;
  /** Pieces as the player first sees them. */
  tiles: number[];
  /** Base64 of the solution turns, one char per cell, "-" for decoys. */
  key: string;
}

/** One day: a board for each tier, in TIERS order. */
export interface Day {
  date: string;
  boards: DailyBoard[];
}

/** What gets baked into the build as today.json. */
export interface Today extends Day {
  /** When the next day goes live, ISO UTC. */
  nextAt: string | null;
}

export type Archive = Record<string, DailyBoard[]>;

/** Day number 1. */
export const EPOCH = "2026-12-05";

export const addDays = (date: string, days: number) => {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** The nightly deploy puts up a new board at this hour, UTC. */
export const CHANGE_HOUR = 1;

/** The date of the board that is live at time t. */
export const boardDay = (t = Date.now()) => new Date(t - CHANGE_HOUR * 3600_000).toISOString().slice(0, 10);

/** When the board after `date` goes live, ISO UTC. */
export const nextAt = (date: string) => `${addDays(date, 1)}T${String(CHANGE_HOUR).padStart(2, "0")}:00:00Z`;

export const dateOf = (n: number) => addDays(EPOCH, n - 1);

export const numberOf = (date: string) =>
  Math.round((Date.parse(date) - Date.parse(EPOCH)) / 86400000) + 1;

// The key hides the answer from a quick look at the network tab, nothing more.
export function encode(p: Puzzle): DailyBoard {
  const tiles = p.base.map((m, i) => rotN(m, p.start[i]!));
  const turns = p.base.map((m, i) => (p.net[i] ? String([0, 1, 2, 3].find((k) => rotN(tiles[i]!, k) === m)) : "-"));
  return { kind: p.kind === "mega" ? "" : p.kind, w: p.w, h: p.h, s: p.s, t: p.t, tiles, key: btoa(turns.join("")) };
}

export function decode(b: DailyBoard): Puzzle {
  const turns = atob(b.key);
  const net = b.tiles.map((_, i) => turns[i] !== "-");
  const base = b.tiles.map((m, i) => (net[i] ? rotN(m, Number(turns[i])) : m));
  const start = b.tiles.map((_, i) => (net[i] ? (4 - Number(turns[i])) % 4 : 0));
  return { w: b.w, h: b.h, s: b.s, t: b.t, base, net, start, kind: b.kind };
}

/** Days in a row ending on `today`, or the day before if today is not done yet. */
export function streak(done: Record<string, unknown>, today: string) {
  let k = done[today] ? today : addDays(today, -1), n = 0;
  while (done[k]) {
    n++;
    k = addDays(k, -1);
  }
  return n;
}

export const label = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
