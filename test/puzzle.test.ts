import { describe, expect, it } from "vitest";
import { bits, countSolutions, flow, generate, makeDaily, parOf, rotN } from "../src/puzzle.ts";
import { addDays, decode, encode, numberOf, streak } from "../src/daily.ts";

describe("generate", () => {
  it("makes boards that are solvable and do not start solved", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const p = generate(seed, 7, 8);
      expect(flow(p, p.base.map(() => 0)).solved).toBe(true);
      expect(flow(p, p.start).solved).toBe(false);
    }
  });

  it("gives the same board for the same seed", () => {
    expect(generate(42, 6, 7)).toEqual(generate(42, 6, 7));
  });

  it("puts loops on most boards", () => {
    let looped = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const p = generate(seed, 7, 8);
      if (p.base.some((m, i) => p.net[i] && bits(m) === 3)) looped++;
    }
    expect(looped / 300).toBeGreaterThan(0.75);
  });
});

describe("makeDaily", () => {
  it("has exactly one solution", () => {
    for (let seed = 1; seed <= 20; seed++) expect(countSolutions(makeDaily(seed, false), 2)).toBe(1);
  });

  it("packs vault boards", () => {
    const p = makeDaily(7, true);
    const cover = p.net.filter(Boolean).length / p.base.length;
    expect(p.vault).toBe(true);
    expect(cover).toBeGreaterThanOrEqual(0.7);
    expect(countSolutions(p, 2)).toBe(1);
  });

  it("sets par to the fewest turns", () => {
    const p = makeDaily(3, false);
    const par = parOf(p, p.start);
    expect(par).toBeGreaterThan(0);
    expect(parOf(p, p.base.map(() => 0))).toBe(0);
  });
});

describe("daily boards", () => {
  it("survive encode and decode", () => {
    const p = makeDaily(11, false), q = decode(encode(p, "2026-12-05"));
    expect(q.net).toEqual(p.net);
    // Decoys keep only their shape, so compare the solution pipes.
    expect(q.base.filter((_, i) => q.net[i])).toEqual(p.base.filter((_, i) => p.net[i]));
    expect(q.base.map((m, i) => rotN(m, q.start[i]!))).toEqual(p.base.map((m, i) => rotN(m, p.start[i]!)));
    expect(parOf(q, q.start)).toBe(parOf(p, p.start));
  });

  it("number days from the epoch", () => {
    expect(numberOf("2026-12-05")).toBe(1);
    expect(numberOf("2027-01-01")).toBe(28);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("count a streak that may end yesterday", () => {
    const done = { "2026-12-05": 1, "2026-12-06": 1, "2026-12-07": 1 };
    expect(streak(done, "2026-12-07")).toBe(3);
    expect(streak(done, "2026-12-08")).toBe(3);
    expect(streak(done, "2026-12-09")).toBe(0);
  });
});
