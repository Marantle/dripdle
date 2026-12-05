// Test data for local work without the private repo: today and the three
// days before, the second of them with a vault board.
import { TIERS, addDays, boardDay, encode, nextAt, type Archive } from "../src/daily.ts";
import { makeDaily } from "../src/puzzle.ts";
import { writeBoards } from "./lib/schedule.ts";

const boards = (seed: number, vault: boolean) => TIERS.map((_, k) => encode(makeDaily(seed + k, k, k === 2 && vault)));

const date = boardDay();
const archive: Archive = {};
for (let i = 1; i <= 3; i++) archive[addDays(date, -i)] = boards(1000 + i * 10, i === 2);
writeBoards({ date, boards: boards(1000, false), nextAt: nextAt(date) }, archive);
console.log(`Dev boards for ${date} and the 3 days before.`);
