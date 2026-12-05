/// <reference types="@cloudflare/workers-types" />
// POST /api/stats               one finished daily board
// GET  /api/stats?board=BOARD   players by moves over par on that board, no hints
//
// BOARD is the date and the tier, like 2026-12-05/hard.
//
import { addDays, boardDay } from "../../src/daily.ts";

// Results go to Analytics Engine. Reading them back needs the SQL API, so
// GET wants CF_ACCOUNT_ID and CF_API_TOKEN (a token with Account Analytics read).

interface Env {
  ANALYTICS: AnalyticsEngineDataset;
  CF_ACCOUNT_ID: string;
  CF_API_TOKEN: string;
}

interface Result {
  board: string;
  moves: number;
  par: number;
  hints: number;
}

const BOARD = /^\d{4}-\d{2}-\d{2}\/(easy|medium|hard|full)$/;
const int = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

const json = (body: unknown, status = 200, cache = "no-store") =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": cache },
  });

// If a nightly deploy fails the site keeps yesterday's board, so that one counts too.
function isLive(board: string) {
  const date = board.slice(0, 10), live = boardDay();
  return date === live || date === addDays(live, -1);
}

function valid(b: unknown): b is Result {
  if (typeof b !== "object" || b === null) return false;
  const r = b as Record<string, unknown>;
  return typeof r.board === "string" && BOARD.test(r.board) && int(r.par, 1, 500)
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
  if (!isLive(body.board)) return json({ error: "Not today's board" }, 400);

  env.ANALYTICS.writeDataPoint({
    indexes: [body.board],
    doubles: [body.moves - body.par, body.moves, body.hints],
  });
  return json({ ok: true });
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  // A minute of edge cache keeps a busy morning from hammering the SQL API.
  const cache = caches.default;
  const hit = await cache.match(request);
  if (hit) return hit;

  const board = new URL(request.url).searchParams.get("board") ?? "";
  if (!BOARD.test(board)) return json({ error: "Invalid board" }, 400);
  if (!env.CF_ACCOUNT_ID || !env.CF_API_TOKEN) return json({ error: "Stats are not set up" }, 500);

  // board passed the regex above, so it is safe inside the query.
  const sql = `
    SELECT double1 AS over, SUM(_sample_interval) AS n
    FROM dripdle
    WHERE index1 = '${board}' AND double3 = 0
    GROUP BY over`;
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/analytics_engine/sql`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.CF_API_TOKEN}` },
    body: sql,
  });
  if (!res.ok) {
    console.error("stats query failed", res.status, await res.text());
    return json({ error: "Stats query failed" }, 502);
  }

  const rows = ((await res.json()) as { data?: { over: number; n: number | string }[] }).data ?? [];
  const over = Object.fromEntries(rows.map((r) => [r.over, Number(r.n)]));
  const out = json({ over }, 200, "public, max-age=60");
  waitUntil(cache.put(request, out.clone()));
  return out;
};
