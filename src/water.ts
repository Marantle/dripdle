// Water timing. Each wet cell keeps the time the water reached it, so the
// water front moves from the tank one pipe at a time, and pipes that were
// already full stay full when the board changes somewhere else.
import { DIRS, N, S, opp, rotN, type Puzzle } from "./puzzle.ts";

export const CELL = 0.16; // seconds for water to cross one pipe
const DRAIN = 0.35;
const GRAVITY = 1100;
const MAX_DROPS = 900;
const RATE = 70; // drops per second from each open end

export interface Leak {
  c: number;
  d: number;
  at: number;
  acc: number;
}

export interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  floor: number;
}

export interface Water {
  arrive: Float64Array;
  entry: Uint8Array;
  drainAt: Float64Array;
  leaks: Leak[];
  ventAt: number;
  fillEnd: number;
  drops: Drop[];
}

export const create = (n: number): Water => ({
  arrive: new Float64Array(n).fill(NaN),
  entry: new Uint8Array(n),
  drainAt: new Float64Array(n).fill(NaN),
  leaks: [],
  ventAt: Infinity,
  fillEnd: 0,
  drops: [],
});

// Cells in `blocked` are mid-turn and hold no water.
export function update(st: Water, p: Puzzle, turns: number[], now: number, blocked: { has(i: number): boolean }) {
  const { w, h, s, t } = p, n = w * h, vent = (h - 1) * w + t, old = st.arrive;
  const mask = (i: number) => (blocked.has(i) ? 0 : rotN(p.base[i]!, turns[i]!));
  const arrive = new Float64Array(n).fill(NaN), entry = new Uint8Array(n), fixed = new Uint8Array(n);

  if (mask(s) & N) {
    arrive[s] = isNaN(old[s]!) ? now : old[s]!;
    entry[s] = N;
  }
  // Dijkstra over arrival time. The grid is tiny, a linear scan is fine.
  for (;;) {
    let c = -1;
    for (let i = 0; i < n; i++) {
      if (!fixed[i] && !isNaN(arrive[i]!) && (c < 0 || arrive[i]! < arrive[c]!)) c = i;
    }
    if (c < 0) break;
    fixed[c] = 1;
    const y = (c / w) | 0, x = c % w, mk = mask(c);
    for (const [d, dy, dx] of DIRS) {
      if (!(mk & d)) continue;
      const ny = y + dy, nx = x + dx, m = ny * w + nx;
      if (ny < 0 || ny >= h || nx < 0 || nx >= w || fixed[m] || !(mask(m) & opp(d))) continue;
      const at = isNaN(old[m]!) ? Math.max(now, arrive[c]! + CELL) : old[m]!;
      if (isNaN(arrive[m]!) || at < arrive[m]!) {
        arrive[m] = at;
        entry[m] = opp(d);
      }
    }
  }

  const leaks: Leak[] = [];
  let ventAt = Infinity, fillEnd = now;
  for (let c = 0; c < n; c++) {
    if (isNaN(arrive[c]!)) {
      if (!isNaN(old[c]!) && old[c]! < now) st.drainAt[c] = now;
      continue;
    }
    st.drainAt[c] = NaN;
    const y = (c / w) | 0, x = c % w, mk = mask(c), at = arrive[c]! + CELL;
    fillEnd = Math.max(fillEnd, at);
    for (const [d, dy, dx] of DIRS) {
      if (!(mk & d) || (c === s && d === N)) continue;
      if (c === vent && d === S) {
        ventAt = at;
        continue;
      }
      const ny = y + dy, nx = x + dx;
      if (ny < 0 || ny >= h || nx < 0 || nx >= w || !(mask(ny * w + nx) & opp(d))) {
        leaks.push({ c, d, at, acc: 0 });
      }
    }
  }
  Object.assign(st, { arrive, entry, leaks, ventAt, fillEnd });
}

// 0..1 fill of one arm. The entry arm fills from the edge in, the others
// from the centre out once the water gets there.
export function armFill(st: Water, c: number, d: number, now: number) {
  const k = (now - st.arrive[c]!) / (CELL / 2);
  return Math.max(0, Math.min(1, d === st.entry[c] ? k : k - 1));
}

export const drainLeft = (st: Water, c: number, now: number) => 1 - (now - st.drainAt[c]!) / DRAIN;

export function step(st: Water, now: number, dt: number, spray: (l: Leak) => Drop) {
  for (const l of st.leaks) {
    if (now < l.at) continue;
    l.acc += dt * RATE;
    while (l.acc >= 1 && st.drops.length < MAX_DROPS) {
      l.acc--;
      st.drops.push(spray(l));
    }
    l.acc %= 1;
  }
  const p = st.drops;
  let j = 0;
  for (const q of p) {
    q.vy += GRAVITY * dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.life -= dt;
    if (q.life > 0 && q.y < q.floor) p[j++] = q;
  }
  p.length = j;
}

export function busy(st: Water, now: number) {
  if (now < st.fillEnd + 0.05 || st.leaks.length || st.drops.length) return true;
  return st.drainAt.some((v) => now - v < DRAIN);
}
