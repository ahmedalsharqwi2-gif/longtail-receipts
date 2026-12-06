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

export function persistent() { return Boolean(fsImpl); }

export async function saveRun(run) {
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
  if (fsImpl) {
    try {
      return JSON.parse(await fsImpl.fs.readFile(`${fsImpl.dir}/${id}.json`, 'utf8'));
    } catch { /* fall through */ }
  }
  return memory.get(id) || null;
}

export async function listRuns() {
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
