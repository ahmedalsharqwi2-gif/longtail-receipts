# Authors

**Ahmed Alsharqwi** — author and maintainer of Receipts. Every commit in this
repository is his: the agent plan and rules, the receipt and Merkle code, the
Solana anchoring, the Worker, the UI, the tests and the documents.

Contact: the GitHub account that owns this repository,
[@ahmedalsharqwi2-gif](https://github.com/ahmedalsharqwi2-gif).

## AI tools were used, as tools

Parts of this repository were written with AI assistants working under the
owner's direction, and he reviewed and accepted what shipped. Where a commit
carries a tool's identity instead of his, that is his own tooling committing on
his behalf, not a second person contributing.

## Third-party material

- Price and market data come from the CoinGecko API at run time; raw payloads
  are not stored (CoinGecko API terms, section 6). Only derived figures and the
  call metadata that makes them checkable are kept.
- On-chain DEX data is GeckoTerminal's, through the CoinGecko API.
- Anchors are Solana devnet Memo transactions signed by the project's own
  throwaway devnet key.
- Code dependencies are `@noble/ed25519` and `bs58` (MIT), listed in
  `package.json` with their lockfile in `package-lock.json`.

Nothing here republishes someone else's work as the author's. Attribution for
every external source is repeated in the README.
