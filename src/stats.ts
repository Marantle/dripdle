// Everyone's results for one daily board, drawn as bars of moves over par.
export interface DayStats {
  date: string;
  plays: number;
  /** Players by moves over par, hinted results left out. */
  over: Record<string, number>;
}

const MAX_COLS = 24;

/** Sends one result per board. Today's board only, past boards do not count. */
export function report(date: string, moves: number, par: number, hints: number) {
  const key = `dripdle-sent-${date}`;
  if (localStorage.getItem(key)) return;
  localStorage.setItem(key, "1");
  fetch("/api/stats", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ date, moves, par, hints }),
  }).catch(() => {});
}

export async function load(date: string): Promise<DayStats | null> {
  try {
    const res = await fetch(`/api/stats?date=${date}`);
    if (res.ok) return (await res.json()) as DayStats;
  } catch {
    // offline, or vite dev with no functions
  }
  return import.meta.env.DEV ? mock(date) : null;
}

function mock(date: string): DayStats {
  const over: Record<string, number> = {};
  [9, 22, 31, 27, 20, 14, 10, 7, 5, 4, 3, 2, 2, 1, 1].forEach((n, i) => (over[i] = n));
  return { date, plays: 118, over };
}

/**
 * Columns from left to right, from par up to 3x par or the worst result,
 * whichever is further, so you can see where you sit in the crowd. A wide
 * range groups several move counts into one column.
 */
export function render(el: HTMLElement, stats: DayStats | null, mine: number | null, par: number) {
  el.replaceChildren();
  if (!stats) {
    el.hidden = true;
    return;
  }
  el.hidden = false;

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

  const head = document.createElement("p");
  head.className = "chart-head";
  head.textContent = total === 1 ? "1 player solved it" : `${total} players solved it`;

  const plot = document.createElement("div");
  plot.className = "hist";
  plot.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  bars.forEach((n, i) => {
    const from = par + i * width, to = from + width - 1;
    const col = document.createElement("div");
    col.className = i === you ? "col you" : "col";
    col.title = `${width > 1 ? `${from} to ${to}` : from} moves: ${n} ${n === 1 ? "player" : "players"}`;
    const bar = document.createElement("b");
    bar.style.height = `${n ? Math.max(3, (n / most) * 100) : 0}%`;
    const label = document.createElement("span");
    if (i === you || (i % every === 0 && (you < 0 || Math.abs(i - you) > 1))) label.textContent = String(from);
    col.append(bar, label);
    plot.append(col);
  });

  const axis = document.createElement("p");
  axis.className = "chart-axis";
  axis.textContent = "Moves";

  const foot = document.createElement("p");
  foot.className = "chart-foot";
  if (!total) {
    foot.textContent = "No results yet. You are the first.";
  } else if (mine !== null) {
    const behind = counts.reduce((a, [k, n]) => (k > mine ? a + n : a), 0);
    foot.textContent = `You used fewer moves than ${Math.round((behind / total) * 100)}% of players.`;
  } else {
    foot.textContent = "Results with hints are not in the graph.";
  }
  el.append(head, plot, axis, foot);
}
