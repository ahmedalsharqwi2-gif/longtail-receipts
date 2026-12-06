// One-time, free setup: generate a devnet keypair and fund it by airdrop.
// Writes SOLANA_SECRET_KEY into .env (never commit .env). Devnet SOL has no value.
import { getPublicKeyAsync } from '@noble/ed25519';
import bs58 from 'bs58';
import fs from 'node:fs';

const RPC = process.env.SOLANA_RPC || 'https://api.devnet.solana.com';

async function rpc(method, params) {
  const res = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const json = await res.json();
  if (json.error) throw new Error(JSON.stringify(json.error));
  return json.result;
}

const secret = crypto.getRandomValues(new Uint8Array(32));
const pubkey = await getPublicKeyAsync(secret);
const keypair = new Uint8Array(64);
keypair.set(secret, 0); keypair.set(pubkey, 32);
const address = bs58.encode(pubkey);
console.log('devnet address:', address);

for (let attempt = 1; attempt <= 3; attempt++) {
  try {
    const sig = await rpc('requestAirdrop', [address, 1e9]); // 1 SOL
    console.log('airdrop 1 SOL requested, sig:', sig);
    await new Promise(r => setTimeout(r, 4000));
    const bal = await rpc('getBalance', [address]);
    console.log('balance:', bal.value / 1e9, 'SOL');
    break;
  } catch (e) {
    console.log(`airdrop attempt ${attempt} failed: ${e.message}`);
    if (attempt === 3) console.log('Get devnet SOL manually at https://faucet.solana.com for', address);
    await new Promise(r => setTimeout(r, 3000));
  }
}

const line = `SOLANA_SECRET_KEY=${JSON.stringify([...keypair])}`;
const envPath = '.env';
let env = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
if (/^SOLANA_SECRET_KEY=/m.test(env)) env = env.replace(/^SOLANA_SECRET_KEY=.*$/m, line);
else env += (env.endsWith('\n') || !env ? '' : '\n') + line + '\n';
fs.writeFileSync(envPath, env);
console.log('SOLANA_SECRET_KEY written to .env (git-ignored). Never commit it.');
