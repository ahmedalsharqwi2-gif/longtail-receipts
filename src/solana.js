// Solana anchoring, dependency-light and Worker-safe: raw JSON-RPC over fetch,
// transaction built and ed25519-signed in pure JS (@noble/ed25519). No node-only
// modules. The agent anchors each run's Merkle root with the Memo program on
// devnet, so the receipt set gets a public, timestamped, tamper-evident anchor.
import bs58 from 'bs58';
import { getPublicKeyAsync, signAsync } from '@noble/ed25519';
import { sleep } from './util.js';

// Failover pool: public devnet RPCs variably block or rate-limit datacenter
// IPs, so every call walks the pool with a retry until one answers.
const DEFAULT_POOL = [
  'https://solana-devnet.api.onfinality.io/public',
  'https://api.devnet.solana.com',
  'https://solana-devnet-rpc.allthatnode.com',
];
const RPC_POOL = () => (process.env.SOLANA_RPC
  ? [process.env.SOLANA_RPC, ...DEFAULT_POOL.filter(u => u !== process.env.SOLANA_RPC)]
  : DEFAULT_POOL);
export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
export const CLUSTER = () => 'devnet';

async function rpcOnce(endpoint, method, params) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const json = await res.json();
  if (json.error) throw new Error(JSON.stringify(json.error).slice(0, 200));
  return json.result;
}

async function rpc(method, params) {
  let lastErr = null;
  // Cloudflare egress IPs rotate per request, and the public pools throttle
  // per-IP, so patient retries on the primary endpoint do get through.
  for (let round = 0; round < 8; round++) {
    for (const endpoint of RPC_POOL()) {
      try {
        return await rpcOnce(endpoint, method, params);
      } catch (e) {
        lastErr = e;
        if (/1016|blocked/i.test(e.message)) continue; // hard block, next endpoint
        await sleep(600 + round * 700);
      }
    }
  }
  throw new Error(`Solana RPC ${method}: all endpoints failed, last: ${lastErr?.message}`);
}

export function hasSigner() {
  const raw = process.env.SOLANA_SECRET_KEY;
  if (!raw) return false;
  // Treat the .env.example placeholder (or any non-64-byte array) as "no signer"
  // so a fresh clone anchors nothing instead of failing with a crypto error.
  try { const a = JSON.parse(raw); return Array.isArray(a) && a.length === 64; } catch { return false; }
}

export async function loadSigner() {
  const raw = process.env.SOLANA_SECRET_KEY;
  if (!raw) throw new Error('SOLANA_SECRET_KEY missing - run `npm run setup:devnet` (devnet, free)');
  const secret = Uint8Array.from(JSON.parse(raw)); // 64-byte keypair
  const seed = secret.slice(0, 32);
  const pubkey = await getPublicKeyAsync(seed);
  return { secret, seed, pubkey };
}

export function explorerTx(signature) {
  return `https://explorer.solana.com/tx/${signature}?cluster=${CLUSTER()}`;
}
export function explorerAddress(pubkeyB58) {
  return `https://explorer.solana.com/address/${pubkeyB58}?cluster=${CLUSTER()}`;
}

export async function getBalance(pubkeyB58) {
  const r = await rpc('getBalance', [pubkeyB58]);
  return r.value / 1e9;
}

export async function requestAirdrop(pubkeyB58, sol = 1) {
  return rpc('requestAirdrop', [pubkeyB58, Math.round(sol * 1e9)]);
}

function compactU16(n) {
  const out = [];
  do {
    let b = n & 0x7f;
    n >>= 7;
    if (n) b |= 0x80;
    out.push(b);
  } while (n);
  return Uint8Array.from(out);
}

function concat(...arrs) {
  const len = arrs.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(len);
  let off = 0;
  for (const a of arrs) { out.set(a, off); off += a.length; }
  return out;
}

function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

// Build, sign and send a legacy transaction with a single Memo instruction.
export async function anchorMemo(memoText) {
  const { seed, secret, pubkey } = await loadSigner();
  void secret;
  const memoBytes = new TextEncoder().encode(memoText);
  if (memoBytes.length > 566) throw new Error('memo too long');
  const memoProgram = bs58.decode(MEMO_PROGRAM);
  const { blockhash } = (await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }])).value;
  const blockhashBytes = bs58.decode(blockhash);

  const header = Uint8Array.from([1, 0, 1]); // 1 signer, 0 ro-signed, 1 ro-unsigned (memo program)
  const accountKeys = concat(compactU16(2), pubkey, memoProgram);
  const memoData = memoBytes;
  const instruction = concat(
    Uint8Array.from([1]),       // programIdIndex -> memo program
    compactU16(1), Uint8Array.from([0]), // one account: the signer
    compactU16(memoData.length), memoData,
  );
  const message = concat(header, accountKeys, blockhashBytes, compactU16(1), instruction);
  const signature = await signAsync(message, seed);
  const tx = concat(compactU16(1), signature, message);

  const sig58 = await rpc('sendTransaction', [bytesToBase64(tx), { encoding: 'base64', skipPreflight: false }]);
  // confirm
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    const st = await rpc('getSignatureStatuses', [[sig58], { searchTransactionHistory: true }]);
    const s = st.value && st.value[0];
    if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) {
      if (s.err) throw new Error(`tx failed: ${JSON.stringify(s.err)}`);
      break;
    }
    if (s && s.err) throw new Error(`tx failed: ${JSON.stringify(s.err)}`);
    await sleep(1500);
  }
  return { signature: sig58, memo: memoText, explorer: explorerTx(sig58) };
}

// Read back a memo from a confirmed transaction.
export async function readMemo(signature) {
  const tx = await rpc('getTransaction', [signature, { encoding: 'json', maxSupportedTransactionVersion: 0 }]);
  if (!tx) return null;
  const msg = tx.transaction.message;
  const keys = (msg.accountKeys || []).map(k => (typeof k === 'string' ? k : k.pubkey));
  const ixs = msg.instructions || [];
  for (const ix of ixs) {
    const pid = typeof ix.programId === 'string' ? ix.programId : keys[ix.programIdIndex];
    if (pid === MEMO_PROGRAM && ix.data) {
      return new TextDecoder().decode(bs58.decode(ix.data));
    }
    if (ix.program === 'spl-memo' && ix.parsed) return ix.parsed;
  }
  return null;
}
