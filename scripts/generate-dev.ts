// Test data for local work without the private repo: a board for today and
// three past ones, the second of them a vault board.
import { mkdirSync, writeFileSync } from "fs";
import { addDays, encode, todayUtc, type Archive, type Today } from "../src/daily.ts";
import { makeDaily } from "../src/puzzle.ts";

const date = todayUtc();
const archive: Archive = {};
for (let i = 1; i <= 3; i++) {
  const d = addDays(date, -i);
  archive[d] = encode(makeDaily(1000 + i, i === 2), d);
}
const today: Today = { ...encode(makeDaily(1000, false), date), nextAt: `${addDays(date, 1)}T01:00:00Z` };

mkdirSync("src/data", { recursive: true });
writeFileSync("src/data/today.json", JSON.stringify(today));
writeFileSync("src/data/archive.json", JSON.stringify(archive));
console.log(`Dev boards for ${date} and the 3 days before.`);
