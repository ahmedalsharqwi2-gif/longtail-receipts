// Run storage. Locally: JSON files under data/runs. In the hosted Worker the fs
// does not exist, so live runs are kept in-memory for the session and the
// bundled replay fixtures stay readable - the on-chain anchors are the durable
// record. Derived figures only are stored; raw API payloads are never persisted
// (CoinGecko API terms, section 6).
let fsImpl = null;
try {
  const mod = await import('node:fs/promises');
  const path = await import('node:path');
  const dir = path.resolve(process.cwd(), 'data/runs');
  await mod.mkdir(dir, { recursive: true });
  fsImpl = { fs: mod, dir };
} catch {
  fsImpl = null; // Worker runtime
}

const memory = new Map();

// Workers KV binding (hosted persistence across isolates). Wired by the
// Worker entry via bindStore(env); absent locally.
let kv = null;
export function bindStore(env) {
  if (env && env.RUNS) kv = env.RUNS;
}

export function persistent() { return Boolean(fsImpl) || Boolean(kv); }

export async function saveRun(run) {
  if (kv) {
    try {
      await kv.put(run.id, JSON.stringify(run));
      return run;
    } catch { /* fall through */ }
  }
  if (fsImpl) {
    try {
      await fsImpl.fs.writeFile(`${fsImpl.dir}/${run.id}.json`, JSON.stringify(run, null, 2));
      return run;
    } catch { /* fall through to memory (e.g. Worker stub fs) */ }
  }
  memory.set(run.id, run);
  return run;
}

export async function getRun(id) {
  if (kv) {
    try {
      const run = await kv.get(id, 'json');
      if (run) return run;
    } catch { /* fall through */ }
  }
  if (fsImpl) {
    try {
      return JSON.parse(await fsImpl.fs.readFile(`${fsImpl.dir}/${id}.json`, 'utf8'));
    } catch { /* fall through */ }
  }
  return memory.get(id) || null;
}

export async function listRuns() {
  if (kv) {
    try {
      const keys = await kv.list({ limit: 50 });
      const runs = [];
      for (const k of keys.keys.reverse()) {
        try { const r = await kv.get(k.name, 'json'); if (r) runs.push(r); } catch {}
      }
      if (runs.length) return runs.sort((a, b) => (a.started_at < b.started_at ? 1 : -1)).slice(0, 50);
    } catch { /* fall through */ }
  }
  try {
  if (fsImpl) {
    const files = (await fsImpl.fs.readdir(fsImpl.dir)).filter(f => f.endsWith('.json')).sort().reverse();
    const runs = [];
    for (const f of files.slice(0, 50)) {
      try { runs.push(JSON.parse(await fsImpl.fs.readFile(`${fsImpl.dir}/${f}`, 'utf8'))); } catch {}
    }
    return runs;
  }
  } catch { /* fall through */ }
  return [...memory.values()].sort((a, b) => (a.started_at < b.started_at ? 1 : -1)).slice(0, 50);
}
