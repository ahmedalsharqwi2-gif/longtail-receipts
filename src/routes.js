// Shared API routes - one implementation for the local Node server and the
// hosted Cloudflare Worker.
import { analyzeToken, scoutNewPools, verifyRun } from './agent.js';
import { listRuns, getRun, persistent } from './store.js';
import { hasKey } from './coingecko.js';
import { hasSigner } from './solana.js';
import replayRuns from '../fixtures/replay-runs.json' with { type: 'json' };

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
      persistent_store: persistent(),
      replay_fixtures: replayRuns.length,
    });
  }

  if (path === '/api/analyze' && request.method === 'POST') {
    const body = await readBody(request);
    const address = String(body.address || '').trim();
    if (!ADDRESS_RE.test(address)) return json({ error: 'invalid Solana token address (base58, 32-44 chars)' }, 400);
    try {
      return json(await analyzeToken(address));
    } catch (e) { return json({ error: e.message }, 502); }
  }

  if (path === '/api/scout' && request.method === 'POST') {
    const body = await readBody(request);
    const limit = Math.min(Math.max(parseInt(body.limit ?? 5, 10) || 5, 1), 10);
    const opts = { limit };
    if (body.min_liquidity_usd !== undefined) opts.minLiquidityUsd = Number(body.min_liquidity_usd) || 5000;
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
    const run = await getRun(runMatch[1]);
    return run ? json(run) : json({ error: 'not found' }, 404);
  }

  const verifyMatch = path.match(/^\/api\/verify\/([\w-]+)$/);
  if (verifyMatch && (request.method === 'POST' || request.method === 'GET')) {
    try {
      return json(await verifyRun(verifyMatch[1]));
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
