// Cloudflare Worker entry. Static UI is served from the assets binding; /api/*
// runs here. Secrets (COINGECKO_API_KEY, SOLANA_SECRET_KEY) are Worker secrets.
import { handleApi } from './routes.js';
import { bindStore } from './store.js';

export default {
  async fetch(request, env) {
    // Wrangler secrets/vars arrive on env; the shared code reads process.env,
    // which Workers populate from env only with nodejs_compat - bridge manually.
    for (const k of ['COINGECKO_API_KEY', 'COINGECKO_API_BASE', 'SOLANA_SECRET_KEY', 'SOLANA_RPC']) {
      if (env[k] !== undefined) process.env[k] = env[k];
    }
    bindStore(env);
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request);
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('not found', { status: 404 });
  },
};
