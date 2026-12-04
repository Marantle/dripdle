// Adds boards to the end of the private schedule.
//   npm run schedule              30 more days
//   npm run schedule -- --days=60
import { randomInt } from "crypto";
import { EPOCH, addDays, encode, todayUtc } from "../src/daily.ts";
import { makeDaily } from "../src/puzzle.ts";
import { readSchedule, writeSchedule } from "./lib/schedule.ts";

const VAULT_ODDS = 14;

const arg = process.argv.find((a) => a.startsWith("--days="));
const count = arg ? Number(arg.slice(7)) : 30;

const days = readSchedule();
const last = days.at(-1)?.date;
const first = last ? addDays(last, 1) : [EPOCH, todayUtc()].sort()[1]!;

for (let i = 0; i < count; i++) {
  const date = addDays(first, i);
  const vault = randomInt(VAULT_ODDS) === 0;
  days.push(encode(makeDaily(randomInt(2 ** 31), vault), date));
}
writeSchedule(days);
console.log(`Scheduled ${first} to ${addDays(first, count - 1)}, ${days.length} days in all.`);
