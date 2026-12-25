# Receipts — every number carries its receipt

**Live demo:** https://longtail-receipts.alsharqwi4.workers.dev
**Demo video:** [watch on YouTube (unlisted)](https://youtu.be/DBBxeBPvDqs) or [`assets/demo-video.mp4`](assets/demo-video.mp4) (about 70-second narrated walkthrough (narration is an AI-generated voice) recorded from real runs on Solana devnet: live check, on-chain anchor, verification, tamper detection, scout)
**Track:** Long Tail AI Agents with CoinGecko Data (CoinGecko API x Solana)

## The problem

An agent that reports a number is asking to be believed. "This token's top-10 holders control 46% of supply" is the kind of claim someone moves money on, and a language model that produced it cannot show where it came from: the API response is gone, the parameters are guessed, and nothing stops the figure from being a plausible invention. Verifying it afterwards means trusting the same agent again.

Receipts removes the trust step. Every figure carries the call it came from, the receipts for a run are Merkle-hashed, and the root is anchored on Solana, so anyone can re-check later that the data behind a verdict existed at that moment and has not been edited since. There is no model in the pipeline: the plan and the rules are fixed code, and the autonomy comes from a cron schedule rather than a guesser.

**What it is, plainly:** a deterministic agent with no language model anywhere in the pipeline. The plan, the rules and the verdict mapping are fixed code, and that is deliberate: a figure is only a receipt if anyone can reproduce it from the raw API response, and a model that can invent a number cannot sit in that chain. Autonomy comes from the schedule, not from a model: a Cloudflare cron trigger scouts with no human in the loop. It anchors on **Solana devnet**, and a receipt stores the derived figure plus the call metadata (endpoint, parameters, timestamp, HTTP status, response SHA-256). Raw payloads are not stored, per CoinGecko API terms section 6.

Receipts is a verification agent that checks Solana tokens and new pools — and proves its work.
Every figure it reports (price, liquidity, holder concentration, authorities, trade flow) is
traced to the exact CoinGecko API call it came from: endpoint, parameters, timestamp, HTTP
status and a SHA-256 of the response. The set of receipts for a run is Merkle-hashed and the
root is anchored on Solana (Memo program, devnet), so anyone can later re-verify that the
data behind a verdict existed and has not been altered.

It runs a deterministic plan: collect receipted data, apply fixed public rules, anchor the
report on-chain. It also runs on its own schedule: a cron trigger on the hosted deployment
scouts new pools every 6 hours and stores an anchored report you can verify.

The agent logic lives in `src/agent.js`: a deterministic plan (which CoinGecko endpoints to
call, in what order), the rule set that turns data into flags, and the verdict mapping. The
autonomy lives in `src/worker.js`: the Cloudflare cron trigger (`23 */6 * * *`) calls the
same scout function with no human in the loop, persists the run and anchors it. The UI and
CLI both call the same two functions, so what you see in the browser is what the cron runs.

Two agent skills:

- **Check a token** — paste a Solana mint address. The agent pulls token info, market data,
  pools and recent trades, applies fixed public rules (holder concentration, liquidity,
  GT score, mint/freeze authority), and returns a PASS / CAUTION / FAIL verdict with a
  receipt for every number.
- **Scout new pools** — screens the newest Solana pools against your rules
  (min liquidity, max top-10 concentration, revoked authorities). Each verdict carries its
  own receipt set and anchor.

**Verify any run** — every run can be re-checked: (1) the Merkle root is recomputed from the
stored receipts plus the report digest (every figure, flag and verdict), (2) the root is matched against the on-chain Solana memo, (3) key figures
are re-fetched from CoinGecko historical endpoints and compared with what the agent claimed.
Check 3 is deliberately historical, not a live snapshot: the reported pool price must fall
inside the CoinGecko hourly OHLCV candle of the deepest pool for the hour the run happened
(with a 2% band for aggregation spread), so a tampered or fabricated figure fails even days
later. Check 3 only uses candles that closed before the fetch time: if the run's own hour has
not closed yet it falls back to the nearest closed candle within three hours, and if there is
none it reports Not applicable instead of a verdict. It ends in one of five states: match,
within tolerance, Not applicable, check failed, or mismatch.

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
| Recent trades of a token (buy/sell flow) | `GET /onchain/networks/solana/tokens/{address}/trades` |
| New pools for the scout | `GET /onchain/networks/solana/new_pools` |
| Historical re-verification | `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour` |

Each response is hashed (SHA-256) into a receipt. The Merkle root covers both the receipts
and a digest of the report itself (every figure, flag and verdict), so editing a conclusion
- not just a payload - breaks verification. (Runs created before this change, labelled v1, anchor the receipts only; every current run is v2 and covers the report digest too.) Raw API payloads are never stored or
committed — only derived figures and receipt metadata (CoinGecko API terms, section 6).

Deepest-pool selection only considers pools whose base token is the analyzed token, which
keeps the OHLCV historical re-check priced in the token itself.

### The rules, with their numbers

Token check (fixed):

| Rule | Threshold | Level |
| --- | --- | --- |
| Mint authority | LIVE | red |
| Freeze authority | LIVE | red |
| CoinGecko honeypot flag | flagged | red |
| Top-10 holder concentration | > 40% of supply | warn |
| Total liquidity across pools | < $10,000 (one floor, `LIQUIDITY_FLOOR_USD`) | warn |
| GT score | < 40 / 100 | warn |

New-pool scout (defaults, adjustable in the UI and API):

| Rule | Default threshold | Level |
| --- | --- | --- |
| Pool liquidity | < $10,000 (same floor as the token check) | red |
| Top-10 holder concentration | > 40% of supply | red |
| Mint or freeze authority | LIVE | red |
| Liquidity, token info or base token unavailable | n/a | warn |

Verdict scale: **FAIL** if any red flag fired, **CAUTION** if only warnings fired,
**PASS** when nothing fired. The scout treats missing data as CAUTION, never as PASS.

## How Solana is used

For every run the agent:

1. Builds the receipt set and computes its Merkle root.
2. Sends a real Solana **devnet** transaction containing a Memo instruction with
   `{app, version, run id, Merkle root, receipt count}`, signed by a dedicated devnet wallet.
3. Links the transaction on Solana Explorer. Verification re-reads the memo from the chain
   and compares it to the recomputed root.

**Why devnet, honestly:** mainnet anchoring works with the exact same code - a memo
transaction costs only a few cents' worth of SOL per run - but it is still real money, so
it is a choice, not a default. This demo stays on devnet so anyone can reproduce every run
at zero cost: devnet SOL is free and worthless, while every anchor remains a real,
finalized Solana transaction that anyone can open on the public explorer and verify
against the recomputed Merkle root. To anchor on mainnet-beta instead, set `SOLANA_RPC`
(and a funded mainnet key) - no other changes.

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
src/agent.js      agent logic: plan, rules, verdicts, receipt collection
src/coingecko.js  keyed CoinGecko client with response hashing
src/receipts.js   receipt + Merkle tree construction
src/solana.js     devnet memo anchoring, memo read-back, RPC failover
src/routes.js     HTTP API (analyze, scout, runs, verify, replay, health)
src/worker.js     Cloudflare Worker entry + cron trigger (autonomous scout)
src/serve-node.js local server (npm start)
src/cli.js        command-line entry (analyze, scout, verify)
src/store.js      run storage: filesystem locally, Workers KV hosted
src/util.js       shared helpers
src/rules.js      reads config/rules.json: the thresholds a run uses, so a rule change is a file change
config/rules.json the rules themselves (scout defaults, analyze warnings, price band)
public/           single-page UI
fixtures/         recorded runs (derived figures only)
scripts/          devnet keypair setup
test/             node:test suite (rules, receipts, Merkle, verification, the config file)
AUTHORS.md        who wrote this, what the AI tooling was, and the third-party sources
.github/workflows/ CI: runs the test suite on every push
assets/           screenshots + demo video
```

## Attribution

Price and market data by [CoinGecko](https://www.coingecko.com/). On-chain DEX data by
[GeckoTerminal](https://www.geckoterminal.com/) (CoinGecko API). Anchors are Solana devnet
transactions via the Memo program.

Not financial advice. MIT license.
