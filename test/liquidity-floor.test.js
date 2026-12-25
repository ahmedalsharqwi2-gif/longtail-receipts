// The tester's report: Check a token warned below $10,000 while the scout defaulted
// to $5,000. One floor, exported once, used by both surfaces, and the page says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LIQUIDITY_FLOOR_USD } from '../src/agent.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('one liquidity floor: $10,000', () => {
  assert.equal(LIQUIDITY_FLOOR_USD, 10000);
});

test('the token check and the scout both use the floor, with no second literal', async () => {
  const agent = await read('../src/agent.js');
  const routes = await read('../src/routes.js');
  assert.match(agent, /liq < LIQUIDITY_FLOOR_USD/);
  assert.match(agent, /minLiquidityUsd = LIQUIDITY_FLOOR_USD/);
  assert.doesNotMatch(agent, /liq < \d{4,}/);
  assert.doesNotMatch(agent, /minLiquidityUsd = \d+/);
  assert.match(routes, /Number\(body\.min_liquidity_usd\) \|\| LIQUIDITY_FLOOR_USD/);
  assert.match(routes, /liquidity_floor_usd: LIQUIDITY_FLOOR_USD/);
  assert.doesNotMatch(routes, /\|\| 5000\b/);
});

test('the page defaults the scout input to the same floor and says why', async () => {
  const html = await read('../public/index.html');
  const app = await read('../public/app.js');
  assert.match(html, /id="minLiq" type="number" value="10000"/);
  assert.match(html, /same \$10,000 floor as Check a token/);
  assert.match(app, /rules\.min_liquidity_usd \?\? 10000/);
});

test('the generated Worker copy and the Node rules both come from config/rules.json', async () => {
  const { LIQUIDITY_FLOOR_USD: fromConfig } = await import('../src/liquidity-floor.js');
  const { RULES } = await import('../src/rules.js');
  const config = JSON.parse(await read('../config/rules.json'));
  assert.equal(config.liquidity_floor_usd, LIQUIDITY_FLOOR_USD);
  assert.equal(fromConfig, LIQUIDITY_FLOOR_USD);
  assert.equal(RULES.liquidity_floor_usd, LIQUIDITY_FLOOR_USD);
  assert.equal(RULES.scout.min_liquidity_usd, LIQUIDITY_FLOOR_USD);
  assert.equal(RULES.analyze.warn_liquidity_usd, LIQUIDITY_FLOOR_USD);
  assert.equal(config.scout.min_liquidity_usd, undefined);
  assert.equal(config.analyze.warn_liquidity_usd, undefined);
});
