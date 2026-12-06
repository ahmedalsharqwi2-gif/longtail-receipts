// Merkle tree over receipt response hashes. One run's receipts produce one root;
// the root is anchored on Solana (Memo program) so the receipt set cannot be
// altered afterwards without detection. Anyone can recompute: sort the leaf
// hashes, hash sorted pairs upward (SHA-256 over the UTF-8 concatenation of the
// two hex strings, odd leaf duplicated), compare with the on-chain root.
import { sha256hex } from './util.js';

export async function merkleRoot(leavesHex) {
  if (!leavesHex || !leavesHex.length) return null;
  let level = leavesHex.slice().sort();
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      const a = level[i];
      const b = level[i + 1] || level[i];
      const [lo, hi] = a < b ? [a, b] : [b, a];
      next.push(await sha256hex(lo + hi));
    }
    level = next;
  }
  return level[0];
}

export async function receiptsRoot(receipts) {
  return merkleRoot(receipts.map(r => r.response_sha256));
}
