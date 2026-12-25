// Generated from config/rules.json by scripts/sync-floor.mjs. Do not edit by hand.
// One liquidity floor for the whole product: the token check warns below it and
// the new-pool scout screens on it, so a pool the scout lists is not a pool the
// token check would then call thin.
export const LIQUIDITY_FLOOR_USD = 10000;
