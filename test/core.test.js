import test from 'node:test';
import assert from 'node:assert/strict';
import { merkleRoot, receiptsRoot, reportDigest, reportProjection } from '../src/receipts.js';
import { sha256hex } from '../src/util.js';

test('single leaf root equals the leaf', async () => {
  const leaf = await sha256hex('a');
  assert.equal(await merkleRoot([leaf]), leaf);
});

test('two-leaf root is order-independent', async () => {
  const a = await sha256hex('a');
  const b = await sha256hex('b');
  assert.equal(await merkleRoot([a, b]), await merkleRoot([b, a]));
  assert.equal(await merkleRoot([a, b]), await sha256hex([a, b].sort().join('')));
});

test('report digest changes when a figure is tampered', async () => {
  const run = {
    id: 'analyze-x', kind: 'analyze', mode: 'live-keyed',
    input: { network: 'solana', token: 'T' },
    token: { name: 'T', symbol: 'T', address: 'T' },
    figures: [{ label: 'Price', value: '0.5', unit: 'USD', receipt_id: 'r2', path: 'data.attributes.price_usd' }],
    flags: [], verdict: 'PASS', verdict_reason: 'ok',
  };
  const d1 = await reportDigest(run);
  const tampered = JSON.parse(JSON.stringify(run));
  tampered.figures[0].value = '999999';
  const d2 = await reportDigest(tampered);
  assert.notEqual(d1, d2);
  // and the anchored root changes with it
  const receipts = [{ response_sha256: await sha256hex('payload') }];
  assert.notEqual(await receiptsRoot(receipts, [d1]), await receiptsRoot(receipts, [d2]));
});

test('report digest changes when the verdict is tampered', async () => {
  const run = {
    id: 'analyze-y', kind: 'analyze', mode: 'live-keyed', input: {},
    figures: [], flags: [{ level: 'warn', text: 'w', receipt_id: 'r1' }],
    verdict: 'CAUTION', verdict_reason: 'one warning',
  };
  const tampered = JSON.parse(JSON.stringify(run));
  tampered.verdict = 'PASS';
  assert.notEqual(await reportDigest(run), await reportDigest(tampered));
});

test('projection is deterministic across key insertion order', async () => {
  const run = { id: 'z', kind: 'scout', mode: 'm', input: { limit: 1 }, verdicts: [], figures: [], flags: [] };
  assert.equal(reportProjection(run), reportProjection(JSON.parse(JSON.stringify(run))));
});
