// Rules a run depends on are read from config/rules.json, so changing a threshold
// is a file change rather than a code edit. Node-only: the Cloudflare Worker takes
// its rules from the request/UI, so nothing in the Worker imports this module.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEFAULT_PATH = fileURLToPath(new URL('../config/rules.json', import.meta.url));

// The same numbers the code used to hardcode. Used only when the file is absent,
// so a missing config degrades to today's behaviour instead of throwing.
export const DEFAULT_RULES = {
  scout: { limit: 5, min_liquidity_usd: 5000, max_top10_pct: 40 },
  analyze: { warn_liquidity_usd: 10000, warn_top10_pct: 40, min_gt_score: 40 },
  verify: { price_band: 0.02 },
};

export function loadRules(path = process.env.RECEIPTS_RULES || DEFAULT_PATH) {
  let fromFile = {};
  try {
    fromFile = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw new Error(`rules file ${path} could not be read: ${err.message}`);
  }
  return {
    scout: { ...DEFAULT_RULES.scout, ...(fromFile.scout || {}) },
    analyze: { ...DEFAULT_RULES.analyze, ...(fromFile.analyze || {}) },
    verify: { ...DEFAULT_RULES.verify, ...(fromFile.verify || {}) },
  };
}

export const RULES = loadRules();
