import { rotN, type Puzzle } from "./puzzle.ts";

/** One day's board as the schedule stores it and the build ships it. */
export interface DailyBoard {
  date: string;
  vault: boolean;
  w: number;
  h: number;
  s: number;
  t: number;
  /** Pieces as the player first sees them. */
  tiles: number[];
  /** Base64 of the solution turns, one char per cell, "-" for decoys. */
  key: string;
}

/** What gets baked into the build as today.json. */
export interface Today extends DailyBoard {
  /** When the next board goes live, ISO UTC. */
  nextAt: string | null;
}

export type Archive = Record<string, DailyBoard>;

/** Day number 1. */
export const EPOCH = "2026-12-05";

export const addDays = (date: string, days: number) => {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

export const todayUtc = () => new Date().toISOString().slice(0, 10);

export const dateOf = (n: number) => addDays(EPOCH, n - 1);

export const numberOf = (date: string) =>
  Math.round((Date.parse(date) - Date.parse(EPOCH)) / 86400000) + 1;

// The key hides the answer from a quick look at the network tab, nothing more.
export function encode(p: Puzzle, date: string): DailyBoard {
  const tiles = p.base.map((m, i) => rotN(m, p.start[i]!));
  const turns = p.base.map((m, i) => (p.net[i] ? String([0, 1, 2, 3].find((k) => rotN(tiles[i]!, k) === m)) : "-"));
  return { date, vault: p.vault, w: p.w, h: p.h, s: p.s, t: p.t, tiles, key: btoa(turns.join("")) };
}

export function decode(b: DailyBoard): Puzzle {
  const turns = atob(b.key);
  const net = b.tiles.map((_, i) => turns[i] !== "-");
  const base = b.tiles.map((m, i) => (net[i] ? rotN(m, Number(turns[i])) : m));
  const start = b.tiles.map((_, i) => (net[i] ? 4 - Number(turns[i]) : 0));
  return { w: b.w, h: b.h, s: b.s, t: b.t, base, net, start, mega: b.vault, vault: b.vault };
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
