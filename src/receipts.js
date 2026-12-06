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

export async function receiptsRoot(receipts, extraLeaves = []) {
  return merkleRoot([...(receipts || []).map(r => r.response_sha256), ...extraLeaves]);
}

// Canonical digest of the report itself: every conclusion-bearing field
// (figures, flags, verdict, per-pool scout verdicts), in a fixed key order.
// The digest is added as a Merkle leaf, so the anchored root covers both the
// raw receipts AND the conclusions drawn from them. Tampering with a figure,
// a flag or the verdict changes the digest, hence the root, and verification
// fails. Timestamps, receipts, anchor metadata and storage internals are
// excluded (the receipts are covered by their own leaves).
export function reportProjection(run) {
  const p = {
    id: run.id,
    kind: run.kind,
    mode: run.mode,
    input: run.input,
    token: run.token || null,
    top_pool: run.top_pool || null,
    figures: (run.figures || []).map(f => [f.label, String(f.value), f.unit, f.receipt_id, f.path]),
    flags: (run.flags || []).map(f => [f.level, f.text, f.receipt_id || null]),
    verdict: run.verdict || null,
    verdict_reason: run.verdict_reason || null,
    summary: run.summary || null,
    verdicts: (run.verdicts || []).map(v => ({
      pool: v.pool,
      base_token_address: v.base_token_address || null,
      token: v.token || null,
      figures: (v.figures || []).map(f => [f.label, String(f.value), f.unit, f.receipt_id, f.path]),
      flags: (v.flags || []).map(f => [f.level, f.text, f.receipt_id || null]),
      verdict: v.verdict,
    })),
  };
  return JSON.stringify(p);
}

export async function reportDigest(run) {
  return sha256hex(reportProjection(run));
}
