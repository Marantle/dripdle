import "@fontsource/cinzel/600.css";
import "@fontsource/cinzel/700.css";
import "@fontsource-variable/inter";
import "./style.css";
import { fixFor, generate, parOf, type Puzzle } from "./puzzle.ts";
import * as Water from "./water.ts";
import * as Board from "./board.ts";
import * as Sound from "./sound.ts";
import * as Stats from "./stats.ts";
import { TIERS, dateOf, decode, label, numberOf, streak, tierName, type DailyBoard, type Tier } from "./daily.ts";
import { el } from "./dom.ts";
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
const todayHead = document.querySelector<HTMLHeadingElement>("#today-head")!;
const tierGrid = document.querySelector<HTMLDivElement>("#tiers")!;
const pastHead = document.querySelector<HTMLHeadingElement>("#past-head")!;
const pastList = document.querySelector<HTMLDivElement>("#past")!;
const playBtn = document.querySelector<HTMLButtonElement>("#play")!;
const levelGrid = document.querySelector<HTMLDivElement>("#levels")!;
const soundBtn = document.querySelector<HTMLButtonElement>("#sound")!;
const winScreen = document.querySelector<HTMLElement>("#win")!;
const winTitle = document.querySelector<HTMLHeadingElement>("#win-title")!;
const winMoves = document.querySelector<HTMLElement>("#win-moves")!;
const winTime = document.querySelector<HTMLElement>("#win-time")!;
const winNote = document.querySelector<HTMLParagraphElement>("#win-note")!;
const chart = document.querySelector<HTMLDivElement>("#chart")!;
const shareBtn = document.querySelector<HTMLButtonElement>("#share")!;
const nextBtn = document.querySelector<HTMLButtonElement>("#next")!;
const replayBtn = document.querySelector<HTMLButtonElement>("#replay")!;
const winMenuBtn = document.querySelector<HTMLButtonElement>("#win-menu")!;
const winCloseBtn = document.querySelector<HTMLButtonElement>("#win-close")!;

const ROT = 0.16, KEY = "dripdle", SHOWN = 30, GEN = 5, MAX_HINTS = 3;

/** Which board is on screen. */
type Mode = { kind: "level"; level: number } | { kind: "day"; date: string; tier: Tier };

interface Result {
  moves: number;
  /** Solved on the day it was the daily board. Only these count for the streak. */
  live?: boolean;
}

interface Progress {
  turns: number[];
  moves: number;
  secs: number;
  hist: [number, number][];
  hints: number;
}

interface Save {
  unlocked: number;
  best: Record<string, Result>;
  /** Daily results by board id, like 2026-12-05/hard. */
  days: Record<string, Result>;
  /** Boards in progress by board id, or L and the number for a level. */
  cur: Record<string, Progress>;
  muted: boolean;
  gen: number;
}

const boardsOf = (date: string) => (today && date === today.date ? today.boards : archive[date]);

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
    // bad JSON, start over
  }
  // A board in progress only fits the generator it was made with. Unlocks,
  // best results and daily results stay.
  if (s.gen !== GEN) s.cur = {};
  const out = { unlocked: 1, best: {}, days: {}, cur: {}, muted: false, ...s, gen: GEN };
  // Days that left the build take their unfinished boards with them.
  for (const id of Object.keys(out.cur)) if (!id.startsWith("L") && !boardsOf(id.slice(0, 10))) delete out.cur[id];
  return out;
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

const levelMode = (level: number): Mode => ({ kind: "level", level });
const dayMode = (date: string, tier: Tier): Mode => ({ kind: "day", date, tier });
const idOf = (m: Mode) => (m.kind === "level" ? `L${m.level}` : `${m.date}/${m.tier}`);
const isLive = (m: Mode) => m.kind === "day" && m.date === today?.date;

function boardFor(m: Mode) {
  if (m.kind === "level") return generate(seedFor(m.level), ...sizeFor(m.level));
  return decode(boardsOf(m.date)![TIERS.indexOf(m.tier)]!);
}

const angleOf = (i: number, t: number) => {
  const r = turning.get(i);
  if (!r) return turns[i]! * 90;
  const k = Math.min(1, (t - r.t0) / ROT);
  return r.from + (r.to - r.from) * (1 - (1 - k) ** 3);
};

function start(m: Mode, fresh = false) {
  stopTimer();
  mode = m;
  // Daily boards get their own address, so a link opens that board.
  history.replaceState(null, "", m.kind === "day" ? `/${numberOf(m.date)}/${m.tier}` : "/");
  p = boardFor(m);
  const saved = fresh ? undefined : save.cur[idOf(m)];
  const r = saved?.turns.length === p.base.length ? saved : null;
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
  const id = idOf(mode);
  if (won || solved) delete save.cur[id];
  else save.cur[id] = { turns, moves, secs, hist, hints };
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
  if (!won && !turning.size && !st.leaks.length && !st.dry && t >= st.ventAt) win();
  // Leaks spray for as long as they are open. Behind a menu nobody sees that,
  // so the loop rests until the menu closes.
  const moving = (turning.size > 0 || Water.busy(st, t)) && titleScreen.hidden && winScreen.hidden;
  if (moving) raf = requestAnimationFrame(frame);
  Sound.water(moving && t < st.fillEnd, moving ? spraying : 0);
  status(spraying, t);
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
  if (won || solved || !p.base[i]) return;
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
  moves--;
  persist();
  hud();
}

// Fix the top-most solution pipe that is still turned wrong.
function hint() {
  if (won || solved || hints >= MAX_HINTS) return;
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
    // If the board changes before a delayed turn fires, skip the turn.
    if (k) setTimeout(() => p === board && spin(i, k), ((i / board.w) | 0) * 90);
  });
  hud();
}

const better = (a: Result, b?: Result) => !b || a.moves < b.moves;

function win() {
  won = true;
  stopTimer();
  Sound.win();
  const result: Result = { moves };
  let prev: Result | undefined;
  if (!solved && mode.kind === "level") {
    prev = save.best[mode.level];
    if (better(result, prev)) save.best[mode.level] = result;
    save.unlocked = Math.max(save.unlocked, mode.level + 1);
  } else if (!solved) {
    const id = idOf(mode), live = isLive(mode);
    prev = save.days[id];
    result.live = prev?.live || live;
    if (better(result, prev)) save.days[id] = result;
    else if (result.live) prev!.live = true;
    if (live) Stats.report(id, moves, par, hints);
  }
  persist();
  setTimeout(() => showWin(prev), 900);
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

function hud() {
  levelName.textContent = mode.kind === "day" ? tierName(mode.tier) : "Level";
  levelText.textContent = mode.kind === "day" ? `#${numberOf(mode.date)}` : String(mode.level);
  const tag = p.kind === "full" ? "" : p.kind;
  tagText.textContent = ` ${tag}`;
  tagText.hidden = !tag;
  movesText.textContent = String(moves);
  parText.textContent = String(par);
  timeText.textContent = fmt(secs);
  undoBtn.disabled = !hist.length || won || solved;
  hintBtn.disabled = won || solved || hints >= MAX_HINTS;
  hintBtn.textContent = `Hint (${MAX_HINTS - hints})`;
  solveBtn.disabled = won || solved;
  // Daily boards have no give-up button because the graph would mean nothing.
  solveBtn.hidden = mode.kind === "day";
}

function status(spraying: number, t: number) {
  const text = won ? "The water reached the drain."
    : spraying ? `Water leaks from ${spraying} open ${spraying === 1 ? "end" : "ends"}.`
    : st.fillEnd > t ? "The water is moving."
    : st.dry ? `${st.dry} ${st.dry === 1 ? "pipe is" : "pipes are"} still dry.`
    : "Turn the pipes to carry the water down.";
  // A live region, so only touch it when the words change.
  if (msg.textContent !== text) msg.textContent = text;
}

function show(screen: HTMLElement | null) {
  titleScreen.hidden = screen !== titleScreen;
  winScreen.hidden = screen !== winScreen;
  screen?.querySelector("button")?.focus();
  if (!screen) wake();
}

// Dates with a live win on this tier, for its streak.
function liveDays(tier: Tier) {
  const out: Record<string, true> = {};
  for (const [id, r] of Object.entries(save.days)) if (r.live && id.endsWith(`/${tier}`)) out[id.slice(0, 10)] = true;
  return out;
}

function tile(name: string, aria: string, r?: Result) {
  const b = el("button");
  b.setAttribute("aria-label", aria);
  b.append(el("b", name), el("small", r ? `${r.moves} moves` : ""));
  return b;
}

function dayButton(b: HTMLButtonElement, date: string, k: number, board: DailyBoard) {
  b.dataset.date = date;
  b.dataset.tier = TIERS[k]!;
  b.classList.toggle("vault", board.kind === "vault");
  return b;
}

function tierButton(date: string, board: DailyBoard, k: number) {
  const tier = TIERS[k]!, id = `${date}/${tier}`, done = save.days[id], n = streak(liveDays(tier), date);
  const state = done ? `Solved in ${done.moves} moves` : save.cur[id]?.moves ? "In progress" : board.kind === "vault" ? "Vault" : "New";
  const b = el("button", undefined, "daily");
  b.append(el("b", tierName(tier)), el("span", state), el("small", n ? `Streak ${n}` : ""));
  return dayButton(b, date, k, board);
}

function pastRow(date: string) {
  const row = el("div", undefined, "past-day");
  row.append(el("span", `#${numberOf(date)}, ${label(date)}`), ...archive[date]!.map((board, k) => {
    const name = tierName(TIERS[k]!);
    const b = tile(name, `Board ${numberOf(date)} ${name}, ${label(date)}`, save.days[`${date}/${TIERS[k]}`]);
    return dayButton(b, date, k, board);
  }));
  return row;
}

function showTitle() {
  stopTimer();
  const next = save.unlocked;
  playBtn.textContent = `${save.cur[`L${next}`] ? "Continue" : "Play"} level ${next}`;
  playBtn.onclick = () => go(() => start(levelMode(next)));

  const t = today;
  todayHead.textContent = t ? `Daily #${numberOf(t.date)}, ${label(t.date)}` : "No daily boards today";
  tierGrid.replaceChildren(...(t ? t.boards.map((b, k) => tierButton(t.date, b, k)) : []));

  const past = Object.keys(archive).sort().reverse();
  pastHead.hidden = pastList.hidden = !past.length;
  pastList.replaceChildren(...past.map(pastRow));

  const count = Math.max(SHOWN, save.unlocked);
  levelGrid.replaceChildren(...Array.from({ length: count }, (_, i) => {
    const n = i + 1, locked = n > save.unlocked;
    const b = tile(String(n), `Level ${n}${locked ? ", locked" : ""}`, save.best[n]);
    b.dataset.level = String(n);
    b.disabled = locked;
    return b;
  }));
  show(titleScreen);
}

function shareText() {
  if (mode.kind !== "day") return "";
  const n = numberOf(mode.date), vault = p.kind === "vault" ? " (vault)" : "";
  const help = hints ? `, ${hints} ${hints === 1 ? "hint" : "hints"}` : "";
  return `Dripdle #${n} ${tierName(mode.tier)}${vault}\n${moves} moves, par ${par}, ${fmt(secs)}${help}\n${location.origin}/${n}/${mode.tier}`;
}

// After a daily board comes the next tier of the same day, then practice.
function nextMode(): Mode {
  if (mode.kind === "level") return levelMode(mode.level + 1);
  const k = TIERS.indexOf(mode.tier);
  return k < TIERS.length - 1 ? dayMode(mode.date, TIERS[k + 1]!) : levelMode(save.unlocked);
}

function untilNext() {
  if (!today?.nextAt) return "";
  const mins = Math.max(0, Math.round((Date.parse(today.nextAt) - Date.now()) / 60000));
  return `Next board in ${(mins / 60) | 0}h ${mins % 60}m.`;
}

function showWin(prev?: Result) {
  winTitle.textContent = mode.kind === "level" ? `Level ${mode.level} cleared`
    : `${p.kind === "vault" ? "Vault" : tierName(mode.tier)} #${numberOf(mode.date)} cleared`;
  winMoves.textContent = `${moves} (par ${par})`;
  winTime.textContent = fmt(secs);
  winNote.textContent = solved ? "The Solve button finished this board."
    : mode.kind === "day" && isLive(mode) ? `${tierName(mode.tier)} streak: ${streak(liveDays(mode.tier), mode.date)}. ${untilNext()}`
    : prev && moves < prev.moves ? `New best, ${prev.moves - moves} fewer moves than before.`
    : moves === par ? "You matched par." : "";
  const next = nextMode();
  nextBtn.textContent = next.kind === "day" ? `Play ${tierName(next.tier)}` : `Play level ${next.level}`;
  shareBtn.hidden = mode.kind === "level" || solved;
  shareBtn.textContent = "Copy result";

  chart.hidden = true;
  if (mode.kind === "day") {
    const id = idOf(mode), mine = hints || solved ? null : moves - par;
    void Stats.load(id).then((s) => {
      if (idOf(mode) === id) Stats.render(chart, s, mine, par);
    });
  }
  show(winScreen);
}

// The first click also starts audio.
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
  const i = Board.pick(view, p, e.clientX, e.clientY);
  if (i >= 0) go(() => turn(i, 1));
});
canvas.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  const i = Board.pick(view, p, e.clientX, e.clientY);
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
titleScreen.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button[data-tier], button[data-level]");
  if (!b) return;
  const { date, tier, level } = b.dataset;
  go(() => start(level ? levelMode(Number(level)) : dayMode(date!, tier as Tier)));
});
nextBtn.onclick = () => go(() => start(nextMode()));
replayBtn.onclick = () => go(() => start(mode, true));
winMenuBtn.onclick = showTitle;
shareBtn.onclick = async () => {
  try {
    await navigator.clipboard.writeText(shareText());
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
// dripdle.app/12/hard opens the hard board of day 12, and /12 its easy one.
// Future days are not in the build, so their numbers fall back to the title screen.
function linkedMode() {
  const [, n, tier = "easy"] = /^[/](\d+)(?:[/]([a-z]+))?[/]?$/.exec(location.pathname) ?? [];
  const date = n ? dateOf(Number(n)) : "";
  return boardsOf(date) && (TIERS as readonly string[]).includes(tier) ? dayMode(date, tier as Tier) : null;
}

const linked = linkedMode();
if (linked) start(linked);
else {
  start(today ? dayMode(today.date, "easy") : levelMode(save.unlocked));
  showTitle();
}
