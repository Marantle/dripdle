import { existsSync, readFileSync, writeFileSync } from "fs";
import type { DailyBoard } from "../../src/daily.ts";

// CI checks the private repo out into data/. Locally it can also sit next to
// this repo. Boards are stored whole, not as seeds, so a change to the
// generator never changes a scheduled board.
export const SCHEDULE = ["data/schedule.json", "../dripdle-private/schedule.json"].find(existsSync) ?? "data/schedule.json";

export function readSchedule(): DailyBoard[] {
  if (!existsSync(SCHEDULE)) return [];
  return JSON.parse(readFileSync(SCHEDULE, "utf8")) as DailyBoard[];
}

export function writeSchedule(days: DailyBoard[]) {
  days.sort((a, b) => a.date.localeCompare(b.date));
  writeFileSync(SCHEDULE, `[\n${days.map((d) => JSON.stringify(d)).join(",\n")}\n]\n`);
}

export function dateArg(fallback: string) {
  const arg = process.argv.find((a) => a.startsWith("--date="));
  return arg ? arg.slice(7) : fallback;
}
