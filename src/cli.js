// CLI: node src/cli.js analyze <token> | scout [limit] | verify <runId> | list
import { analyzeToken, scoutNewPools, verifyRun } from './agent.js';
import { listRuns } from './store.js';
import { RULES } from './rules.js';

try { process.loadEnvFile(); } catch { /* no .env: keyless/replay mode */ }

const [, , cmd, ...args] = process.argv;

function printRun(run) {
  console.log(`\n=== ${run.kind} run ${run.id} (${run.mode}) ===`);
  if (run.token) console.log(`token: ${run.token.name || '?'} (${run.token.symbol || '?'}) ${run.token.address}`);
  for (const f of run.figures || []) console.log(`  ${f.label}: ${f.value}${f.unit ? ' ' + f.unit : ''}  [${f.receipt_id}]`);
  for (const v of run.verdicts || []) {
    console.log(`  pool ${v.pool.name || v.pool.address}: ${v.verdict}`);
    for (const fl of v.flags) console.log(`    - [${fl.level}] ${fl.text}`);
  }
  for (const fl of run.flags || []) console.log(`  [${fl.level}] ${fl.text}`);
  if (run.verdict) console.log(`verdict: ${run.verdict} - ${run.verdict_reason}`);
  if (run.summary) console.log(`summary: ${JSON.stringify(run.summary)}`);
  if (run.anchor?.signature) {
    console.log(`anchor root: ${run.anchor.root}`);
    console.log(`anchor tx:   ${run.anchor.explorer}`);
  } else if (run.anchor?.skipped) {
    console.log(`anchor skipped: ${run.anchor.reason}`);
  }
  console.log('receipts:');
  for (const r of run.receipts || []) console.log(`  ${r.id}: ${r.endpoint} @ ${r.fetched_at} sha256:${r.response_sha256.slice(0, 16)}... (${r.mode})`);
}

try {
  if (cmd === 'analyze') {
    if (!args[0]) throw new Error('usage: analyze <solana-token-address>');
    printRun(await analyzeToken(args[0]));
  } else if (cmd === 'scout') {
    // Defaults come from config/rules.json (see src/rules.js); an argument still wins.
    printRun(await scoutNewPools({
      limit: args[0] ? Number(args[0]) : RULES.scout.limit,
      minLiquidityUsd: RULES.scout.min_liquidity_usd,
      maxTop10Pct: RULES.scout.max_top10_pct,
    }));
  } else if (cmd === 'verify') {
    if (!args[0]) throw new Error('usage: verify <runId>');
    const out = await verifyRun(args[0]);
    console.log(`verify ${out.run_id}: ${out.ok ? 'OK' : 'FAILED'}`);
    for (const c of out.checks) console.log(`  [${c.ok === null ? 'skip' : c.ok ? 'ok' : 'FAIL'}] ${c.name}: ${c.detail}${c.explorer ? '\n      ' + c.explorer : ''}`);
  } else if (cmd === 'list') {
    for (const r of await listRuns()) console.log(`${r.started_at}  ${r.id}  ${r.kind}  anchored:${Boolean(r.anchor?.signature)}`);
  } else {
    console.log('commands: analyze <token> | scout [limit] | verify <runId> | list');
  }
} catch (e) {
  console.error('error:', e.message);
  process.exit(1);
}
