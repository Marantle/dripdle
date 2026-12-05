// Adds days to the end of the private schedule, a board for each tier.
//   npm run schedule              30 more days
//   npm run schedule -- --days=60
import { randomInt } from "crypto";
import { EPOCH, TIERS, addDays, boardDay, encode } from "../src/daily.ts";
import { makeDaily } from "../src/puzzle.ts";
import { arg, readSchedule, writeSchedule } from "./lib/schedule.ts";

// About one day in this many gets a vault board as its hard board.
const VAULT_ODDS = 14;

const count = Number(arg("days", "30"));
const days = readSchedule();
const last = days.at(-1)?.date;
const first = last ? addDays(last, 1) : [EPOCH, boardDay()].sort()[1]!;

for (let i = 0; i < count; i++) {
  const vault = randomInt(VAULT_ODDS) === 0;
  const boards = TIERS.map((_, k) => encode(makeDaily(randomInt(2 ** 31), k, k === 2 && vault)));
  days.push({ date: addDays(first, i), boards });
}
writeSchedule(days);
console.log(`Scheduled ${first} to ${addDays(first, count - 1)}, ${days.length} days in all.`);
