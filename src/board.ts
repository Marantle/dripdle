// Canvas drawing. Pipes that are not turning live in a cached layer, so a
// frame only redraws the cache when a turn starts or ends.
import { E, N, S, W, bits, rotN, type Puzzle } from "./puzzle.ts";
import { CELL, armFill, drainLeft, type Drop, type Leak, type Water } from "./water.ts";

const PAD = 24, TOP = 150, BOT = 110;
const DS = [N, E, S, W];
const VEC: Record<number, [number, number]> = { [N]: [0, -1], [E]: [1, 0], [S]: [0, 1], [W]: [-1, 0] };
const ANG: Record<number, number> = { [N]: 0, [E]: Math.PI / 2, [S]: Math.PI, [W]: -Math.PI / 2 };
const C = {
  irond: "#1b0d20", iron: "#583a6b", ironl: "#8a68a0", dry: "#2c1534",
  water: "#38b6ff", hi: "#c8f2ff", tank: "#2a1430", grate: "#0c0509",
};

export interface View {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  cache: HTMLCanvasElement;
  dirty: boolean;
  scale: number;
  VW: number;
  VH: number;
  p: Puzzle | null;
}

export interface Frame {
  p: Puzzle;
  turns: number[];
  turning: { has(i: number): boolean; keys(): Iterable<number> };
  st: Water;
  now: number;
  focus: number;
  /** Current angle of a piece in degrees, mid-turn included. */
  angle: (i: number) => number;
}

export const create = (canvas: HTMLCanvasElement): View => ({
  canvas, ctx: canvas.getContext("2d")!, cache: document.createElement("canvas"),
  dirty: true, scale: 1, VW: 1, VH: 1, p: null,
});

export function layout(b: View, p: Puzzle) {
  b.p = p;
  b.VW = p.w * 100 + PAD * 2;
  b.VH = TOP + p.h * 100 + BOT;
  fit(b);
}

// Fit the board inside its stage at the largest size that keeps its shape.
export function fit(b: View) {
  const stage = b.canvas.parentElement!;
  const w = Math.max(1, Math.min(stage.clientWidth, (stage.clientHeight * b.VW) / b.VH));
  b.canvas.style.width = `${w}px`;
  b.canvas.style.height = `${(w * b.VH) / b.VW}px`;
  const r = Math.min(2, window.devicePixelRatio || 1);
  b.canvas.width = b.cache.width = Math.round(w * r);
  b.canvas.height = b.cache.height = Math.round((w * r * b.VH) / b.VW);
  b.scale = b.canvas.width / b.VW;
  b.dirty = true;
}

const center = (p: Puzzle, i: number): [number, number] => [PAD + (i % p.w) * 100 + 50, TOP + ((i / p.w) | 0) * 100 + 50];

export function pick(b: View, px: number, py: number) {
  const r = b.canvas.getBoundingClientRect(), p = b.p!;
  const x = Math.floor((((px - r.left) / r.width) * b.VW - PAD) / 100);
  const y = Math.floor((((py - r.top) / r.height) * b.VH - TOP) / 100);
  return x >= 0 && x < p.w && y >= 0 && y < p.h ? y * p.w + x : -1;
}

function arms(ctx: CanvasRenderingContext2D, m: number) {
  ctx.beginPath();
  for (const d of DS) {
    if (!(m & d)) continue;
    ctx.moveTo(0, 0);
    ctx.lineTo(VEC[d]![0] * 50, VEC[d]![1] * 50);
  }
  ctx.stroke();
}

function dot(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
}

function pipe(ctx: CanvasRenderingContext2D, m: number, x: number, y: number, a: number) {
  const tee = bits(m) > 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.lineCap = "butt";
  ctx.strokeStyle = ctx.fillStyle = C.irond;
  ctx.lineWidth = 30;
  arms(ctx, m);
  dot(ctx, tee ? 20 : 15);
  ctx.strokeStyle = ctx.fillStyle = C.iron;
  ctx.lineWidth = 22;
  arms(ctx, m);
  dot(ctx, tee ? 16 : 11);
  ctx.lineWidth = 2;
  for (const d of DS) {
    if (!(m & d)) continue;
    ctx.save();
    ctx.rotate(ANG[d]!);
    ctx.fillStyle = C.ironl;
    ctx.strokeStyle = C.irond;
    ctx.beginPath();
    ctx.roundRect(-19, -47, 38, 11, 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = ctx.fillStyle = C.dry;
  ctx.lineWidth = 8;
  arms(ctx, m);
  dot(ctx, tee ? 6 : 4);
  ctx.restore();
}

function stub(ctx: CanvasRenderingContext2D, x: number, y1: number, y2: number, wet: boolean) {
  for (const [lw, col] of [[30, C.irond], [22, C.iron], [8, wet ? C.water : C.dry]] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x, y1);
    ctx.lineTo(x, y2);
    ctx.stroke();
  }
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[], fill: string | CanvasGradient) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

// Tank, valve and drain grate. They never move, so they go in the cache.
function fixtures(ctx: CanvasRenderingContext2D, p: Puzzle) {
  const sx = PAD + p.s * 100 + 50, vx = PAD + p.t * 100 + 50, by = TOP + p.h * 100;
  stub(ctx, sx, 92, TOP, true);
  box(ctx, sx - 72, 12, 144, 86, 14, C.irond);
  box(ctx, sx - 65, 19, 130, 72, 10, C.tank);
  const g = ctx.createLinearGradient(0, 42, 0, 91);
  g.addColorStop(0, "#4fc4ff");
  g.addColorStop(1, "#1667a8");
  box(ctx, sx - 65, 42, 130, 49, [0, 0, 10, 10], g);
  ctx.fillStyle = C.hi;
  ctx.fillRect(sx - 65, 42, 130, 3);
  ctx.fillStyle = C.ironl;
  for (const [dx, dy] of [[-58, 26], [58, 26], [-58, 84], [58, 84]] as const) {
    ctx.beginPath();
    ctx.arc(sx + dx, dy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = C.ironl;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(sx, 122, 17, 0, Math.PI * 2);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 4;
    ctx.moveTo(sx - Math.cos(a) * 17, 122 - Math.sin(a) * 17);
    ctx.lineTo(sx + Math.cos(a) * 17, 122 + Math.sin(a) * 17);
  }
  ctx.stroke();

  stub(ctx, vx, by, by + 48, false);
  box(ctx, vx - 52, by + 46, 104, 32, 8, C.irond);
  box(ctx, vx - 45, by + 52, 90, 20, 6, C.grate);
  ctx.strokeStyle = C.iron;
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let dx = -30; dx <= 30; dx += 15) {
    ctx.moveTo(vx + dx, by + 53);
    ctx.lineTo(vx + dx, by + 71);
  }
  ctx.stroke();
}

export function draw(b: View, v: Frame) {
  const { ctx, cache, scale } = b, { p, st, now, turns } = v;
  if (b.dirty) {
    const c = cache.getContext("2d")!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cache.width, cache.height);
    c.setTransform(scale, 0, 0, scale, 0, 0);
    fixtures(c, p);
    p.base.forEach((m, i) => {
      if (v.turning.has(i)) return;
      const [x, y] = center(p, i);
      pipe(c, m, x, y, (turns[i]! * Math.PI) / 2);
    });
    b.dirty = false;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, b.canvas.width, b.canvas.height);
  ctx.drawImage(cache, 0, 0);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  for (const i of v.turning.keys()) {
    const [x, y] = center(p, i);
    pipe(ctx, p.base[i]!, x, y, (v.angle(i) * Math.PI) / 180);
  }

  ctx.lineCap = "butt";
  ctx.strokeStyle = C.water;
  ctx.lineWidth = 9;
  for (let i = 0; i < p.base.length; i++) {
    if (isNaN(st.drainAt[i]!)) continue;
    const k = drainLeft(st, i, now);
    if (k <= 0) continue;
    const [x, y] = center(p, i);
    ctx.globalAlpha = k;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((v.angle(i) * Math.PI) / 180);
    arms(ctx, p.base[i]!);
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  const wet = new Path2D(), dots = new Path2D();
  for (let i = 0; i < p.base.length; i++) {
    if (isNaN(st.arrive[i]!) || now < st.arrive[i]!) continue;
    const [x, y] = center(p, i), m = rotN(p.base[i]!, turns[i]!);
    for (const d of DS) {
      if (!(m & d)) continue;
      const f = armFill(st, i, d, now);
      if (f <= 0) continue;
      const [vx, vy] = VEC[d]!, entry = d === st.entry[i];
      const a = entry ? 50 : 0, e = entry ? 50 - 50 * f : 50 * f;
      wet.moveTo(x + vx * a, y + vy * a);
      wet.lineTo(x + vx * e, y + vy * e);
    }
    if (armFill(st, i, st.entry[i]!, now) >= 1) {
      const r = bits(m) > 2 ? 7 : 4.5;
      dots.moveTo(x + r, y);
      dots.arc(x, y, r, 0, Math.PI * 2);
    }
  }
  if (now >= st.ventAt) {
    const vx = PAD + p.t * 100 + 50, by = TOP + p.h * 100;
    const f = Math.min(1, (now - st.ventAt) / (CELL / 2));
    wet.moveTo(vx, by);
    wet.lineTo(vx, by + 50 * f);
    if (f >= 1) box(ctx, vx - 45, by + 52, 90, 20, 6, "rgba(56,182,255,.55)");
  }
  ctx.strokeStyle = C.water;
  ctx.lineWidth = 9;
  ctx.stroke(wet);
  ctx.fillStyle = C.water;
  ctx.fill(dots);
  ctx.strokeStyle = C.hi;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 2.5;
  ctx.stroke(wet);

  if (st.drops.length) {
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = C.water;
    ctx.beginPath();
    for (const q of st.drops) {
      ctx.moveTo(q.x + q.r, q.y);
      ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (v.focus >= 0) {
    const [x, y] = center(p, v.focus);
    ctx.strokeStyle = C.hi;
    ctx.lineWidth = 3;
    ctx.strokeRect(x - 48, y - 48, 96, 96);
  }
}

// One drop from an open end: out along the pipe with some spread, then gravity.
export function spray(p: Puzzle, l: Leak): Drop {
  const [x, y] = center(p, l.c), [vx, vy] = VEC[l.d]!;
  const sp = 150 + Math.random() * 90, j = (Math.random() - 0.5) * 70;
  return {
    x: x + vx * 50, y: y + vy * 50,
    vx: vx * sp - vy * j, vy: vy * sp + vx * j,
    r: 2 + Math.random() * 2.2, life: 1.6, floor: TOP + p.h * 100 + BOT,
  };
}
