// Shared helpers: canonical JSON, sha256 (WebCrypto, Worker-safe), sleep.

export function canonicalize(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalize(value[k])).join(',') + '}';
}

const hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

export async function sha256hex(input) {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  return hex(await crypto.subtle.digest('SHA-256', data));
}

export const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export function shortHex(h, n = 12) { return h ? h.slice(0, n) : ''; }
