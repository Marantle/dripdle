// Runs before every build. Stops a deploy that would ship the wrong day's board.
import { existsSync, readFileSync } from "fs";
import { boardDay, type Today } from "../src/daily.ts";
import { TODAY } from "./lib/schedule.ts";

if (!existsSync(TODAY)) {
  console.error(`${TODAY} is missing. Run: npm run generate (or npm run dev:setup)`);
  process.exit(1);
}

const { date } = JSON.parse(readFileSync(TODAY, "utf8")) as Today;
if (date !== boardDay()) {
  console.error(`today.json is for ${date}, but the live board is ${boardDay()}. Run: npm run generate`);
  process.exit(1);
}
console.log(`today.json is for ${date}`);
