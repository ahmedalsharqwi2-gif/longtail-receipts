// Rules a run depends on are read from config/rules.json, so changing a threshold
// is a file change rather than a code edit. Node-only: the Cloudflare Worker takes
// its rules from the request/UI, so nothing in the Worker imports this module. The
// one liquidity floor is also copied into src/liquidity-floor.js by
// scripts/sync-floor.mjs for the Worker; that copy must match this file.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEFAULT_PATH = fileURLToPath(new URL('../config/rules.json', import.meta.url));

// The same numbers the code used to hardcode. Used only when the file is absent,
// so a missing config degrades to today's behaviour instead of throwing. The scout
// and the token check share liquidity_floor_usd; there is no second liquidity number.
export const DEFAULT_RULES = {
  liquidity_floor_usd: 10000,
  scout: { limit: 5, max_top10_pct: 40 },
  analyze: { warn_top10_pct: 40, min_gt_score: 40 },
  verify: { price_band: 0.02 },
};

export function loadRules(path = process.env.RECEIPTS_RULES || DEFAULT_PATH) {
  let fromFile = {};
  try {
    fromFile = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw new Error(`rules file ${path} could not be read: ${err.message}`);
  }
  const floor = Number(fromFile.liquidity_floor_usd ?? DEFAULT_RULES.liquidity_floor_usd);
  if (!Number.isFinite(floor) || floor <= 0) {
    throw new Error(`liquidity_floor_usd must be a positive number, got ${fromFile.liquidity_floor_usd}`);
  }
  return {
    liquidity_floor_usd: floor,
    scout: { ...DEFAULT_RULES.scout, ...(fromFile.scout || {}), min_liquidity_usd: floor },
    analyze: { ...DEFAULT_RULES.analyze, ...(fromFile.analyze || {}), warn_liquidity_usd: floor },
    verify: { ...DEFAULT_RULES.verify, ...(fromFile.verify || {}) },
  };
}

export const RULES = loadRules();
export const LIQUIDITY_FLOOR_USD = RULES.liquidity_floor_usd;
