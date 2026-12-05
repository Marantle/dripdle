// Writes today's board and every past board into src/data for the build.
// Future boards never leave the private repo.
//   npm run generate
//   npm run generate -- --date=2026-12-24
import { boardDay, nextAt, type Archive } from "../src/daily.ts";
import { arg, readSchedule, SCHEDULE, writeBoards } from "./lib/schedule.ts";

const date = arg("date", boardDay());
const days = readSchedule();
const day = days.find((d) => d.date === date);

if (!day) {
  console.error(`No board for ${date} in ${SCHEDULE}. Run: npm run schedule`);
  process.exit(1);
}

const last = days.at(-1)!.date;
const archive: Archive = Object.fromEntries(days.filter((d) => d.date < date).map((d) => [d.date, d.boards]));
writeBoards({ ...day, nextAt: last > date ? nextAt(date) : null }, archive);
const vault = day.boards.some((b) => b.kind === "vault");
console.log(`Boards for ${date}${vault ? " (vault)" : ""}, ${Object.keys(archive).length} past days.`);
