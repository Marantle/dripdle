import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import type { Archive, Day, Today } from "../../src/daily.ts";

// CI checks the private repo out into data/. Locally it can also sit next to
// this repo. Boards are stored whole so a generator change never alters a
// scheduled one.
export const SCHEDULE = ["data/schedule.json", "../dripdle-private/schedule.json"].find(existsSync) ?? "data/schedule.json";

export function readSchedule(): Day[] {
  if (!existsSync(SCHEDULE)) return [];
  return JSON.parse(readFileSync(SCHEDULE, "utf8")) as Day[];
}

export function writeSchedule(days: Day[]) {
  days.sort((a, b) => a.date.localeCompare(b.date));
  writeFileSync(SCHEDULE, `[\n${days.map((d) => JSON.stringify(d)).join(",\n")}\n]\n`);
}

export function arg(name: string, fallback: string) {
  const a = process.argv.find((v) => v.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : fallback;
}

export const TODAY = "src/data/today.json";

export function writeBoards(today: Today, archive: Archive) {
  mkdirSync("src/data", { recursive: true });
  writeFileSync(TODAY, JSON.stringify(today));
  writeFileSync("src/data/archive.json", JSON.stringify(archive));
}
