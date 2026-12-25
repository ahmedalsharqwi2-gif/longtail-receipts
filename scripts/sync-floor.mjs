// The Worker cannot read files, so the one liquidity floor is copied from
// config/rules.json into src/liquidity-floor.js at build time. Change the number
// in config/rules.json and run `npm run floor:sync`; the test suite fails if the
// generated copy drifts from the config.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const configPath = fileURLToPath(new URL('config/rules.json', root));
const outPath = fileURLToPath(new URL('src/liquidity-floor.js', root));

const config = JSON.parse(readFileSync(configPath, 'utf8'));
const floor = Number(config.liquidity_floor_usd);
if (!Number.isFinite(floor) || floor <= 0) {
  throw new Error(`config/rules.json liquidity_floor_usd is not a positive number: ${config.liquidity_floor_usd}`);
}

const body = `// Generated from config/rules.json by scripts/sync-floor.mjs. Do not edit by hand.
// One liquidity floor for the whole product: the token check warns below it and
// the new-pool scout screens on it, so a pool the scout lists is not a pool the
// token check would then call thin.
export const LIQUIDITY_FLOOR_USD = ${floor};
`;
writeFileSync(outPath, body);
console.log(`src/liquidity-floor.js: LIQUIDITY_FLOOR_USD = ${floor}`);
