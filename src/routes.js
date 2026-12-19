// Shared API routes - one implementation for the local Node server and the
// hosted Cloudflare Worker.
import { analyzeToken, scoutNewPools, verifyRun, LIQUIDITY_FLOOR_USD } from './agent.js';
import { listRuns, getRun, persistent } from './store.js';
import { verifyRunData } from './agent.js';
import { hasKey } from './coingecko.js';
import { hasSigner } from './solana.js';
import replayRuns from '../fixtures/replay-runs.json' with { type: 'json' };

// Best-effort per-IP cooldown so the hosted demo cannot be hammered into the
// CoinGecko rate limit. Per-isolate, 10s between analyze calls, 5s for scout.
const lastCall = new Map();
function cooldown(request, kind, ms) {
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const key = `${kind}:${ip}`;
  const now = Date.now();
  if (lastCall.has(key) && now - lastCall.get(key) < ms) return true;
  lastCall.set(key, now);
  return false;
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj, null, 2), {
  status, headers: { 'content-type': 'application/json; charset=utf-8' },
});

async function readBody(request) {
  try { return await request.json(); } catch { return {}; }
}

const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function handleApi(request) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/api/health') {
    return json({
      ok: true,
      coingecko_key_configured: hasKey(),
      solana_signer_configured: hasSigner(),
      liquidity_floor_usd: LIQUIDITY_FLOOR_USD,
      persistent_store: persistent(),
      replay_fixtures: replayRuns.length,
    });
  }

  if (path === '/api/analyze' && request.method === 'POST') {
    if (cooldown(request, 'analyze', 10000)) return json({ error: 'one analysis every 10 seconds per visitor - try again shortly' }, 429);
    const body = await readBody(request);
    const address = String(body.address || '').trim();
    if (!ADDRESS_RE.test(address)) return json({ error: 'invalid Solana token address (base58, 32-44 chars)' }, 400);
    try {
      return json(await analyzeToken(address));
    } catch (e) { return json({ error: e.message }, 502); }
  }

  if (path === '/api/scout' && request.method === 'POST') {
    if (cooldown(request, 'scout', 5000)) return json({ error: 'one scout run every 5 seconds per visitor - try again shortly' }, 429);
    const body = await readBody(request);
    const limit = Math.min(Math.max(parseInt(body.limit ?? 5, 10) || 5, 1), 10);
    const opts = { limit };
    if (body.min_liquidity_usd !== undefined) opts.minLiquidityUsd = Number(body.min_liquidity_usd) || LIQUIDITY_FLOOR_USD;
    if (body.max_top10_pct !== undefined) opts.maxTop10Pct = Number(body.max_top10_pct) || 40;
    try {
      return json(await scoutNewPools(opts));
    } catch (e) { return json({ error: e.message }, 502); }
  }

  if (path === '/api/runs' && request.method === 'GET') {
    const runs = await listRuns();
    return json(runs.map(r => ({ id: r.id, kind: r.kind, mode: r.mode, started_at: r.started_at, verdict: r.verdict || r.summary || null, anchored: Boolean(r.anchor?.signature) })));
  }

  const runMatch = path.match(/^\/api\/runs\/([\w-]+)$/);
  if (runMatch && request.method === 'GET') {
    const run = await getRun(runMatch[1]) || replayRuns.find(x => x.id === runMatch[1]);
    return run ? json(run) : json({ error: 'not found' }, 404);
  }

  const verifyMatch = path.match(/^\/api\/verify\/([\w-]+)$/);
  if (verifyMatch && (request.method === 'POST' || request.method === 'GET')) {
    try {
      const run = await getRun(verifyMatch[1]) || replayRuns.find(x => x.id === verifyMatch[1]);
      if (!run) return json({ error: `run ${verifyMatch[1]} not found` }, 404);
      return json(await verifyRunData(run));
    } catch (e) { return json({ error: e.message }, e.message.includes('not found') ? 404 : 502); }
  }

  if (path === '/api/replay' && request.method === 'GET') {
    return json(replayRuns.map(r => ({ id: r.id, kind: r.kind, started_at: r.started_at, note: r.replay_note || 'recorded replay' })));
  }
  const replayMatch = path.match(/^\/api\/replay\/([\w-]+)$/);
  if (replayMatch && request.method === 'GET') {
    const run = replayRuns.find(r => r.id === replayMatch[1]);
    return run ? json({ ...run, replay: true }) : json({ error: 'not found' }, 404);
  }

  return json({ error: 'unknown route' }, 404);
}
