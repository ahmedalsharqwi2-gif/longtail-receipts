// CoinGecko API client. Keyed (Pro/Analyst) by default, server-side only - the key
// never reaches client code. Keyless fallback uses the public GeckoTerminal base
// URL for the small subset of endpoints that exist there, clearly labelled.
// Every response returns a receipt: endpoint, params, timestamp, status and the
// SHA-256 of the canonical response body, so every displayed figure can be
// traced to one exact API call.
import { canonicalize, sha256hex, sleep } from './util.js';

const KEYED_BASE = () => process.env.COINGECKO_API_BASE || 'https://pro-api.coingecko.com/api/v3';
const KEYLESS_GT_BASE = 'https://api.geckoterminal.com/api/v2';
const KEY = () => process.env.COINGECKO_API_KEY || '';

export function hasKey() { return Boolean(KEY()); }

// Map keyed /onchain/... paths to keyless GeckoTerminal paths (subset only).
// Returns null when the endpoint has no keyless equivalent.
function keylessUrl(path, params) {
  const m = path.match(/^\/onchain\/(.+)$/);
  if (!m) return null; // classic keyed endpoints have no keyless twin here
  const rest = m[1];
  const allowed = [
    /^networks\/[\w-]+\/pools\/[\w]+$/,
    /^networks\/[\w-]+\/pools$/,
    /^networks\/[\w-]+\/new_pools$/,
    /^networks\/[\w-]+\/trending_pools$/,
    /^networks\/[\w-]+\/tokens\/[\w]+$/,
    /^networks\/[\w-]+\/tokens\/[\w]+\/pools$/,
    /^simple\/networks\/[\w-]+\/token_price\/[\w,]+$/,
  ];
  if (!allowed.some(re => re.test(rest))) return null;
  const url = new URL(KEYLESS_GT_BASE + '/' + rest);
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  return url;
}

let lastCall = 0;
async function throttle(keyed) {
  // Keyed plan: 500 RPM -> 150ms spacing is safe. Keyless: ~5/min shared per IP
  // is unrealistic for an app; we keep 2s spacing and expect the live-keyed mode
  // to be the product, with keyless as a labelled demo fallback only.
  const gap = keyed ? 150 : 2000;
  const wait = Math.max(0, lastCall + gap - Date.now());
  if (wait) await sleep(wait);
  lastCall = Date.now();
}

export async function cgGet(path, params = {}, { allowKeyless = true } = {}) {
  const keyed = hasKey();
  let url;
  if (keyed) {
    url = new URL(KEYED_BASE() + path);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
  } else {
    if (!allowKeyless) throw new Error('This endpoint needs a CoinGecko API key: set COINGECKO_API_KEY in .env (see .env.example). The bundled replay fixtures and the scout work without one.');
    url = keylessUrl(path, params);
    if (!url) throw new Error(`No keyless equivalent for ${path} - set COINGECKO_API_KEY (see .env.example)`);
  }

  const started = new Date();
  let res = null, attempt = 0;
  while (true) {
    await throttle(keyed);
    const headers = { accept: 'application/json' };
    if (keyed) headers['x-cg-pro-api-key'] = KEY();
    res = await fetch(url, { headers });
    if (res.status === 429 && attempt < 4) {
      attempt += 1;
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    break;
  }
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`CoinGecko HTTP ${res.status} for ${path}: ${text.slice(0, 300)}`);
  }
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`Non-JSON response for ${path}`); }

  const receipt = {
    endpoint: path,
    params,
    mode: keyed ? 'keyed' : 'keyless-geckoterminal',
    request_path: url.pathname + url.search, // never contains the API key
    fetched_at: started.toISOString(),
    http_status: res.status,
    response_sha256: await sha256hex(canonicalize(json)),
  };
  return { data: json, receipt };
}

// Plan/usage probe (keyed only), used by the CLI and README smoke test.
export async function cgKeyInfo() {
  if (!hasKey()) return null;
  const { data } = await cgGet('/key');
  return data;
}
