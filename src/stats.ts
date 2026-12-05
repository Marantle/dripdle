import { el } from "./dom.ts";

// Everyone's results for one daily board, drawn as bars of moves over par.
export interface DayStats {
  /** Players by moves over par, hinted results left out. */
  over: Record<string, number>;
}

const MAX_COLS = 24;

/** Sends one result per board. Only today's boards count. */
export function report(board: string, moves: number, par: number, hints: number) {
  const key = `dripdle-sent-${board}`;
  if (localStorage.getItem(key)) return;
  localStorage.setItem(key, "1");
  fetch("/api/stats", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ board, moves, par, hints }),
  }).catch(() => {});
}

export async function load(board: string): Promise<DayStats | null> {
  try {
    const res = await fetch(`/api/stats?board=${board}`);
    if (res.ok) return (await res.json()) as DayStats;
  } catch {
    // offline, or vite dev with no functions
  }
  return import.meta.env.DEV ? mock() : null;
}

const mock = (): DayStats => ({
  over: Object.fromEntries([9, 22, 31, 27, 20, 14, 10, 7, 5, 4, 3, 2, 2, 1, 1].map((n, i) => [i, n])),
});

/**
 * Columns from left to right, from par up to 3x par or the worst result,
 * whichever is further, so you can see where you sit in the crowd. A wide
 * range groups several move counts into one column.
 */
export function render(box: HTMLElement, stats: DayStats | null, mine: number | null, par: number) {
  box.replaceChildren();
  box.hidden = !stats;
  if (!stats) return;

  const counts = Object.entries(stats.over).map(([k, n]) => [Number(k), n] as const);
  const total = counts.reduce((a, [, n]) => a + n, 0);
  const span = Math.max(2 * par, mine ?? 0, ...counts.map(([k]) => k)) + 1;
  const width = Math.ceil(span / MAX_COLS);
  const cols = Math.ceil(span / width);
  const bars = Array.from({ length: cols }, () => 0);
  for (const [k, n] of counts) bars[Math.floor(k / width)]! += n;
  const most = Math.max(1, ...bars);
  const you = mine === null ? -1 : Math.floor(mine / width);
  const every = Math.ceil(cols / 6);

  const head = el("p", total === 1 ? "1 player solved it" : `${total} players solved it`, "chart-head");
  const plot = el("div", undefined, "hist");
  plot.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  bars.forEach((n, i) => {
    const from = par + i * width, to = from + width - 1;
    const col = el("div", undefined, i === you ? "col you" : "col");
    col.title = `${width > 1 ? `${from} to ${to}` : from} moves: ${n} ${n === 1 ? "player" : "players"}`;
    const bar = el("b");
    bar.style.height = `${n ? Math.max(3, (n / most) * 100) : 0}%`;
    const shown = i === you || (i % every === 0 && (you < 0 || Math.abs(i - you) > 1));
    col.append(bar, el("span", shown ? String(from) : ""));
    plot.append(col);
  });

  const behind = counts.reduce((a, [k, n]) => (mine !== null && k > mine ? a + n : a), 0);
  const foot = !total ? "No results yet. You're the first."
    : mine !== null ? `You used fewer moves than ${Math.round((behind / total) * 100)}% of players.`
    : "Results with hints aren't in the graph.";
  box.append(head, plot, el("p", "Moves", "chart-axis"), el("p", foot, "chart-foot"));
}
