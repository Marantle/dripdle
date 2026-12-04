// Runs before every build. Stops a deploy that would ship the wrong day's board.
import { existsSync, readFileSync } from "fs";
import { todayUtc, type Today } from "../src/daily.ts";

const path = "src/data/today.json";

if (!existsSync(path)) {
  console.error(`${path} is missing. Run: npm run generate (or npm run dev:setup)`);
  process.exit(1);
}

const { date } = JSON.parse(readFileSync(path, "utf8")) as Today;
if (date !== todayUtc()) {
  console.error(`today.json is for ${date}, but today is ${todayUtc()} (UTC). Run: npm run generate`);
  process.exit(1);
}
console.log(`today.json is for ${date}`);
