import "@fontsource/cinzel/600.css";
import "@fontsource/cinzel/700.css";
import "@fontsource-variable/inter";
import "./style.css";
import { fixFor, generate, parOf, type Puzzle } from "./puzzle.ts";
import * as Water from "./water.ts";
import * as Board from "./board.ts";
import * as Sound from "./sound.ts";
import * as Stats from "./stats.ts";
import { decode, label, numberOf, streak } from "./daily.ts";
import { archive, today } from "./data/index.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const stage = document.querySelector<HTMLDivElement>("#stage")!;
const msg = document.querySelector<HTMLParagraphElement>("#msg")!;
const levelName = document.querySelector<HTMLElement>("#level-name")!;
const levelText = document.querySelector<HTMLSpanElement>("#level")!;
const tagText = document.querySelector<HTMLElement>("#tag")!;
const movesText = document.querySelector<HTMLSpanElement>("#moves")!;
const parText = document.querySelector<HTMLSpanElement>("#par")!;
const timeText = document.querySelector<HTMLElement>("#time")!;
const undoBtn = document.querySelector<HTMLButtonElement>("#undo")!;
const hintBtn = document.querySelector<HTMLButtonElement>("#hint")!;
const solveBtn = document.querySelector<HTMLButtonElement>("#solve")!;
const restartBtn = document.querySelector<HTMLButtonElement>("#restart")!;
const menuBtn = document.querySelector<HTMLButtonElement>("#menu")!;
const titleScreen = document.querySelector<HTMLElement>("#title")!;
const dailyBtn = document.querySelector<HTMLButtonElement>("#daily")!;
const streakText = document.querySelector<HTMLParagraphElement>("#streak")!;
const pastHead = document.querySelector<HTMLHeadingElement>("#past-head")!;
const pastGrid = document.querySelector<HTMLDivElement>("#past")!;
const playBtn = document.querySelector<HTMLButtonElement>("#play")!;
const levelGrid = document.querySelector<HTMLDivElement>("#levels")!;
const soundBtn = document.querySelector<HTMLButtonElement>("#sound")!;
const winScreen = document.querySelector<HTMLElement>("#win")!;
const winTitle = document.querySelector<HTMLHeadingElement>("#win-title")!;
const winStars = document.querySelector<HTMLDivElement>("#win-stars")!;
const winMoves = document.querySelector<HTMLElement>("#win-moves")!;
const winTime = document.querySelector<HTMLElement>("#win-time")!;
const winNote = document.querySelector<HTMLParagraphElement>("#win-note")!;
const chart = document.querySelector<HTMLDivElement>("#chart")!;
const shareBtn = document.querySelector<HTMLButtonElement>("#share")!;
const nextBtn = document.querySelector<HTMLButtonElement>("#next")!;
const replayBtn = document.querySelector<HTMLButtonElement>("#replay")!;
const winMenuBtn = document.querySelector<HTMLButtonElement>("#win-menu")!;
const winCloseBtn = document.querySelector<HTMLButtonElement>("#win-close")!;

const ROT = 0.16, KEY = "dripdle", SHOWN = 30, GEN = 4;

/** Which board is on screen. Each slot keeps one board in progress. */
type Mode =
  | { slot: "level"; id: string; level: number }
  | { slot: "daily" | "past"; id: string; date: string };

interface Result {
  stars: number;
  moves: number;
  secs: number;
  hints: number;
  /** Solved on the day it was the daily board. Only these count for the streak. */
  live?: boolean;
}

interface Progress {
  id: string;
  turns: number[];
  moves: number;
  secs: number;
  hist: [number, number][];
  hints: number;
}

interface Save {
  unlocked: number;
  best: Record<string, Result>;
  days: Record<string, Result>;
  cur: Partial<Record<Mode["slot"], Progress>>;
  muted: boolean;
  gen: number;
}

const save = load();
const view = Board.create(canvas);
const turning = new Map<number, { from: number; to: number; t0: number }>();
const now = () => performance.now() / 1000;

let mode: Mode, p: Puzzle, turns: number[], par: number, st: Water.Water;
let moves = 0, secs = 0, hints = 0, hist: [number, number][] = [];
let won = false, solved = false, focus = -1;
let timer = 0, raf = 0, last = 0;

function load(): Save {
  let s: Partial<Save> = {};
  try {
    s = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Save>;
  } catch {
    s = {};
  }
  // A board in progress only fits the generator it was made with. Unlocks,
  // stars and daily results stay.
  if (s.gen !== GEN) s.cur = {};
  return { unlocked: 1, best: {}, days: {}, cur: {}, muted: false, ...s, gen: GEN };
}

function store() {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // private mode
  }
}

// Practice levels are fixed: the same number always gives the same board.
const sizeFor = (n: number): [number, number] =>
  n <= 3 ? [5, 6] : n <= 7 ? [6, 7] : n <= 12 ? [7, 8] : n <= 18 ? [8, 9] : [9, 10];
const seedFor = (n: number) => Math.imul(n, 2654435761) >>> 1;

const levelMode = (n: number): Mode => ({ slot: "level", id: `L${n}`, level: n });
const dayMode = (date: string): Mode => ({ slot: date === today?.date ? "daily" : "past", id: date, date });

function boardFor(m: Mode) {
  if (m.slot === "level") return generate(seedFor(m.level), ...sizeFor(m.level));
  return decode(m.date === today?.date ? today : archive[m.date]!);
}

const starsFor = () => {
  const n = moves <= par ? 3 : moves <= par + Math.ceil(par / 2) ? 2 : 1;
  return hints ? Math.min(2, n) : n;
};

const angleOf = (i: number, t: number) => {
  const r = turning.get(i);
  if (!r) return turns[i]! * 90;
  const k = Math.min(1, (t - r.t0) / ROT);
  return r.from + (r.to - r.from) * (1 - (1 - k) ** 3);
};

function start(m: Mode, fresh = false) {
  stopTimer();
  mode = m;
  p = boardFor(m);
  const saved = save.cur[m.slot];
  const r = !fresh && saved?.id === m.id && saved.turns.length === p.base.length ? saved : null;
  turns = r ? r.turns.slice() : p.start.slice();
  par = parOf(p, p.start);
  moves = r?.moves ?? 0;
  secs = r?.secs ?? 0;
  hist = r?.hist ?? [];
  hints = r?.hints ?? 0;
  won = false;
  solved = false;
  focus = -1;
  turning.clear();
  st = Water.create(p.base.length);
  Board.layout(view, p);
  Water.update(st, p, turns, now(), turning);
  persist();
  hud();
  show(null);
  wake();
}

function persist() {
  save.cur[mode.slot] = won || solved ? undefined : { id: mode.id, turns, moves, secs, hist, hints };
  store();
}

function wake() {
  if (raf) return;
  last = now();
  raf = requestAnimationFrame(frame);
}

function frame() {
  raf = 0;
  const t = now(), dt = Math.min(0.05, t - last);
  last = t;
  let ended = false;
  for (const [i, r] of turning) {
    if (t - r.t0 >= ROT) {
      turning.delete(i);
      ended = true;
    }
  }
  if (ended) {
    view.dirty = true;
    Water.update(st, p, turns, t, turning);
  }
  Water.step(st, t, dt, (l) => Board.spray(p, l));
  Board.draw(view, { p, turns, turning, st, now: t, focus, angle: (i) => angleOf(i, t) });
  const spraying = st.leaks.filter((l) => t >= l.at).length;
  Sound.water(t < st.fillEnd, spraying);
  if (!won && !turning.size && !st.leaks.length && t >= st.ventAt) win();
  if (turning.size || Water.busy(st, t)) raf = requestAnimationFrame(frame);
  else Sound.water(false, 0);
  status(spraying);
}

function spin(i: number, d: number) {
  const t = now();
  turning.set(i, { from: angleOf(i, t), to: (turns[i]! + d) * 90, t0: t });
  turns[i]! += d;
  view.dirty = true;
  Water.update(st, p, turns, t, turning);
  Sound.clank();
  wake();
}

function turn(i: number, d: number) {
  if (won || solved) return;
  spin(i, d);
  moves++;
  hist.push([i, d]);
  startTimer();
  persist();
  hud();
}

function undo() {
  if (won || solved || !hist.length) return;
  const [i, d] = hist.pop()!;
  spin(i, -d);
  moves = Math.max(0, moves - 1);
  persist();
  hud();
}

// Fix the top-most solution pipe that is still turned wrong.
function hint() {
  if (won || solved) return;
  const i = p.base.findIndex((m, j) => p.net[j] && !turning.has(j) && fixFor(m, turns[j]!) !== 0);
  if (i < 0) return;
  const k = fixFor(p.base[i]!, turns[i]!);
  spin(i, k);
  hints++;
  moves += Math.abs(k);
  startTimer();
  persist();
  hud();
}

// Turn every solution pipe into place, top row first. Scores nothing.
function solve() {
  if (won || solved) return;
  solved = true;
  persist();
  const board = p;
  board.base.forEach((m, i) => {
    const k = board.net[i] ? fixFor(m, turns[i]!) : 0;
    // The board can change before a delayed turn fires, skip it then.
    if (k) setTimeout(() => p === board && spin(i, k), ((i / board.w) | 0) * 90);
  });
  hud();
}

const better = (a: Result, b?: Result) => !b || a.stars > b.stars || (a.stars === b.stars && a.moves < b.moves);

function win() {
  won = true;
  stopTimer();
  Sound.win();
  const result: Result = { stars: solved ? 0 : starsFor(), moves, secs, hints };
  let prev: Result | undefined;
  if (!solved && mode.slot === "level") {
    prev = save.best[mode.level];
    if (better(result, prev)) save.best[mode.level] = result;
    save.unlocked = Math.max(save.unlocked, mode.level + 1);
  } else if (!solved) {
    prev = save.days[mode.id];
    result.live = prev?.live || mode.slot === "daily";
    if (better(result, prev)) save.days[mode.id] = result;
    else if (result.live) prev!.live = true;
    if (mode.slot === "daily") Stats.report(mode.id, moves, par, hints);
  }
  persist();
  setTimeout(() => showWin(result.stars, prev), 900);
}

function startTimer() {
  if (timer) return;
  timer = window.setInterval(() => {
    secs++;
    timeText.textContent = fmt(secs);
  }, 1000);
}

function stopTimer() {
  clearInterval(timer);
  timer = 0;
}

const fmt = (n: number) => `${(n / 60) | 0}:${String(n % 60).padStart(2, "0")}`;

const SVG = "http://www.w3.org/2000/svg";
function starIcon(on: boolean) {
  const svg = document.createElementNS(SVG, "svg"), path = document.createElementNS(SVG, "path");
  svg.setAttribute("class", on ? "star on" : "star");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", "M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z");
  svg.append(path);
  return svg;
}
const stars = (n: number) => [1, 2, 3].map((k) => starIcon(k <= n));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  return e;
}

function hud() {
  const daily = mode.slot !== "level";
  levelName.textContent = daily ? "Daily" : "Level";
  levelText.textContent = mode.slot === "level" ? String(mode.level) : `#${numberOf(mode.date)}`;
  tagText.textContent = p.vault ? " vault" : " mega";
  tagText.hidden = !p.vault && !p.mega;
  movesText.textContent = String(moves);
  parText.textContent = String(par);
  timeText.textContent = fmt(secs);
  undoBtn.disabled = !hist.length || won || solved;
  hintBtn.disabled = won || solved;
  solveBtn.disabled = won || solved;
  // Daily boards have no give-up button, the graph would mean nothing.
  solveBtn.hidden = daily;
}

function status(spraying: number) {
  msg.textContent = won ? "The water reached the drain."
    : spraying ? `Water leaks from ${spraying} open ${spraying === 1 ? "end" : "ends"}.`
    : st.fillEnd > now() ? "The water is moving."
    : "Turn the pipes to carry the water down.";
}

function show(screen: HTMLElement | null) {
  titleScreen.hidden = screen !== titleScreen;
  winScreen.hidden = screen !== winScreen;
  screen?.querySelector("button")?.focus();
}

const liveDays = () => Object.fromEntries(Object.entries(save.days).filter(([, r]) => r.live));

function dayButton(date: string) {
  const b = el("button"), r = save.days[date];
  b.dataset.date = date;
  b.setAttribute("aria-label", `Board ${numberOf(date)}, ${label(date)}`);
  const stars_ = el("span");
  if (r) stars_.append(...stars(r.stars));
  b.append(el("b", `#${numberOf(date)}`), stars_);
  return b;
}

function showTitle() {
  stopTimer();
  const cur = save.cur.level, next = cur ? Number(cur.id.slice(1)) : save.unlocked;
  playBtn.textContent = cur ? `Continue level ${next}` : `Play level ${next}`;
  playBtn.onclick = () => go(() => start(levelMode(next)));

  if (today) {
    const done = save.days[today.date], vault = today.vault;
    const tag = el("span");
    if (done) tag.append(...stars(done.stars));
    else tag.textContent = vault ? "Vault day" : save.cur.daily?.id === today.date ? "In progress" : "New";
    dailyBtn.replaceChildren(el("b", `Daily #${numberOf(today.date)}, ${label(today.date)}`), tag);
    dailyBtn.classList.toggle("vault", vault);
    dailyBtn.disabled = false;
    const n = streak(liveDays(), today.date);
    streakText.textContent = n ? `Streak: ${n} ${n === 1 ? "day" : "days"}` : "Solve the daily board to start a streak.";
  } else {
    dailyBtn.replaceChildren(el("b", "No daily board today"));
    dailyBtn.disabled = true;
    streakText.textContent = "";
  }

  const past = Object.keys(archive).sort().reverse();
  pastHead.hidden = pastGrid.hidden = !past.length;
  pastGrid.replaceChildren(...past.map(dayButton));

  const count = Math.max(SHOWN, save.unlocked);
  levelGrid.replaceChildren(...Array.from({ length: count }, (_, i) => {
    const n = i + 1, b = el("button"), best = save.best[n], locked = n > save.unlocked;
    b.dataset.level = String(n);
    b.disabled = locked;
    b.setAttribute("aria-label", `Level ${n}${locked ? ", locked" : ""}`);
    const s = el("span");
    if (best) s.append(...stars(best.stars));
    b.append(el("b", String(n)), s);
    return b;
  }));
  show(titleScreen);
}

function shareText(n: number) {
  if (mode.slot === "level") return "";
  const tag = p.vault ? " (vault day)" : "";
  const help = hints ? `, ${hints} ${hints === 1 ? "hint" : "hints"}` : "";
  return `Dripdle #${numberOf(mode.date)}${tag}\n${"★".repeat(n)}${"☆".repeat(3 - n)} ${moves} moves, par ${par}, ${fmt(secs)}${help}\n${location.origin}`;
}

function untilNext() {
  if (!today?.nextAt) return "";
  const mins = Math.max(0, Math.round((Date.parse(today.nextAt) - Date.now()) / 60000));
  return `Next board in ${(mins / 60) | 0}h ${mins % 60}m.`;
}

function showWin(n: number, prev?: Result) {
  winTitle.textContent = mode.slot === "level" ? `Level ${mode.level} cleared`
    : p.vault ? "Vault cleared" : `Daily #${numberOf(mode.date)} cleared`;
  winStars.replaceChildren(...stars(n));
  winMoves.textContent = `${moves} (par ${par})`;
  winTime.textContent = fmt(secs);
  winNote.textContent = solved ? "The Solve button finished this board, so it gets no stars."
    : hints ? `You used ${hints} ${hints === 1 ? "hint" : "hints"}, so the most is two stars.`
    : prev && n > prev.stars ? "New best."
    : mode.slot === "daily" ? `Streak: ${streak(liveDays(), mode.date)}. ${untilNext()}`
    : n < 3 ? `Finish in ${par} moves or fewer for three stars.` : "";
  nextBtn.textContent = mode.slot === "level" ? "Next level" : `Play level ${save.unlocked}`;
  shareBtn.hidden = mode.slot === "level" || solved;
  shareBtn.textContent = "Copy result";
  shareBtn.dataset.stars = String(n);

  chart.hidden = true;
  if (mode.slot !== "level") {
    const date = mode.date, mine = hints || solved ? null : moves - par;
    void Stats.load(date).then((s) => {
      if (mode.slot !== "level" && mode.date === date) Stats.render(chart, s, mine);
    });
  }
  show(winScreen);
}

// The first click also starts audio, browsers need a user gesture for that.
function go(fn: () => void) {
  Sound.init();
  fn();
}

function setMuted(m: boolean) {
  save.muted = m;
  Sound.setMuted(m);
  soundBtn.textContent = m ? "Sound off" : "Sound on";
  soundBtn.setAttribute("aria-pressed", String(!m));
  store();
}

canvas.addEventListener("pointerdown", () => {
  focus = -1;
});
canvas.addEventListener("click", (e) => {
  const i = Board.pick(view, e.clientX, e.clientY);
  if (i >= 0) go(() => turn(i, 1));
});
canvas.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  const i = Board.pick(view, e.clientX, e.clientY);
  if (i >= 0) go(() => turn(i, -1));
});
canvas.addEventListener("keydown", (e) => {
  const mv = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, [number, number]>)[e.key];
  if (mv) {
    e.preventDefault();
    if (focus < 0) focus = 0;
    else {
      const x = Math.max(0, Math.min(p.w - 1, (focus % p.w) + mv[0]));
      const y = Math.max(0, Math.min(p.h - 1, ((focus / p.w) | 0) + mv[1]));
      focus = y * p.w + x;
    }
    wake();
  } else if ((e.key === "Enter" || e.key === " ") && focus >= 0) {
    e.preventDefault();
    go(() => turn(focus, e.shiftKey ? -1 : 1));
  }
});

undoBtn.onclick = undo;
hintBtn.onclick = () => go(hint);
solveBtn.onclick = () => go(solve);
restartBtn.onclick = () => go(() => start(mode, true));
menuBtn.onclick = showTitle;
soundBtn.onclick = () => go(() => setMuted(!save.muted));
dailyBtn.onclick = () => {
  const date = today?.date;
  if (date) go(() => start(dayMode(date)));
};
pastGrid.onclick = (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button[data-date]");
  if (b) go(() => start(dayMode(b.dataset.date!)));
};
levelGrid.onclick = (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button[data-level]");
  if (b) go(() => start(levelMode(Number(b.dataset.level))));
};
nextBtn.onclick = () => go(() => start(levelMode(mode.slot === "level" ? mode.level + 1 : save.unlocked)));
replayBtn.onclick = () => go(() => start(mode, true));
winMenuBtn.onclick = showTitle;
shareBtn.onclick = async () => {
  try {
    await navigator.clipboard.writeText(shareText(Number(shareBtn.dataset.stars)));
    shareBtn.textContent = "Copied";
  } catch {
    shareBtn.textContent = "Copy failed";
  }
};
// Closing the result leaves the board on screen. Menu in the top bar goes on from there.
winCloseBtn.onclick = () => show(null);
winScreen.addEventListener("click", (e) => {
  if (e.target === winScreen) show(null);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !winScreen.hidden) show(null);
  else if (e.key === "Escape" && titleScreen.hidden) showTitle();
  if (e.key.toLowerCase() === "z" && (e.ctrlKey || e.metaKey) && titleScreen.hidden) {
    e.preventDefault();
    undo();
  }
});

new ResizeObserver(() => {
  if (!p) return;
  Board.fit(view);
  wake();
}).observe(stage);

setMuted(save.muted);
start(today ? dayMode(today.date) : levelMode(save.unlocked));
showTitle();
