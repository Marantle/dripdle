// A piece is a 4 bit mask of its open ends.
export const N = 1, E = 2, S = 4, W = 8;
export const DIRS = [[N, -1, 0], [E, 0, 1], [S, 1, 0], [W, 0, -1]] as const;

export interface Puzzle {
  w: number;
  h: number;
  /** Column of the tank on the top edge. */
  s: number;
  /** Column of the drain on the bottom edge. */
  t: number;
  /** Every piece in its solved turn. */
  base: number[];
  /** True for the pieces the solution uses. */
  net: boolean[];
  /** Quarter turns each piece starts at. */
  start: number[];
  /**
   * Mega boards are packed with loops, vault boards are the densest daily
   * ones. On a full board every pipe is part of the solution and must be wet.
   */
  kind: "" | "mega" | "vault" | "full";
}

export const opp = (d: number) => (d < 4 ? d << 2 : d >> 2);

export function rotN(m: number, k: number) {
  k = ((k % 4) + 4) % 4;
  while (k--) m = ((m << 1) | (m >> 3)) & 15;
  return m;
}

export const bits = (m: number) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);

const rngOf = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// The solution comes first: a loop-erased random walk from tank to drain,
// then detours through empty cells that turn two path cells into T-pieces.
// Decoys fill the rest, then every piece gets a random turn.
// `dense` packs the board with loops, for the rare vault days.
function tools(seed: number, w: number, h: number) {
  const r = rngOf(seed);
  const ri = (n: number) => Math.floor(r() * n);
  const shuffle = <T>(a: T[]) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = ri(i + 1);
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  };
  const nbrs = (c: number) => {
    const y = (c / w) | 0, x = c % w;
    return DIRS.filter(([, dy, dx]) => y + dy >= 0 && y + dy < h && x + dx >= 0 && x + dx < w)
      .map(([, dy, dx]) => c + dy * w + dx);
  };
  const dirTo = (a: number, b: number) => (b === a + 1 ? E : b === a - 1 ? W : b > a ? S : N);
  return { r, ri, shuffle, nbrs, dirTo };
}

export function generate(seed: number, w: number, h: number, dense = false): Puzzle {
  const { r, ri, shuffle, nbrs, dirTo } = tools(seed, w, h);

  for (let tries = 0; ; tries++) {
    const s = ri(w), t = ri(w), end = (h - 1) * w + t;
    const m: number[] = new Array(w * h).fill(0);
    const path = [s], pos = new Map([[s, 0]]);
    while (path[path.length - 1] !== end) {
      const opts = nbrs(path[path.length - 1]!), n = opts[ri(opts.length)]!;
      const at = pos.get(n);
      if (at !== undefined) for (const q of path.splice(at + 1)) pos.delete(q);
      else {
        pos.set(n, path.length);
        path.push(n);
      }
    }
    if (path.length < h + 2 || path.length > w * h * 0.45) continue;

    const link = (a: number, b: number) => {
      const d = dirTo(a, b);
      m[a]! |= d;
      m[b]! |= opp(d);
    };
    for (let i = 1; i < path.length; i++) link(path[i - 1]!, path[i]!);
    m[s]! |= N;
    m[end]! |= S;

    // About one board in five from 6x7 up is a mega board, packed with loops.
    const mega = dense || (w * h >= 42 && r() < 0.2);
    const want = dense ? Math.round((w * h) / 6)
      : mega ? Math.round((w * h) / 8) + ri(4)
      : r() < 0.15 ? 0 : 1 + ri(Math.max(2, Math.round((w * h) / 25)));
    let loops = 0;
    for (let a = 0; a < (dense ? 1500 : mega ? 400 : 120) && loops < want; a++) {
      const net = m.flatMap((v, i) => (bits(v) === 2 ? [i] : []));
      if (!net.length) break;
      const A = net[ri(net.length)]!;
      // A rung joins two path pipes that sit side by side but do not touch.
      // Rows of them give the ladder look of a mega board.
      if (mega && r() < 0.4) {
        const B = shuffle(nbrs(A)).find((n) => bits(m[n]!) === 2 && !(m[A]! & dirTo(A, n)));
        if (B !== undefined) {
          link(A, B);
          loops++;
        }
        continue;
      }
      const X = shuffle(nbrs(A)).find((n) => !m[n]);
      if (X === undefined) continue;
      // About a third of the loops are long: three to six pipes of detour.
      const long = r() < 0.35;
      const min = long ? 3 + ri(4) : 1 + ri(2), max = long ? min + 3 : min + 2;
      const seen = new Set<number>(), trail: number[] = [];
      const walk = (c: number): number | undefined => {
        trail.push(c);
        seen.add(c);
        const nb = shuffle(nbrs(c));
        if (trail.length >= min) {
          const B = nb.find((n) => n !== A && bits(m[n]!) === 2);
          if (B !== undefined) return B;
        }
        if (trail.length < max) {
          for (const n of nb) {
            if (m[n] || seen.has(n)) continue;
            const B = walk(n);
            if (B !== undefined) return B;
          }
        }
        trail.pop();
      };
      const B = walk(X);
      if (B === undefined) continue;
      const chain = [A, ...trail, B];
      for (let i = 1; i < chain.length; i++) link(chain[i - 1]!, chain[i]!);
      loops++;
    }
    if (want && !loops && tries < 40) continue;

    const kinds = [5, 5, 3, 3, 3, 7, 7];
    const base = m.map((v) => v || rotN(kinds[ri(kinds.length)]!, ri(4)));
    const start = base.map(() => ri(4));
    const kind = dense ? "vault" : mega ? "mega" : "";
    const p: Puzzle = { w, h, s, t, base, net: m.map((v) => v > 0), start, kind };
    // Never start a board solved.
    if (flow(p, start).solved) continue;
    return p;
  }
}

// A full board grows one random tree of pipes out from the tank until it
// covers most of the grid and takes in the drain cell. The rest stays empty.
// Its leaves are dead-end caps, and a few extra links close small loops.
export function generateFull(seed: number, w: number, h: number): Puzzle {
  const { r, ri, nbrs, dirTo } = tools(seed, w, h);
  for (;;) {
    const s = ri(w), t = ri(w), vent = (h - 1) * w + t;
    const m: number[] = new Array(w * h).fill(0);
    const link = (a: number, b: number) => {
      m[a]! |= dirTo(a, b);
      m[b]! |= opp(dirTo(a, b));
    };
    const inside = new Uint8Array(w * h), edges = nbrs(s).map((b) => [s, b] as const);
    inside[s] = 1;
    for (let size = 1, want = Math.round(w * h * (0.75 + r() * 0.1)); size < want && edges.length;) {
      const [a, b] = edges.splice(ri(edges.length), 1)[0]!;
      if (inside[b]) continue;
      link(a, b);
      inside[b] = 1;
      size++;
      for (const n of nbrs(b)) if (!inside[n]) edges.push([b, n]);
    }
    if (!inside[vent]) continue;
    for (let k = ri(3); k > 0; k--) {
      const a = ri(w * h), b = nbrs(a)[0]!;
      if (inside[a] && inside[b] && !(m[a]! & dirTo(a, b))) link(a, b);
    }
    m[s]! |= N;
    m[vent]! |= S;
    const start = m.map((v) => (v ? ri(4) : 0));
    const p: Puzzle = { w, h, s, t, base: m, net: m.map((v) => v > 0), start, kind: "full" };
    if (flow(p, start).solved) continue;
    return p;
  }
}

export const LEAK = -1, VENT = -2;

/**
 * Calls `out` for each open end of cell c with where it leads: the cell it
 * joins, LEAK, or VENT for the drain. The tank's own top end is skipped.
 */
export function ends(p: Puzzle, mask: (i: number) => number, c: number, out: (d: number, to: number) => void) {
  const { w, h, s, t } = p, y = (c / w) | 0, x = c % w, mk = mask(c);
  for (const [d, dy, dx] of DIRS) {
    if (!(mk & d) || (c === s && d === N)) continue;
    if (c === (h - 1) * w + t && d === S) {
      out(d, VENT);
      continue;
    }
    const ny = y + dy, nx = x + dx;
    const joined = ny >= 0 && ny < h && nx >= 0 && nx < w && mask(ny * w + nx) & opp(d);
    out(d, joined ? ny * w + nx : LEAK);
  }
}

export function flow(p: Puzzle, turns: number[]) {
  const wet = new Uint8Array(p.w * p.h);
  const mask = (i: number) => rotN(p.base[i]!, turns[i]!);
  let leaks = 0, reach = false;
  if (!(mask(p.s) & N)) return { wet, leaks, reach, solved: false };
  const q = [p.s];
  wet[p.s] = 1;
  while (q.length) {
    ends(p, mask, q.pop()!, (_, to) => {
      if (to === VENT) reach = true;
      else if (to === LEAK) leaks++;
      else if (!wet[to]) {
        wet[to] = 1;
        q.push(to);
      }
    });
  }
  const dry = p.kind === "full" ? p.net.filter((on, i) => on && !wet[i]).length : 0;
  return { wet, leaks, reach, dry, solved: reach && !leaks && !dry };
}

// Counts solutions up to `limit`. Only piece types matter here. Current turns
// are ignored. Cells go in row order, and each one must agree with the
// cells above and to the left, so most branches die early.
// On a full board every piece is on, and every piece must be reached.
export function countSolutions(p: Puzzle, limit = 2) {
  const { w, h, s, t } = p, n = w * h, vent = (h - 1) * w + t, full = p.kind === "full";
  const on = new Uint8Array(n), mk = new Uint8Array(n);
  const turnsOf = p.base.map((m) => [...new Set([0, 1, 2, 3].map((k) => rotN(m, k)))]);
  const open = (i: number, d: number) => on[i]! && mk[i]! & d;
  const fits = (i: number) => {
    const y = (i / w) | 0, x = i % w;
    if (y === 0) {
      if (!!open(i, N) !== (x === s)) return false;
    } else if (!!open(i, N) !== !!open(i - w, S)) return false;
    if (x === 0) {
      if (open(i, W)) return false;
    } else if (!!open(i, W) !== !!open(i - 1, E)) return false;
    if (x === w - 1 && open(i, E)) return false;
    if (y === h - 1 && !!open(i, S) !== (i === vent)) return false;
    return true;
  };
  const reaches = () => {
    const seen = new Uint8Array(n), q = [s];
    seen[s] = 1;
    while (q.length) {
      const c = q.pop()!, y = (c / w) | 0, x = c % w;
      for (const [d, dy, dx] of DIRS) {
        const ny = y + dy, k = ny * w + x + dx;
        if (!(mk[c]! & d) || ny < 0 || ny >= h || seen[k]) continue;
        seen[k] = 1;
        q.push(k);
      }
    }
    return seen[vent] === 1 && (!full || p.net.every((v, i) => !v || seen[i]));
  };
  let found = 0;
  const go = (i: number) => {
    if (found >= limit) return;
    if (i === n) {
      if (reaches()) found++;
      return;
    }
    on[i] = 0;
    if ((!full || !p.base[i]) && fits(i)) go(i + 1);
    if (full && !p.base[i]) return;
    on[i] = 1;
    for (const m of turnsOf[i]!) {
      mk[i] = m;
      if (fits(i)) go(i + 1);
    }
    on[i] = 0;
  };
  go(0);
  return found;
}

/** Smallest turn (0, 1, -1 or 2) that puts a piece back in its solved place. */
export const fixFor = (m: number, t: number) => [0, 1, -1, 2].find((k) => rotN(m, t + k) === m)!;

/** The least turns that put every solution pipe in place. Moves can never go under it. */
export const parOf = (p: Puzzle, turns: number[]) =>
  p.base.reduce((n, m, i) => (p.net[i] ? n + Math.abs(fixFor(m, turns[i]!)) : n), 0);

// Board size and par range for each daily tier, easy to full.
const TIER_SHAPES = [
  { w: 5, h: 6, par: [9, 11] },
  { w: 6, h: 7, par: [18, 22] },
  { w: 7, h: 8, par: [28, 32] },
  { w: 6, h: 7, par: [25, 35] },
];

/**
 * A daily board for tier 0 to 3: one solution only, par inside the tier's
 * range, and a vault board must cover most of the grid. The schedule script
 * calls this, never the browser.
 */
export function makeDaily(seed: number, tier: number, vault = false): Puzzle {
  const { w, h, par } = TIER_SHAPES[tier]!;
  const [lo, hi] = vault ? [30, 40] : par;
  for (let j = 0; ; j++) {
    const k = seed * 31 + j;
    const p = tier === 3 ? generateFull(k, w, h) : vault ? generate(k, 7, 9, true) : generate(k, w, h);
    const n = parOf(p, p.start);
    if (n < lo! || n > hi!) continue;
    if (vault) {
      const cover = p.net.filter(Boolean).length / p.base.length;
      if (cover < 0.7 || cover > 0.85) continue;
    }
    if (countSolutions(p, 2) === 1) return p;
  }
}
