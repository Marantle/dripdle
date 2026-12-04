/// <reference types="@cloudflare/workers-types" />
// POST /api/stats             one finished daily board
// GET  /api/stats?date=DATE   players by moves over par for that day
//
// Results go to Analytics Engine. Reading them back needs the SQL API, so
// GET wants CF_ACCOUNT_ID and CF_API_TOKEN (a token with Account Analytics read).

interface Env {
  ANALYTICS: AnalyticsEngineDataset;
  CF_ACCOUNT_ID: string;
  CF_API_TOKEN: string;
}

interface Result {
  date: string;
  moves: number;
  par: number;
  hints: number;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const int = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

const json = (body: unknown, status = 200, cache = "no-store") =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": cache },
  });

// The board changes at 01:00 UTC, so for that first hour yesterday is still live.
function isLive(date: string) {
  const now = Date.now();
  return [now, now - 3600_000].some((t) => new Date(t).toISOString().slice(0, 10) === date);
}

function valid(b: unknown): b is Result {
  if (typeof b !== "object" || b === null) return false;
  const r = b as Record<string, unknown>;
  return typeof r.date === "string" && DATE.test(r.date) && int(r.par, 1, 500)
    && int(r.moves, r.par as number, 5000) && int(r.hints, 0, 500);
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  if (!valid(body)) return json({ error: "Invalid result" }, 400);
  if (!isLive(body.date)) return json({ error: "Not today's board" }, 400);

  env.ANALYTICS.writeDataPoint({
    indexes: [body.date],
    blobs: [body.hints ? "hint" : ""],
    doubles: [body.moves - body.par, body.moves, body.hints],
  });
  return json({ ok: true });
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  // A minute of edge cache keeps a busy morning from hammering the SQL API.
  const cache = caches.default;
  const hit = await cache.match(request);
  if (hit) return hit;

  const date = new URL(request.url).searchParams.get("date") ?? "";
  if (!DATE.test(date)) return json({ error: "Invalid date" }, 400);
  if (!env.CF_ACCOUNT_ID || !env.CF_API_TOKEN) return json({ error: "Stats are not set up" }, 500);

  // date passed the regex above, so it is safe inside the query.
  const sql = `
    SELECT double1 AS over, blob1 AS hint, SUM(_sample_interval) AS n
    FROM dripdle
    WHERE index1 = '${date}'
    GROUP BY over, hint`;
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/analytics_engine/sql`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.CF_API_TOKEN}` },
    body: sql,
  });
  if (!res.ok) {
    console.error("stats query failed", res.status, await res.text());
    return json({ error: "Stats query failed" }, 502);
  }

  const rows = ((await res.json()) as { data?: { over: number; hint: string; n: number | string }[] }).data ?? [];
  const over: Record<string, number> = {};
  let plays = 0;
  for (const r of rows) {
    const n = Number(r.n);
    plays += n;
    if (!r.hint) over[r.over] = (over[r.over] ?? 0) + n;
  }
  const out = json({ date, plays, over }, 200, "public, max-age=60");
  waitUntil(cache.put(request, out.clone()));
  return out;
};
