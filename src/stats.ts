// Everyone's results for one daily board, drawn as bars of moves over par.
export interface DayStats {
  date: string;
  plays: number;
  /** Players by moves over par, hinted results left out. */
  over: Record<string, number>;
}

const BARS = 8; // par, +1 ... +6, then one bar for +7 or more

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
  [14, 31, 26, 17, 9, 6, 3, 2, 1, 1].forEach((n, i) => (over[i] = n));
  return { date, plays: 118, over };
}

export function render(el: HTMLElement, stats: DayStats | null, mine: number | null) {
  el.replaceChildren();
  if (!stats) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const rows = Array.from({ length: BARS }, () => 0);
  let total = 0;
  for (const [k, n] of Object.entries(stats.over)) {
    rows[Math.min(BARS - 1, Number(k))]! += n;
    total += n;
  }
  const most = Math.max(1, ...rows);
  const you = mine === null ? -1 : Math.min(BARS - 1, mine);

  const head = document.createElement("p");
  head.className = "chart-head";
  head.textContent = total === 1 ? "1 player solved it" : `${total} players solved it`;
  el.append(head);

  rows.forEach((n, i) => {
    const row = document.createElement("div");
    row.className = i === you ? "bar you" : "bar";
    const name = document.createElement("span");
    name.textContent = i === 0 ? "Par" : i === BARS - 1 ? `+${i} or more` : `+${i}`;
    const fill = document.createElement("b");
    fill.style.width = `${Math.max(2, (n / most) * 100)}%`;
    const pct = document.createElement("span");
    pct.textContent = total ? `${Math.round((n / total) * 100)}%` : "0%";
    row.append(name, fill, pct);
    row.title = `${n} ${n === 1 ? "player" : "players"}`;
    el.append(row);
  });
}
