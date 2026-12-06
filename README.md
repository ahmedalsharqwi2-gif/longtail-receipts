# Receipts — every number carries its receipt

**Live demo:** https://longtail-receipts.alsharqwi4.workers.dev
**Demo video:** [`assets/demo-video.mp4`](assets/demo-video.mp4) (80-second walkthrough recorded from real runs: live check, on-chain anchor, verification, tamper detection, scout)
**Track:** Long Tail AI Agents with CoinGecko Data (CoinGecko API x Solana)

Receipts is an AI agent that checks Solana tokens and new pools — and proves its work.
Every figure it reports (price, liquidity, holder concentration, authorities, trade flow) is
traced to the exact CoinGecko API call it came from: endpoint, parameters, timestamp, HTTP
status and a SHA-256 of the response. The set of receipts for a run is Merkle-hashed and the
root is anchored on Solana (Memo program, devnet), so anyone can later re-verify that the
data behind a verdict existed and has not been altered.

Two agent skills:

- **Check a token** — paste a Solana mint address. The agent pulls token info, market data,
  pools and recent trades, applies fixed public rules (holder concentration, liquidity,
  GT score, mint/freeze authority), and returns a PASS / CAUTION / FAIL verdict with a
  receipt for every number.
- **Scout new pools** — screens the newest Solana pools against your rules
  (min liquidity, max top-10 concentration, revoked authorities). Each verdict carries its
  own receipt set and anchor.

**Verify any run** — every run can be re-checked: (1) the Merkle root is recomputed from the
stored receipts, (2) the root is matched against the on-chain Solana memo, (3) key figures
are re-fetched from CoinGecko historical endpoints and compared with what the agent claimed.
Check 3 is deliberately historical, not a live snapshot: the reported price must fall inside
the CoinGecko hourly OHLCV candle for the hour the run happened, so a tampered or fabricated
figure fails even days later.

![Analyze run with on-chain anchor](assets/analyze-anchored.png)
![Verification: all checks OK](assets/verification-ok.png)

## How CoinGecko API is used

All data comes from the CoinGecko API (Analyst plan key issued to hackathon builders),
mostly the GeckoTerminal onchain endpoints:

| Use | Endpoint |
| --- | --- |
| Token metadata, GT score, holders, top-10 concentration, mint/freeze authority | `GET /onchain/networks/solana/tokens/{address}/info` |
| Price, FDV, market cap, liquidity, 24h volume | `GET /onchain/networks/solana/tokens/{address}` |
| Pools for a token, deepest pool | `GET /onchain/networks/solana/tokens/{address}/pools` |
| Recent trades of a pool (buy/sell flow) | `GET /onchain/networks/solana/pools/{pool}/trades` |
| New pools for the scout | `GET /onchain/networks/solana/new_pools` |
| Historical re-verification | `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour` |

Each response is hashed (SHA-256) into a receipt. Raw API payloads are never stored or
committed — only derived figures and receipt metadata (CoinGecko API terms, section 6).

## How Solana is used

For every run the agent:

1. Builds the receipt set and computes its Merkle root.
2. Sends a real Solana **devnet** transaction containing a Memo instruction with
   `{app, version, run id, Merkle root, receipt count}`, signed by a dedicated devnet wallet.
3. Links the transaction on Solana Explorer. Verification re-reads the memo from the chain
   and compares it to the recomputed root.

Devnet SOL is free and worthless; anchoring on devnet keeps the whole demo reproducible at
zero cost. The same code path works on mainnet by changing `SOLANA_RPC`.

## Run it locally (from zero)

Requirements: Node 22+, a free CoinGecko API key (the hackathon Builder key or any
CoinGecko API plan), and about 10 minutes (key, keypair, free devnet SOL).

```bash
git clone https://github.com/ahmedalsharqwi2-gif/longtail-receipts.git
cd longtail-receipts
npm install
cp .env.example .env
```

Fill `.env`:

1. `COINGECKO_API_KEY` - your CoinGecko API key (Demo plan keys use
   `COINGECKO_API_BASE=https://api.coingecko.com/api/v3`; the Builder/Analyst key uses
   `https://pro-api.coingecko.com/api/v3`).
2. `SOLANA_SECRET_KEY` - leave the `[0,0,0]` placeholder and run `npm run setup:devnet`; it writes
   the array into your `.env` and prints the public key. Fund it with free devnet SOL from
   any Solana faucet (e.g. https://faucet.solana.com).
3. `SOLANA_RPC` - default `https://api.devnet.solana.com` works locally. For a hosted
   deployment, public RPCs throttle datacenter IPs, so use a free keyed endpoint
   (e.g. Helius free tier: create a project at https://dashboard.helius.dev and use its
   devnet RPC URL).

Then:

```bash
npm start        # UI + API on http://localhost:8787
```

CLI:

```bash
npm run analyze -- DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263   # BONK: full check, receipts + anchor
npm run scout -- 5                                                # screen the 5 newest pools
npm run verify -- <run-id>                                        # Merkle + on-chain + historical re-check
```

**Verify a run without any session:** every run id is a durable report. Anyone can re-check
it against the live deployment:

```bash
curl https://longtail-receipts.alsharqwi4.workers.dev/api/verify/<run-id>
```

or open `https://longtail-receipts.alsharqwi4.workers.dev/#run/<run-id>` and press
"Verify this run".

**No API key?** Nothing to configure: the bundled replays of real runs work out of the box.
`GET /api/replay` lists them, `GET /api/replay/<id>` returns one. Figures are derived values
with their source endpoint, fetch time and receipt hash beside each claim - raw API payloads
are never stored (CoinGecko API terms, section 6).

## Hosted deployment (Cloudflare Workers, free tier)

```bash
npx wrangler login                                  # or export CLOUDFLARE_API_TOKEN
npx wrangler kv namespace create RUNS               # paste the id into wrangler.toml
npx wrangler secret put COINGECKO_API_KEY
npx wrangler secret put SOLANA_SECRET_KEY
npx wrangler secret put SOLANA_RPC                  # e.g. your Helius devnet URL
npx wrangler deploy
```

Static UI is served from the assets binding, API routes live in
`src/worker.js`/`src/routes.js`, and runs persist in Workers KV so report links and
verification keep working across sessions.

## Repo map

```
src/agent.js      rules + verdict logic, receipt collection
src/coingecko.js  keyed CoinGecko client with response hashing
src/receipts.js   receipt + Merkle tree construction
src/solana.js     devnet memo anchoring, memo read-back, RPC failover
src/routes.js     HTTP API (analyze, scout, runs, verify, replay, health)
src/store.js      run storage: filesystem locally, Workers KV hosted
public/           single-page UI
fixtures/         recorded runs (derived figures only)
scripts/          devnet keypair setup
```

## Attribution

Price and market data by [CoinGecko](https://www.coingecko.com/). On-chain DEX data by
[GeckoTerminal](https://www.geckoterminal.com/) (CoinGecko API). Anchors are Solana devnet
transactions via the Memo program.

Not financial advice. MIT license.
