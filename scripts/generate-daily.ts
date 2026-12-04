// Writes today's board and every past board into src/data for the build.
// Future boards never leave the private repo.
//   npm run generate
//   npm run generate -- --date=2026-12-24
import { mkdirSync, writeFileSync } from "fs";
import { EPOCH, todayUtc, type Archive, type Today } from "../src/daily.ts";
import { dateArg, readSchedule, SCHEDULE } from "./lib/schedule.ts";

const date = dateArg(todayUtc());
const days = readSchedule();
const board = days.find((d) => d.date === date);

if (!board) {
  console.error(`No board for ${date} in ${SCHEDULE}. Run: npm run schedule`);
  process.exit(1);
}

const next = days.find((d) => d.date > date);
// The nightly deploy runs at 01:00 UTC, so that is when the next board shows up.
const today: Today = { ...board, nextAt: next ? `${next.date}T01:00:00Z` : null };
const archive: Archive = Object.fromEntries(days.filter((d) => d.date >= EPOCH && d.date < date).map((d) => [d.date, d]));

mkdirSync("src/data", { recursive: true });
writeFileSync("src/data/today.json", JSON.stringify(today));
writeFileSync("src/data/archive.json", JSON.stringify(archive));
console.log(`Board for ${date}${board.vault ? " (vault)" : ""}, ${Object.keys(archive).length} past boards.`);
