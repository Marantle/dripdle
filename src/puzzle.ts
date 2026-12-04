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
  mega: boolean;
  vault: boolean;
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
export function generate(seed: number, w: number, h: number, dense = false): Puzzle {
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

    const dirTo = (a: number, b: number) => (b === a + 1 ? E : b === a - 1 ? W : b > a ? S : N);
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
    const p: Puzzle = { w, h, s, t, base, net: m.map((v) => v > 0), start, mega, vault: dense };
    // A board that starts solved would be no puzzle at all.
    if (flow(p, start).solved) start[s]!++;
    return p;
  }
}

export function flow(p: Puzzle, turns: number[]) {
  const { w, h, s, t } = p, wet = new Uint8Array(w * h), vent = (h - 1) * w + t;
  const mask = (i: number) => rotN(p.base[i]!, turns[i]!);
  let leaks = 0, reach = false;
  if (!(mask(s) & N)) return { wet, leaks, reach, solved: false };
  const q = [s];
  wet[s] = 1;
  while (q.length) {
    const c = q.pop()!, y = (c / w) | 0, x = c % w, mk = mask(c);
    for (const [d, dy, dx] of DIRS) {
      if (!(mk & d) || (c === s && d === N)) continue;
      if (c === vent && d === S) {
        reach = true;
        continue;
      }
      const ny = y + dy, nx = x + dx;
      if (ny < 0 || ny >= h || nx < 0 || nx >= w || !(mask(ny * w + nx) & opp(d))) {
        leaks++;
        continue;
      }
      const n = ny * w + nx;
      if (!wet[n]) {
        wet[n] = 1;
        q.push(n);
      }
    }
  }
  return { wet, leaks, reach, solved: reach && !leaks };
}

// Counts solutions up to `limit`. Only piece types matter here, not their
// current turns. Cells go in row order, and each one must agree with the
// cells above and to the left, so most branches die early.
export function countSolutions(p: Puzzle, limit = 2) {
  const { w, h, s, t } = p, n = w * h, vent = (h - 1) * w + t;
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
    return seen[vent] === 1;
  };
  let found = 0;
  const go = (i: number) => {
    if (found >= limit) return;
    if (i === n) {
      if (reaches()) found++;
      return;
    }
    on[i] = 0;
    if (fits(i)) go(i + 1);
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

/**
 * A daily board: one solution only, and a vault board must cover most of the
 * grid. The schedule script calls this, never the browser.
 */
export function makeDaily(seed: number, vault: boolean): Puzzle {
  for (let j = 0; ; j++) {
    const p = vault ? generate(seed * 31 + j, 7, 9, true) : generate(seed * 31 + j, 7, 8);
    if (vault) {
      const cover = p.net.filter(Boolean).length / p.base.length;
      if (cover < 0.7 || cover > 0.85) continue;
    }
    if (countSolutions(p, 2) === 1) return p;
  }
}
